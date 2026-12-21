#!/usr/bin/env python3
"""Run the deterministic CI jobs locally, so a red check is caught before the push.

Each job mirrors one workflow job; the `workflow` field names the file it stands in
for. Jobs whose tool is not installed are skipped with the reason printed, unless
`--strict` is given — the same detect-then-skip shape the reusable checks use.

    python3 scripts/checks/ci_local.py                 # every job that can run here
    python3 scripts/checks/ci_local.py ruff vitest     # named jobs only
    python3 scripts/checks/ci_local.py --changed       # only what this branch touches
    python3 scripts/checks/ci_local.py --list
    python3 scripts/checks/ci_local.py --runtime       # also the podman jobs
    python3 scripts/checks/ci_local.py --pre-push      # the check run before a pull request push

The Python suite needs the emulator source at the window's ceiling:

    EP_EMULATOR_SRC=/tmp/ministack python3 scripts/checks/ci_local.py python

OSV-Scanner (the `osv / osv-scan` job) follows advisory data, not the commit, so it is
kept out of the default and `--changed` sets: run `--pre-push` (or name `osv`) before
pushing a pull request branch. What is not simulated: CodeQL, Semgrep, Trivy, ZAP,
Dependency Review and the release/tag workflows. They need GitHub's runners or the
registry, and a local guess at them would be worse than the honest skip.
"""

from __future__ import annotations

import argparse
import fnmatch
import shutil
import subprocess
import sys
import time
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
PY = sys.executable or "python3"
WEB = ROOT / "web"
SITE = ROOT / "site"


@dataclass(frozen=True)
class Job:
    """One CI job, the workflow it mirrors, and how it is reproduced here."""

    name: str
    workflow: str
    commands: tuple[tuple[str, ...], ...]
    needs: tuple[str, ...] = ()
    # Paths that make the job relevant; empty means every change runs it.
    paths: tuple[str, ...] = ()
    cwd: Path = ROOT
    env: dict[str, str] = field(default_factory=dict)
    # Needs a container runtime and a live emulator; kept out of the default set.
    runtime: bool = False
    # Run only before pushing a pull request branch; never in the default or --changed sets.
    pre_push: bool = False


def _worktree() -> tuple[str, ...]:
    """Tracked files plus untracked-but-not-ignored ones: what CI would check out."""
    listing = subprocess.run(
        ["git", "-C", str(ROOT), "ls-files", "-z", "--cached", "--others", "--exclude-standard"],
        capture_output=True,
        text=True,
    )
    if listing.returncode != 0:
        return ()
    return tuple(dict.fromkeys(path for path in listing.stdout.split("\0") if path))


WORKTREE = _worktree()


def matches(path: str, patterns: tuple[str, ...]) -> bool:
    """`**/*.py` must also match a root-level `setup.py`."""
    for pattern in patterns:
        if fnmatch.fnmatch(path, pattern):
            return True
        if pattern.startswith("**/") and fnmatch.fnmatch(path, pattern[3:]):
            return True
    return False


def _scripts(patterns: tuple[str, ...]) -> tuple[str, ...]:
    """Every file in the worktree matching a shell pattern, relative to ROOT."""
    return tuple(path for path in WORKTREE if any(matches(path, (pattern,)) for pattern in patterns))


SHELL_FILES = _scripts(("**/*.sh", ".githooks/*"))
YAML_FILES = _scripts(("**/*.yml", "**/*.yaml"))
COMPOSE_FILES = _scripts(("**/*compose*.yml", "**/*compose*.yaml"))
DOCKER_FILES = _scripts(("**/Dockerfile*", "**/Containerfile*"))

JOBS: tuple[Job, ...] = (
    Job(
        name="window",
        workflow=".github/workflows/tests.yml",
        commands=((PY, "scripts/release/compatibility.py", "--check"),),
        paths=("compatibility.json", "tests/locks/**"),
    ),
    Job(
        name="python",
        workflow=".github/workflows/tests.yml",
        commands=((PY, "-m", "pytest", "-q", "tests"),),
    ),
    Job(
        name="qa",
        workflow=".github/workflows/tests.yml",
        commands=((PY, "scripts/checks/qa_check.py"),),
    ),
    Job(
        name="coverage",
        workflow=".github/workflows/tests.yml",
        commands=((PY, "scripts/coverage/coverage.py", "--check"),),
        paths=("coverage/**", "site/docs/reference/**", "control/**"),
    ),
    Job(
        name="ruff",
        workflow=".github/workflows/checks.yml",
        commands=(("ruff", "check", "."),),
        needs=("ruff",),
        paths=("**/*.py", "pyproject.toml", "ruff.toml", ".ruff.toml"),
    ),
    Job(
        name="shellcheck",
        workflow=".github/workflows/checks.yml",
        commands=(("shellcheck", "-S", "warning", *SHELL_FILES),),
        needs=("shellcheck",),
        paths=("**/*.sh", ".githooks/**"),
    ),
    Job(
        name="yaml",
        workflow=".github/workflows/checks.yml",
        # The workflow parses with Ruby's psych; the same interpreter here keeps the
        # result identical, YAML 1.1 quirks included.
        commands=(
            (
                "ruby",
                "-ryaml",
                "-e",
                "ARGV.each { |f| YAML.load_file(f, aliases: true) }",
                *YAML_FILES,
            ),
        ),
        needs=("ruby",),
        paths=("**/*.yml", "**/*.yaml"),
    ),
    Job(
        name="actionlint",
        workflow=".github/workflows/checks.yml",
        commands=(("actionlint",),),
        needs=("actionlint",),
        paths=(".github/workflows/**",),
    ),
    Job(
        name="hadolint",
        workflow=".github/workflows/checks.yml",
        commands=(("hadolint", "--failure-threshold", "warning", *DOCKER_FILES),),
        needs=("hadolint",),
        paths=("**/Dockerfile*", "**/Containerfile*"),
    ),
    Job(
        name="compose",
        workflow=".github/workflows/checks.yml",
        # CI uses `docker compose`; the podman shim reads the same files.
        commands=tuple(
            ("podman", "compose", "-f", path, "config", "-q") for path in COMPOSE_FILES
        ),
        needs=("podman",),
        paths=("**/*compose*.yml", "**/*compose*.yaml"),
    ),
    Job(
        name="vitest",
        workflow=".github/workflows/tests.yml",
        commands=(("npm", "run", "typecheck"), ("npm", "test")),
        needs=("npm",),
        cwd=WEB,
        paths=("web/**",),
    ),
    Job(
        name="bundle",
        workflow=".github/workflows/tests.yml",
        commands=(("npm", "run", "build"), (PY, "../scripts/checks/web_bundle.py")),
        needs=("npm",),
        cwd=WEB,
        paths=("web/**", "scripts/checks/web_bundle.py"),
    ),
    Job(
        name="lint",
        workflow=".github/workflows/tests.yml",
        commands=(("npm", "run", "lint"),),
        needs=("npm",),
        cwd=WEB,
        paths=("web/**",),
    ),
    Job(
        name="charts",
        workflow=".github/workflows/kubesec.yml",
        commands=(
            (PY, "scripts/release/chart_docs.py", "--check"),
            (PY, "scripts/release/chart_schema.py", "--check"),
        ),
        paths=("charts/**", "scripts/release/chart_docs.py", "scripts/release/chart_schema.py"),
    ),
    Job(
        name="kubeconform",
        workflow=".github/workflows/kubeconform.yml",
        commands=((PY, "scripts/checks/kubeconform.py"),),
        needs=("helm", "kubeconform"),
        paths=("charts/**", "install/kubernetes/**", "scripts/checks/kubeconform.py"),
    ),
    Job(
        name="docs",
        workflow=".github/workflows/docs.yml",
        commands=((PY, "../scripts/release/docs_tags.py", "--check"), ("npm", "run", "build")),
        needs=("npm",),
        cwd=SITE,
        paths=("site/**", "CHANGELOG.md"),
    ),
    Job(
        name="osv",
        workflow=".github/workflows/security.yml",
        # The image the workflow pins; the scan reads every lockfile in the worktree.
        commands=(
            (
                "podman",
                "run",
                "--rm",
                "-v",
                f"{ROOT}:/src:ro",
                "-w",
                "/src",
                "ghcr.io/google/osv-scanner:v2.7.1",
                "scan",
                "-r",
                "./",
            ),
        ),
        needs=("podman",),
        paths=("**/package-lock.json", "requirements.txt", "**/requirements*.txt"),
        pre_push=True,
    ),
    Job(
        name="role-smoke",
        workflow=".github/workflows/role-smoke.yml",
        commands=(("bash", "scripts/role_smoke.sh"),),
        needs=("podman",),
        runtime=True,
    ),
)

BY_NAME = {job.name: job for job in JOBS}


def changed_paths(base: str) -> list[str] | None:
    """What this branch touches, or None when git cannot answer."""
    attempt = subprocess.run(
        ["git", "-C", str(ROOT), "diff", "--name-only", f"{base}...HEAD"],
        capture_output=True,
        text=True,
    )
    if attempt.returncode != 0:
        attempt = subprocess.run(
            ["git", "-C", str(ROOT), "diff", "--name-only", "HEAD~1"],
            capture_output=True,
            text=True,
        )
    if attempt.returncode != 0:
        return None
    return [line for line in attempt.stdout.splitlines() if line.strip()]


def missing_tools(job: Job) -> list[str]:
    return [tool for tool in job.needs if shutil.which(tool) is None]


def describe(job: Job) -> str:
    commands = " && ".join(" ".join(command) for command in job.commands)
    return f"{job.name:<12} {job.workflow:<32} {commands}"


def run(job: Job) -> tuple[str, float]:
    """Run one job, streaming its output; return (status, seconds)."""
    started = time.monotonic()
    missing = missing_tools(job)
    if missing:
        print(f"\n=== {job.name}: skipped ({', '.join(missing)} not installed)")
        return "skip", time.monotonic() - started
    if not job.commands:
        print(f"\n=== {job.name}: skipped (no files to check)")
        return "skip", time.monotonic() - started
    print(f"\n=== {job.name}: {job.workflow}")
    for command in job.commands:
        print(f"$ {' '.join(command)}", flush=True)
        result = subprocess.run(list(command), cwd=job.cwd, env=dict(**job.env) if job.env else None)
        if result.returncode != 0:
            print(f"--- {job.name}: failed (exit {result.returncode})")
            return "fail", time.monotonic() - started
    return "pass", time.monotonic() - started


def select(args: argparse.Namespace, changed: list[str] | None) -> list[Job]:
    if args.list:
        return []
    if args.jobs:
        chosen = []
        for name in args.jobs:
            if name not in BY_NAME:
                raise SystemExit(f"unknown job {name!r}; --list names them")
            chosen.append(BY_NAME[name])
        return chosen
    chosen = [job for job in JOBS if args.runtime or not job.runtime]
    chosen = [job for job in chosen if job.pre_push == args.pre_push]
    if changed is not None:
        chosen = [job for job in chosen if not job.paths or any(matches(p, job.paths) for p in changed)]
    return chosen


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("jobs", nargs="*", help="job names (default: every job that can run here)")
    parser.add_argument("--list", action="store_true", help="print the jobs and what they run")
    parser.add_argument("--changed", action="store_true", help="only jobs this branch touches")
    parser.add_argument("--base", default="origin/main", help="base for --changed (default: origin/main)")
    parser.add_argument("--strict", action="store_true", help="a missing tool fails instead of skipping")
    parser.add_argument("--runtime", action="store_true", help="also run the podman jobs")
    parser.add_argument(
        "--pre-push",
        action="store_true",
        help="only the checks run before pushing a pull request branch",
    )
    args = parser.parse_args(argv)

    if args.list:
        print("job          workflow                         command")
        for job in JOBS:
            suffix = " [runtime]" if job.runtime else ""
            if job.pre_push:
                suffix += " [pre-push]"
            print(describe(job) + suffix)
        return 0

    changed = changed_paths(args.base) if args.changed else None
    if changed is not None:
        print(f"{len(changed)} changed path(s) against {args.base}")
    jobs = select(args, changed)
    if not jobs:
        print("nothing to run")
        return 0
    if not args.jobs and not any(job.name == "python" for job in jobs):
        print("note: the python job did not run; set EP_EMULATOR_SRC to a ceiling checkout to run it")
    if not args.jobs and not args.pre_push and any(job.pre_push for job in JOBS):
        print("note: pre-push jobs did not run; run `ci_local.py --pre-push` before pushing a pull request")

    results: list[tuple[str, str, float]] = []
    for job in jobs:
        status, seconds = run(job)
        if status == "skip" and args.strict:
            status = "fail"
        results.append((job.name, status, seconds))

    print("\njob          status   time")
    for name, status, seconds in results:
        print(f"{name:<12} {status:<8} {seconds:5.1f}s")
    counts = {status: sum(1 for _, s, _ in results if s == status) for status in ("pass", "fail", "skip")}
    print(f"\n{counts['pass']} passed, {counts['fail']} failed, {counts['skip']} skipped")
    return 1 if counts["fail"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
