"""A deleted file's third-party alerts are closed automatically, never dismissed.

The reconciler only plans; the workflow uploads an empty SARIF per orphaned
category. These tests pin the decision, which is the part that can hide a live
finding if it is wrong.
"""

from __future__ import annotations

import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "code-scanning-reconcile.yml"
sys.path.insert(0, str(ROOT / "scripts" / "checks"))

import reconcile_code_scanning as reconcile  # noqa: E402


def alert(path, *, category="kubesec-deleted-yaml", tool="Kubesec", state="open"):
    return {
        "state": state,
        "tool": {"name": tool},
        "most_recent_instance": {
            "category": category,
            "location": {"path": path},
        },
    }


def index(present=(), history=()):
    present, history = set(present), set(history)
    return present.__contains__, history.__contains__


def test_a_deleted_file_s_alert_is_reconciled():
    present, history = index(present=[], history=["kubernetes/manifest/web/40-deployment.yaml"])
    found, mixed = reconcile.plan(
        [alert("/workspace/kubernetes/manifest/web/40-deployment.yaml")], present, history
    )
    assert found == {"kubesec-deleted-yaml": "Kubesec"}
    assert mixed == []


def test_a_generated_artifact_is_left_alone():
    """`rendered.yaml` was never committed, so it says nothing about a deletion."""
    present, history = index(present=[], history=[])
    found, mixed = reconcile.plan([alert("/workspace/rendered.yaml")], present, history)
    assert found == {}
    assert mixed == []


def test_a_file_that_still_exists_is_left_alone():
    present, history = index(present=["charts/emuplane/Chart.yaml"], history=[])
    found, _ = reconcile.plan([alert("charts/emuplane/Chart.yaml")], present, history)
    assert found == {}


def test_a_category_with_any_live_alert_is_never_closed():
    present, history = index(present=["keep.yaml"], history=["gone.yaml"])
    found, mixed = reconcile.plan(
        [
            alert("gone.yaml", category="shared"),
            alert("keep.yaml", category="shared"),
        ],
        present,
        history,
    )
    assert found == {}
    assert mixed == ["shared"]


def test_codeql_closes_its_own_deleted_file_alerts():
    present, history = index(present=[], history=["control/gone.py"])
    found, _ = reconcile.plan(
        [alert("control/gone.py", category="analyze/language:python", tool="CodeQL")],
        present,
        history,
    )
    assert found == {}


def test_a_resolved_alert_is_ignored():
    present, history = index(present=[], history=["gone.yaml"])
    found, _ = reconcile.plan([alert("gone.yaml", state="fixed")], present, history)
    assert found == {}


def test_an_empty_plan_keeps_the_matrix_legal():
    assert reconcile.matrix({}) == [{"category": "__none__", "tool": "Kubesec"}]


def test_a_retired_category_is_reconciled():
    """The all-in-one matrix entry is gone, so its stale instances need the empty upload."""
    present, history = index(present=[], history=[])
    planned, _ = reconcile.plan([alert("/workspace/rendered.yaml")], present, history)
    assert planned == {}
    assert reconcile.include_retired(planned)["kubesec-all-in-one"] == "Kubesec"


def test_a_retired_category_must_not_be_produced_by_a_live_workflow():
    """Re-adding the matrix entry must fail here, not reconcile a live category."""
    workflow = (ROOT / ".github" / "workflows" / "kubesec.yml").read_text(encoding="utf-8")
    assert "name: all-in-one" not in workflow


def test_the_workflow_uploads_an_empty_result_and_never_dismisses():
    document = yaml.safe_load(WORKFLOW.read_text(encoding="utf-8"))
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "upload-sarif@" in text
    assert "security-events: write" in text
    # A dismissal would lower the count without a fix; the script must not use one.
    assert "dismissed" not in text
    assert "scripts/checks/reconcile_code_scanning.py" in text
    jobs = document["jobs"]
    assert jobs["reconcile"]["needs"] == "plan"
    assert "matrix" in jobs["plan"]["outputs"]
