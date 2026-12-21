"""The local CI runner mirrors real workflow jobs and skips what the checkout cannot hold."""

from __future__ import annotations

import importlib.util
import sys
import types
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
SCRIPT = ROOT / "scripts" / "checks" / "ci_local.py"


def _local():
    spec = importlib.util.spec_from_file_location("emuplane_ci_local", SCRIPT)
    module = importlib.util.module_from_spec(spec)
    # The script is a dataclass module: dataclasses resolves annotations through
    # sys.modules, so the module must be registered before it is executed.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_every_job_mirrors_a_workflow_that_exists():
    module = _local()
    for job in module.JOBS:
        assert (ROOT / job.workflow).is_file(), job.name
        assert job.commands, f"{job.name} has nothing to run"


def test_the_job_names_are_unique_and_cover_the_headline_gates():
    module = _local()
    names = [job.name for job in module.JOBS]
    assert len(names) == len(set(names))
    assert {"python", "vitest", "docs", "ruff", "actionlint"} <= set(names)


def test_the_two_reusable_check_workflows_are_mirrored():
    """A job that moves between workflows should move here too, not surprise the pull request."""
    module = _local()
    mirrored = {job.workflow for job in module.JOBS}
    assert ".github/workflows/checks.yml" in mirrored
    assert ".github/workflows/tests.yml" in mirrored


def test_an_unknown_job_is_refused():
    module = _local()
    with pytest.raises(SystemExit):
        module.main(["no-such-job"])


def test_only_the_worktree_is_scanned():
    """Local-only directories are gitignored and do not exist on a runner."""
    module = _local()
    assert "scripts/role_smoke.sh" in module.SHELL_FILES
    for path in module.SHELL_FILES + module.YAML_FILES + module.COMPOSE_FILES:
        assert not path.startswith((".lab/", ".cache/", "site/build/")), path


def test_a_root_level_file_matches_a_double_star_pattern():
    module = _local()
    assert module.matches("setup.py", ("**/*.py",))
    assert module.matches("control/app.py", ("**/*.py",))
    assert not module.matches("web/src/app.js", ("**/*.py",))


def _selected(module, *, jobs=(), pre_push=False, runtime=False):
    args = types.SimpleNamespace(jobs=list(jobs), list=False, runtime=runtime, pre_push=pre_push)
    return [job.name for job in module.select(args, None)]


def test_the_osv_scan_runs_only_before_a_pull_request_push():
    module = _local()
    osv = module.BY_NAME["osv"]
    assert osv.pre_push and osv.workflow == ".github/workflows/security.yml"
    assert "osv" not in _selected(module)
    assert "osv" not in _selected(module, runtime=True)
    assert _selected(module, pre_push=True) == ["osv"]
    assert "osv" in _selected(module, jobs=["osv"])


def test_the_osv_job_runs_the_scanner_the_workflow_pins():
    module = _local()
    workflow = (ROOT / ".github" / "workflows" / "security.yml").read_text(encoding="utf-8")
    assert "google/osv-scanner-action/.github/workflows/osv-scanner-reusable.yml@" in workflow
    assert "# v2.7.1" in workflow
    assert "ghcr.io/google/osv-scanner:v2.7.1" in " ".join(module.BY_NAME["osv"].commands[0])
