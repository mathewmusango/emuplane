"""The role images: one stage per microservice, published in step and built in CI.

The split (`control/roles.py`, `--role`) is only real if the images that ship it come
from the right stage and are actually built. `web`, `gateway` and `bootstrap` used to be
first built at tag time, so this pins that *some* CI job builds each of them: `trivy`
builds the all-in-one it scans, and `role-smoke` builds the three roles on the paths that
can change them.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
DOCKERFILE = ROOT / "Dockerfile"
RELEASE = ROOT / ".github" / "workflows" / "release.yml"
# The jobs that build an image on a pull request or a push to main.
CI_BUILDS = tuple(
    ROOT / ".github" / "workflows" / name
    for name in ("trivy.yml", "role-smoke.yml", "stack-smoke.yml")
)

# Each microservice, the stage it inherits, and the command it runs.
ROLES = {
    "all": {"base": "web", "cmd": ["python", "/app/app.py"]},
    "web": {"base": "base", "cmd": ["python", "/app/app.py", "--role", "web"]},
    "gateway": {"base": "base", "cmd": ["python", "/app/app.py", "--role", "gateway"]},
    "bootstrap": {"base": "base", "cmd": ["python", "/app/bootstrap/apply.py"]},
}


def stages() -> dict[str, dict]:
    """`{stage: {"base", "cmd"}}` from the Dockerfile's `FROM … AS …` blocks."""
    found: dict[str, dict] = {}
    current = None
    for line in DOCKERFILE.read_text(encoding="utf-8").splitlines():
        header = re.match(r"^FROM\s+(\S+)\s+AS\s+(\S+)\s*$", line)
        if header:
            current = header.group(2)
            found[current] = {"base": header.group(1), "cmd": None}
            continue
        command = re.match(r"^CMD\s+(\[.*\])\s*$", line)
        if command and current:
            found[current]["cmd"] = json.loads(command.group(1))
    return found


def test_the_version_file_lands_beside_state_py():
    """`state.py` reads VERSION beside itself, so the Dockerfile must write it there.

    The image copies `control/core` to `/app/core`; writing the version to `/app/VERSION`
    instead makes `product_version()` fall back to `dev` in every deployment.
    """
    dockerfile = DOCKERFILE.read_text(encoding="utf-8")
    copy = next(
        line for line in dockerfile.splitlines()
        if line.startswith("COPY") and line.endswith(" control/core /app/core")
    )
    assert copy.split()[-1] == "/app/core"
    assert re.search(r"cp /app/VERSION /app/core/VERSION", dockerfile)
    state = (ROOT / "control" / "core" / "state.py").read_text(encoding="utf-8")
    assert 'VERSION_FILE = Path(__file__).resolve().parent / "VERSION"' in state


def _jobs() -> dict:
    return yaml.safe_load(RELEASE.read_text(encoding="utf-8"))["jobs"]


def _run_text(job: dict) -> str:
    return "\n".join(step.get("run", "") for step in job["steps"])


def _listed(text: str, prefix: str) -> set[str]:
    """The names on a `for <prefix> in A B C; do` line."""
    line = next(line for line in text.splitlines() if f"for {prefix} in" in line)
    after = line.split(f"for {prefix} in", 1)[1].split(";")[0]
    return {token.strip('"') for token in after.split()}


def test_each_role_is_a_stage_with_its_own_command():
    found = stages()
    for role, want in ROLES.items():
        assert role in found, f"the Dockerfile has no `{role}` stage"
        assert found[role]["base"] == want["base"], (
            f"`{role}` is built FROM {found[role]['base']}, not {want['base']}"
        )
        assert found[role]["cmd"] == want["cmd"], (
            f"`{role}` runs {found[role]['cmd']}, not {want['cmd']}"
        )


def test_the_release_publishes_one_image_per_role():
    legs = {leg["target"]: leg for leg in _jobs()["image"]["strategy"]["matrix"]["include"]}
    assert set(legs) == set(ROLES), f"the matrix builds {sorted(legs)}, not {sorted(ROLES)}"
    assert legs["all"]["suffix"] == ""
    for role in ("web", "gateway", "bootstrap"):
        assert legs[role]["suffix"] == f"-{role}"
    # Each image carries its own floating tag; `latest` belongs to the all-in-one only.
    for role, leg in legs.items():
        assert leg["latest"] is True, f"{role} must carry a floating tag"
    floating = {"latest" + leg["suffix"] for leg in legs.values()}
    assert len(floating) == len(legs), "two images would share a floating tag"
    assert "latest" in floating


def test_the_artifacts_job_reads_every_role_image():
    matrix = _jobs()["image"]["strategy"]["matrix"]["include"]
    suffixes = {leg["suffix"] for leg in matrix}
    text = _run_text(_jobs()["artifacts"])
    assert _listed(text, "suffix") == suffixes, (
        f"artifacts reads {sorted(_listed(text, 'suffix'))}, "
        f"the matrix publishes {sorted(suffixes)}"
    )
    assert "IMAGE-DIGEST" in text


def test_ci_builds_every_role_image():
    """Across the jobs that build on a change, one of them builds each stage."""
    targets: set[str] = set()
    for path in CI_BUILDS:
        document = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        for job in (document.get("jobs") or {}).values():
            for step in job.get("steps") or []:
                text = step.get("run") or ""
                for single in re.finditer(r"--target\s+\"?(\w+)\"?", text):
                    targets.add(single.group(1))
                for loop in re.finditer(r"for\s+\w+\s+in\s+([^;]+);", text):
                    targets.update(token.strip('"') for token in loop.group(1).split())
    built = targets & set(ROLES)
    assert built == set(ROLES), (
        f"CI builds {sorted(built)}, the release publishes {sorted(ROLES)}"
    )
