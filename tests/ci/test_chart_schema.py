"""A chart's values schema is derived from its values, so the two cannot drift.

Artifact Hub reads `values.schema.json` from the package and Helm validates an
install against it; a hand-written schema would silently describe an older
values file, so `scripts/release/chart_schema.py --check` regenerates it in
memory and compares. The script finds the charts by scanning `charts/`, so it now
generates two schemas: `emuplane` and `ministack`.
"""

from __future__ import annotations

import importlib.util
import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
CHARTS = ROOT / "charts"
SCRIPT = ROOT / "scripts" / "release" / "chart_schema.py"


def _release():
    """`scripts/release/charts.py`, which names the published and the retired charts."""
    spec = importlib.util.spec_from_file_location(
        "emuplane_chart_schema_release", ROOT / "scripts" / "release" / "charts.py"
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def _schema(name: str) -> dict:
    return json.loads((CHARTS / name / "values.schema.json").read_text(encoding="utf-8"))


def test_the_committed_schemas_match_their_values():
    result = subprocess.run(
        [sys.executable, str(SCRIPT), "--check"],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr


def test_the_published_set_is_the_chart_directory_set():
    directories = {
        chart.name
        for chart in CHARTS.iterdir()
        if (chart / "Chart.yaml").is_file() and (chart / "values.yaml").is_file()
    }
    assert set(_release().PUBLISHED) == directories
    assert directories == {"emuplane", "ministack"}


def test_every_published_chart_carries_a_draft_07_object_schema():
    for name in _release().PUBLISHED:
        schema = _schema(name)
        assert schema["$schema"] == "http://json-schema.org/draft-07/schema#", name
        assert schema["type"] == "object", name
        assert schema["properties"], name


def test_the_umbrella_schema_names_its_blocks():
    """The install sets `global`, `monitoring`, `exposure` and one block per workload."""
    schema = _schema("emuplane")
    assert set(schema["properties"]) == {
        "global",
        "monitoring",
        "exposure",
        "web",
        "gateway",
        "bootstrap",
    }


def test_the_dead_localstack_persist_value_is_not_in_the_schema():
    """The emulator reads only `LOCALSTACK_PERSISTENCE`; the old key is removed."""
    persist = _schema("ministack")["properties"]["ministack"]["properties"]["persist"]["properties"]
    assert "localstack" not in persist


def test_a_value_that_has_two_valid_shapes_is_not_narrowed():
    """A network policy port is an integer by default and a string in Cilium's shape."""
    port = (
        _schema("emuplane")["properties"]["web"]["properties"]["networkPolicy"]
        ["properties"]["ingress"]["items"]["properties"]["ports"]["items"]["properties"]["port"]
    )
    assert port["type"] == ["integer", "string"]
    assert port["default"] == 4570
