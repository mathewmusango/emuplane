#!/usr/bin/env python3
"""Derive each chart's `values.schema.json` from its `values.yaml`.

    python3 scripts/release/chart_schema.py --write
    python3 scripts/release/chart_schema.py --check

Artifact Hub's *values schema* check reads `values.schema.json` from the chart
package, and Helm validates a set of values against it. Writing the schema by
hand lets it drift from the values it describes, so this derives it instead:
`--write` regenerates each committed file, and `--check` fails when one no
longer matches its `values.yaml`. `chart_schema.check()` is what the packaging
gate in `charts.py` calls.

The schema is deliberately permissive: no `required` keys, and objects keep the
default `additionalProperties: true`. Only a value whose type contradicts the
default is refused, so a schema can tighten an install without breaking an
override that is merely unknown to it.
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
CHARTS = ROOT / "charts"
DRAFT = "http://json-schema.org/draft-07/schema#"

# Values a user may reasonably write as either a string or an integer. `port` is
# the network policy (integers by default, strings in Cilium's shape), `cpu` and
# `memory` are Kubernetes quantities (strings, but plain numbers are accepted),
# `minAvailable` may be a count or a percentage, and a job TTL may be unset ("")
# or an integer.
UNIONS: dict[str, list[str]] = {
    "port": ["integer", "string"],
    "cpu": ["integer", "string"],
    "memory": ["integer", "string"],
    "minAvailable": ["integer", "string"],
    "maxUnavailable": ["integer", "string"],
    "maxSurge": ["integer", "string"],
    "ttlSecondsAfterFinished": ["integer", "string"],
}


def published() -> list[Path]:
    """The chart directories, found rather than named, so a new chart cannot be forgotten."""
    return sorted(
        directory
        for directory in CHARTS.iterdir()
        if directory.is_dir()
        and (directory / "Chart.yaml").is_file()
        and (directory / "values.yaml").is_file()
    )


def _types(schema: dict[str, Any]) -> list[str]:
    found = schema.get("type", [])
    return found if isinstance(found, list) else [found]


def _merge(left: dict[str, Any] | None, right: dict[str, Any] | None) -> dict[str, Any]:
    """Combine two inferred schemas so every element of a list validates."""
    if left is None:
        return right or {}
    if right is None:
        return left
    if left == {} or right == {}:
        return {}
    left_types, right_types = _types(left), _types(right)
    if set(left_types) == set(right_types) == {"object"}:
        properties = dict(left.get("properties", {}))
        for key, value in right.get("properties", {}).items():
            properties[key] = _merge(properties.get(key), value)
        merged: dict[str, Any] = {"type": "object"}
        if properties:
            merged["properties"] = properties
        return merged
    if set(left_types) == set(right_types) == {"array"}:
        merged = {"type": "array"}
        items = _merge(left.get("items"), right.get("items"))
        if items:
            merged["items"] = items
        return merged
    if left_types == right_types and len(left_types) == 1:
        scalar = left_types[0]
        if scalar in {"string", "integer", "number", "boolean", "null"}:
            merged = {"type": scalar}
            if "default" in left:
                merged["default"] = left["default"]
            return merged
    # Two different shapes (or a union against a single type): allow both.
    merged = {"type": sorted(set(left_types) | set(right_types))}
    if "default" in left:
        merged["default"] = left["default"]
    return merged


NULLABLE_BOOLEANS = {"enabled", "stdout"}


def _scalar(value: Any, key: str = "") -> dict[str, Any]:
    if isinstance(value, bool):
        return {"type": "boolean", "default": value}
    if isinstance(value, int):
        return {"type": "integer", "default": value}
    if isinstance(value, float):
        return {"type": "number", "default": value}
    if isinstance(value, str):
        return {"type": "string", "default": value}
    if value is None:
        if key in NULLABLE_BOOLEANS:
            return {"type": ["boolean", "null"], "default": None}
        return {"type": "null"}
    return {}


def _items(values: list[Any]) -> dict[str, Any]:
    """One schema for every element; heterogeneous lists stay unconstrained."""
    merged: dict[str, Any] | None = None
    for value in values:
        merged = _merge(merged, _infer(value, ""))
    return merged or {}


def _infer(value: Any, key: str) -> dict[str, Any]:
    if isinstance(value, dict):
        schema: dict[str, Any] = {"type": "object"}
        if value:
            schema["properties"] = {name: _infer(inner, name) for name, inner in value.items()}
        return schema
    if isinstance(value, list):
        schema = {"type": "array"}
        items = _items(value)
        if items:
            schema["items"] = items
        return schema
    scalar = _scalar(value, key)
    if key in UNIONS and scalar.get("type") == "string":
        scalar["type"] = list(UNIONS[key])
    elif key in UNIONS and scalar.get("type") == "integer":
        scalar["type"] = list(UNIONS[key])
    return scalar


def expected(directory: Path) -> str:
    values = yaml.safe_load((directory / "values.yaml").read_text(encoding="utf-8")) or {}
    schema = {
        "$schema": DRAFT,
        "title": f"{directory.name} values",
        "type": "object",
        "properties": {name: _infer(value, name) for name, value in values.items()},
    }
    return json.dumps(schema, indent=2, sort_keys=True) + "\n"


def problems_for(directory: Path) -> list[str]:
    """The committed schema must be exactly what the values describe."""
    path = directory / "values.schema.json"
    if not path.is_file():
        return [f"{directory.name}: no values.schema.json (run chart_schema.py --write)"]
    try:
        json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as error:
        return [f"{directory.name}: values.schema.json is not valid JSON ({error})"]
    if path.read_text(encoding="utf-8") != expected(directory):
        return [f"{directory.name}: values.schema.json is out of date (run chart_schema.py --write)"]
    return []


def check() -> list[str]:
    problems: list[str] = []
    for directory in published():
        problems += problems_for(directory)
    return problems


def write() -> int:
    for directory in published():
        (directory / "values.schema.json").write_text(expected(directory), encoding="utf-8")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--check", action="store_true", help="fail when a schema is stale")
    which.add_argument("--write", action="store_true", help="regenerate every schema from its values")
    args = parser.parse_args()

    if args.write:
        return write()
    problems = check()
    for problem in problems:
        print(f"chart_schema: {problem}", file=sys.stderr)
    if problems:
        return 1
    print(f"chart_schema: {len(published())} schemas match their values")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
