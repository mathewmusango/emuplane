#!/usr/bin/env python3
"""Keep the console's shared UI elements in one place and audit their consumers.

    python3 scripts/checks/ui_elements.py --check
    python3 scripts/checks/ui_elements.py --write

The registry below names the shared policy editor/helper module, the resource-picker
option builders and the table layout wrapper. `--check` fails when a service page
carries a divergent copy or a raw field where a shared element applies, and when the
generated component usage map is stale. `--write` refreshes that map.
"""

from __future__ import annotations

import argparse
import re
import sys
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
SRC = ROOT / "web" / "src"
MAP = ROOT / "web" / "UI_ELEMENTS.md"
SOURCES = tuple(SRC.rglob("*.js")) + tuple(SRC.rglob("*.jsx")) + tuple(SRC.rglob("*.ts"))


@dataclass(frozen=True)
class Element:
    """One shared UI element, where it lives, and the divergence rules it owns."""

    name: str
    description: str
    sources: tuple[str, ...]
    symbols: tuple[str, ...]
    requirements: tuple[tuple[str, str], ...] = ()
    raw_textarea_labels: tuple[str, ...] = ()
    forbidden: tuple[tuple[str, str], ...] = ()


def _contains(path: str, marker: str) -> bool:
    file = ROOT / path
    return file.is_file() and marker in file.read_text(encoding="utf-8")


ELEMENTS: tuple[Element, ...] = (
    Element(
        name="policy-editor",
        description=(
            "One policy parser/formatter, statement table, JSON/form editor and read view "
            "for every resource-policy surface."
        ),
        sources=("web/src/policy.js", "web/src/components/PolicyEditor.jsx"),
        symbols=(
            "policyStatements",
            "policyValue",
            "policyCondition",
            "policyProblem",
            "prettyDocument",
            "PolicyEditor",
            "PolicyStatements",
            "PolicyView",
        ),
        requirements=(
            ("web/src/pages/LambdaFunction.jsx", "PolicyEditor"),
            ("web/src/pages/LambdaFunction.jsx", "PolicyStatements"),
            ("web/src/pages/IAMSection.jsx", "PolicyEditor"),
            ("web/src/pages/S3Tables.jsx", "PolicyEditor"),
            ("web/src/pages/S3Files.jsx", "PolicyEditor"),
            ("web/src/pages/AccessPoints.jsx", "PolicyEditor"),
            ("web/src/pages/ECR.jsx", "PolicyEditor"),
            ("web/src/pages/DynamoDB.jsx", "PolicyEditor"),
        ),
        raw_textarea_labels=("policy",),
        forbidden=(
            (
                r"(?:export\s+)?function\s+(?:policyStatements|policyValue|policyCondition|policyProblem|prettyDocument)\b",
                "a page defines its own policy helper instead of importing web/src/policy.js",
            ),
            (
                r"(?:export\s+)?function\s+(?:PolicyEditor|PolicyStatements|PolicyView)\b",
                "a page defines its own policy component instead of importing web/src/components/PolicyEditor.jsx",
            ),
        ),
    ),
    Element(
        name="resource-picker",
        description=(
            "Account-resource option builders and the select/ARN picker pattern fed by "
            "/api/browse detail.arn."
        ),
        sources=("web/src/components/ResourcePicker.jsx",),
        symbols=(
            "useBrowseRows",
            "vpcOptions",
            "subnetOptions",
            "securityGroupOptions",
            "roleOptions",
            "logGroupOptions",
            "queueOptions",
            "topicOptions",
            "functionOptions",
            "streamOptions",
            "busOptions",
            "secretOptions",
            "ResourceSelect",
            "ResourceMultiSelect",
            "ResourceArnPicker",
        ),
        requirements=(
            ("web/src/pages/LambdaFunction.jsx", "ResourceArnPicker"),
            ("web/src/pages/LambdaFunction.jsx", "queueOptions"),
            ("web/src/pages/LambdaFunction.jsx", "streamOptions"),
            ("web/src/pages/LambdaFunction.jsx", "topicOptions"),
            ("web/src/pages/LambdaFunction.jsx", "functionOptions"),
            ("web/src/pages/LambdaFunction.jsx", "busOptions"),
            ("web/src/pages/DynamoDB.jsx", "ResourceArnPicker"),
            ("web/src/pages/DynamoDB.jsx", "streamOptions"),
            ("web/src/pages/ECR.jsx", "ResourceArnPicker"),
            ("web/src/pages/ECR.jsx", "roleOptions"),
            ("web/src/pages/ECR.jsx", "secretOptions"),
        ),
        raw_textarea_labels=(),
        forbidden=(
            (
                r"(?:const|function)\s+(?:queueOptions|topicOptions|functionOptions|streamOptions|busOptions)\b",
                "a page defines its own resource option builder instead of importing web/src/components/ResourcePicker.jsx",
            ),
        ),
    ),
    Element(
        name="suggestion-input",
        description=(
            "The console's text field: a plain Input unless the field's label names a resource "
            "kind, then an autosuggest over the account's /api/browse values that still accepts "
            "free text."
        ),
        sources=("web/src/components/SuggestionInput.jsx", "web/src/suggestions.js"),
        symbols=("SuggestionInput", "resolveSource", "useSuggestionOptions"),
        requirements=(
            ("web/src/pages/EC2.jsx", "components/SuggestionInput"),
            ("web/src/pages/LambdaCreate.jsx", "components/SuggestionInput"),
            ("web/src/pages/DynamoDB.jsx", "components/SuggestionInput"),
        ),
        raw_textarea_labels=(),
        forbidden=(),
    ),
    Element(
        name="table-layout",
        description=(
            "A horizontal-scroll wrapper and no-wrap action cell for tables inside narrow "
            "configuration sections."
        ),
        sources=("web/src/components/TableScroll.jsx", "web/src/styles.css"),
        symbols=("TableScroll",),
        requirements=(
            ("web/src/pages/LambdaFunction.jsx", "TableScroll"),
            ("web/src/pages/LambdaFunction.jsx", "config-layout"),
            ("web/src/styles.css", ".table-scroll"),
            ("web/src/styles.css", ".table-actions"),
            ("web/src/pages/LambdaFunction.jsx", "table-actions"),
        ),
        raw_textarea_labels=(),
        forbidden=(
            (
                r"style=\{\{\s*display:\s*'flex',\s*gap:\s*'1\.5rem',\s*alignItems:\s*'flex-start'\s*\}\}",
                "the configuration section uses the old inline flex layout instead of .config-layout",
            ),
        ),
    ),
)


def _consumer_files(element: Element) -> list[Path]:
    excluded = {ROOT / path for path in element.sources}
    pattern = re.compile(r"\b(?:" + "|".join(map(re.escape, element.symbols)) + r")\b")
    files = []
    for path in sorted(SOURCES):
        if path in excluded:
            continue
        if pattern.search(path.read_text(encoding="utf-8", errors="ignore")):
            files.append(path)
    return files


def _used_symbols(element: Element, text: str) -> list[str]:
    return [
        symbol
        for symbol in element.symbols
        if re.search(r"\b" + re.escape(symbol) + r"\b", text)
    ]


def usage_rows(element: Element) -> list[tuple[str, str]]:
    rows = []
    for path in _consumer_files(element):
        relative = path.relative_to(ROOT).as_posix()
        text = path.read_text(encoding="utf-8", errors="ignore")
        symbols = _used_symbols(element, text)
        if symbols:
            rows.append((relative, ", ".join(symbols)))
    return rows


def expected_map() -> str:
    lines = [
        "# Console shared UI elements",
        "",
        "<!-- Generated by scripts/checks/ui_elements.py --write; do not edit. -->",
        "",
        "These are the console's shared interaction patterns. A service page imports them",
        "instead of carrying its own copy; `scripts/checks/ui_elements.py --check` fails",
        "when a page diverges or a raw field replaces the shared element.",
        "",
    ]
    for element in ELEMENTS:
        lines += [
            f"## {element.name}",
            "",
            element.description,
            "",
            "Sources: " + ", ".join(f"`{path}`" for path in element.sources),
            "",
            "| Consumer | Symbols |",
            "| --- | --- |",
        ]
        for path, symbols in usage_rows(element):
            lines.append(f"| `{path}` | {symbols} |")
        if not usage_rows(element):
            lines.append("| — | — |")
        lines.append("")
    return "\n".join(lines).rstrip() + "\n"


def _policy_textarea_problems() -> list[str]:
    problems = []
    shared = ROOT / "web/src/components/PolicyEditor.jsx"
    pattern = re.compile(
        r"<FormField\b[^>]*\blabel=(?:\"([^\"]+)\"|'([^']+)')[\s\S]{0,400}?<Textarea\b"
    )
    for path in sorted(SOURCES):
        if path == shared:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        relative = path.relative_to(ROOT).as_posix()
        for match in pattern.finditer(text):
            label = match.group(1) or match.group(2) or ""
            if "policy" in label.lower():
                problems.append(
                    f"{relative}: policy textarea for {label!r} — use PolicyEditor"
                )
    return problems


def problems() -> list[str]:
    found: list[str] = []
    for element in ELEMENTS:
        for source in element.sources:
            if not (ROOT / source).is_file():
                found.append(f"missing shared source {source}")
        combined = "\n".join(
            (ROOT / source).read_text(encoding="utf-8", errors="ignore")
            for source in element.sources
            if (ROOT / source).is_file()
        )
        for symbol in element.symbols:
            if not re.search(r"\b" + re.escape(symbol) + r"\b", combined):
                found.append(f"{element.name}: source does not export {symbol}")
        for path, marker in element.requirements:
            if not _contains(path, marker):
                found.append(f"{element.name}: {path} does not use {marker}")
        excluded = {ROOT / path for path in element.sources}
        for pattern_text, reason in element.forbidden:
            pattern = re.compile(pattern_text)
            for path in sorted(SOURCES):
                if path in excluded:
                    continue
                if pattern.search(path.read_text(encoding="utf-8", errors="ignore")):
                    found.append(f"{path.relative_to(ROOT).as_posix()}: {reason}")
        if element.name == "policy-editor":
            found.extend(_policy_textarea_problems())
    found.extend(_raw_policy_arn_problems())
    if not MAP.is_file():
        found.append("no component usage map at web/UI_ELEMENTS.md (run ui_elements.py --write)")
    elif MAP.read_text(encoding="utf-8") != expected_map():
        found.append("web/UI_ELEMENTS.md is out of date (run ui_elements.py --write)")
    return found


def _raw_policy_arn_problems() -> list[str]:
    """Trigger and destination ARN fields must use the shared resource picker."""
    shared = ROOT / "web/src/components/ResourcePicker.jsx"
    wanted = (
        "event source arn",
        "on success destination arn",
        "on failure destination arn",
        "kinesis stream arn",
        "credential arn",
        "custom role arn",
    )
    pattern = re.compile(
        r"<FormField\b[^>]*\blabel=(?:\"([^\"]+)\"|'([^']+)')[\s\S]{0,300}?<Input\b"
    )
    found = []
    for path in sorted(SOURCES):
        if path == shared:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        relative = path.relative_to(ROOT).as_posix()
        for match in pattern.finditer(text):
            label = (match.group(1) or match.group(2) or "").strip().lower()
            if label in wanted:
                found.append(
                    f"{relative}: raw ARN input for {label!r} — use ResourceArnPicker"
                )
    return found


def write() -> int:
    MAP.write_text(expected_map(), encoding="utf-8")
    print(f"ui_elements: wrote {MAP.relative_to(ROOT)}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    which = parser.add_mutually_exclusive_group(required=True)
    which.add_argument("--check", action="store_true", help="fail on a divergence or stale map")
    which.add_argument("--write", action="store_true", help="regenerate the component usage map")
    args = parser.parse_args()
    if args.write:
        return write()
    found = problems()
    for problem in found:
        print(f"ui_elements: {problem}", file=sys.stderr)
    if found:
        return 1
    print("ui_elements: shared components match their consumers")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
