#!/usr/bin/env python3
"""Render the console's service catalogue from the emulator README and this repo's surfaces.

One row per service the emulator advertises. The badges are the surfaces the console
already carries it on: catalogue actions, the generic resource browse, an official
mark, a dedicated test module and a generated coverage page. The manifest is what the
read-only Service Catalogue page renders, so the console lists the whole surface
without putting an entry in the menu for a service nothing can open.

`--check` fails when the committed manifest is stale; `--verify` validates it against
this checkout alone, without the emulator source.
"""

from __future__ import annotations

import argparse
import ast
import json
import os
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MANIFEST = ROOT / "web" / "src" / "serviceManifest.json"
SOURCE = "https://github.com/ministackorg/ministack#supported-services"
EMULATOR = Path(os.environ.get("EP_EMULATOR_SRC") or ROOT.parent / "ministack-src")

SECTION = re.compile(r"^###\s+(.+?)\s*$")
ROW = re.compile(r"^\|\s*\*\*(.+?)\*\*\s*\|\s*(.*?)\s*\|")
# A section's table says whether its rows are services or the behaviours of one.
FEATURE_HEADER = re.compile(r"^\|\s*Feature\s*\|")

# Upstream display names that do not normalise to their icon key.
# Browse-only service keys: a service the picker can browse although it has no console catalogue entry.
BROWSE_ALIASES = {
    "EventBridge": "events",
}

ICON_ALIASES = {
    "Amazon Location (trackers)": "location",
    "AmazonMQ": "mq",
    "API Gateway v1": "apigateway",
    "AWS Budgets": "budgets",
    "Bedrock Agent": "bedrock",
    "Bedrock Agent Runtime": "bedrock",
    "Bedrock Runtime": "bedrock",
    "Cloud Control API": "cloudcontrol",
    "Cloud Map": "servicediscovery",
    "Cost & Usage Reports": "cur",
    "EFS": "elasticfilesystem",
    "EMR": "elasticmapreduce",
    "IoT Core": "iot",
    "IoT Jobs": "iot-jobs-data",
    "Managed Service for Apache Flink": "kinesisanalyticsv2",
    "OpenSearch Serverless": "opensearch",
    "OpenSearch Service": "opensearch",
    "Transfer Family": "transfer",
    "API Gateway v2": "apigateway",
    "AWS Config": "config",
    "Aurora DSQL": "dsql",
    "CloudFront KeyValueStore (data plane)": "cloudfront",
    "CloudWatch Logs": "logs",
    "CloudWatch Metrics": "monitoring",
    "Cognito": "cognito-idp",
    "DynamoDB Streams": "dynamodb",
    "ECS Container Credentials": "ecs",
    "ECS Task Metadata V4": "ecs",
    "ELBv2 / ALB": "elasticloadbalancing",
    "EventBridge": "events",
    "EventBridge Scheduler": "scheduler",
    "RDS Data API": "rds-data",
    "S3 Files": "s3files",
    "S3 Tables": "s3tables",
    "SES v2": "ses",
    "SSM Parameter Store": "ssm",
    "Step Functions": "stepfunctions",
    "WAF (Classic + Regional)": "waf",
    "WAF v2": "wafv2",
    "Change Sets": "cloudformation",
    "Drift Detection": "cloudformation",
    "Exports": "cloudformation",
    "Stack Operations": "cloudformation",
    "StackSets": "cloudformation",
}

# Coverage slugs whose test module is named differently, or lives outside tests/control.
TEST_MODULES = {
    "cloud-map": "tests/control/test_cloudmap_operations.py",
    "cloudformation-stack-operations": "tests/control/test_cloudformation_operations.py",
    "cloudformation-stacksets": "tests/control/test_cloudformation_operations.py",
    "cloudfront-keyvaluestore": "tests/control/test_cloudfront_kvs_operations.py",
    "opensearch-serverless": "tests/control/test_aoss_operations.py",
    "resource-groups": "tests/control/test_resourcegroups_operations.py",
    "s3": "tests/s3/test_operations.py",
    "s3-files": "tests/s3/test_s3files_operations.py",
}

GROUPS = {"Core", "Extended", "Infrastructure", "CloudFormation"}


def normalise(name: str) -> str:
    return re.sub(r"[^a-z0-9]", "", name.lower())


def assigned(tree: ast.Module, name: str) -> ast.expr | None:
    for node in tree.body:
        if isinstance(node, ast.AnnAssign) and getattr(node.target, "id", "") == name:
            return node.value
        if isinstance(node, ast.Assign) and any(
            getattr(target, "id", "") == name for target in node.targets
        ):
            return node.value
    return None


def catalogue_services() -> list[str]:
    tree = ast.parse((ROOT / "control" / "console.py").read_text(encoding="utf-8"))
    node = assigned(tree, "CATALOGUE")
    if node is None:
        raise SystemExit("control/console.py has no CATALOGUE")
    return [key.value for key in node.keys]


def browse_services() -> list[str]:
    tree = ast.parse((ROOT / "control" / "core" / "state.py").read_text(encoding="utf-8"))
    node = assigned(tree, "BROWSE_SERVICES")
    if node is None:
        raise SystemExit("control/core/state.py has no BROWSE_SERVICES")
    return list(ast.literal_eval(node))


def icon_keys() -> list[str]:
    text = (ROOT / "web" / "src" / "serviceIcons.jsx").read_text(encoding="utf-8")
    block = text.split("const ICONS = {", 1)[1].split("\n}", 1)[0]
    keys = []
    for line in block.splitlines():
        line = line.strip().rstrip(",")
        if not line or line.startswith("//"):
            continue
        key = line.split(":", 1)[0].strip() if ":" in line else line
        key = key.strip("'\"")
        if re.fullmatch(r"[A-Za-z_$][\w$-]*", key):
            keys.append(key)
    return keys


def coverage_pages() -> dict[str, dict[str, str]]:
    """Display name -> the coverage data's slug, page and console service."""
    pages = {}
    for path in sorted((ROOT / "coverage").glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        page = data["page"].removeprefix("site/docs/").removesuffix(".md")
        pages[data["service"]] = {
            "slug": path.stem,
            "page": page,
            "console_service": data.get("console_service", ""),
        }
    return pages


def parse_readme(text: str) -> dict[str, dict[str, object]]:
    services: dict[str, dict[str, object]] = {}
    group = ""
    inside = False
    feature = False
    for line in text.splitlines():
        if line.startswith("## "):
            inside = "Supported Services" in line
            continue
        if not inside:
            continue
        heading = SECTION.match(line)
        if heading:
            group = heading.group(1).replace(" Services", "")
            feature = False
            continue
        if FEATURE_HEADER.match(line):
            feature = True
            continue
        row = ROW.match(line)
        if not row:
            continue
        name = re.sub(r"`|<br\s*/?>", "", row.group(1)).strip()
        operations = [
            item.strip()
            for item in re.sub(r"`", "", row.group(2)).split(",")
            if item.strip()
        ]
        services[name] = {
            "group": group or "Other",
            "feature": feature,
            "operations": len(operations),
            "operation_names": operations,
        }
    return services


def test_module(slug: str | None) -> str | None:
    if not slug:
        return None
    if slug in TEST_MODULES:
        path = ROOT / TEST_MODULES[slug]
        return TEST_MODULES[slug] if path.is_file() else None
    path = ROOT / "tests" / "control" / f"test_{slug.replace('-', '_')}_operations.py"
    return path.relative_to(ROOT).as_posix() if path.is_file() else None


def emulator_version(checkout: Path) -> str:
    project = checkout / "pyproject.toml"
    if not project.is_file():
        raise SystemExit(
            f"no emulator checkout at {checkout}: set EP_EMULATOR_SRC or pass --input"
        )
    found = re.search(
        r'^version = "([^"]+)"', project.read_text(encoding="utf-8"), re.MULTILINE
    )
    if not found:
        raise SystemExit(f"{project} has no version")
    return found.group(1)


def journey_states(spec: dict, operations: list[str]) -> tuple[str, str]:
    """The GUI and CLI journey state, matching the coverage map's definitions."""
    gui = spec.get("gui") or {}
    not_console = spec.get("not_console") or {}
    pending_gui = spec.get("pending_gui") or {}
    cli = set(gui) | set(not_console) | set(pending_gui)
    for names in (spec.get("action_operations") or {}).values():
        cli.update(names)
    expected_gui = [op for op in operations if op not in not_console]
    shown_gui = [op for op in expected_gui if op in gui]
    covered_cli = [op for op in operations if op in cli]

    def state(total: int, done: int) -> str:
        if total == 0 or done >= total:
            return "complete"
        return "progress" if done else "none"

    return state(len(expected_gui), len(shown_gui)), state(len(operations), len(covered_cli))


def build(readme: str, checkout: Path) -> dict:
    upstream = parse_readme(readme)
    catalogue = catalogue_services()
    browse = browse_services()
    icons = icon_keys()
    icon_by_name = {normalise(key): key for key in icons}
    pages = coverage_pages()

    catalogue_keys = set(catalogue)
    browse_keys = set(browse)
    untouched = set(pages) - set(upstream)
    if untouched:
        raise SystemExit(
            "coverage pages name services the emulator README does not: "
            + ", ".join(sorted(untouched))
        )

    rows = []
    for name, spec in upstream.items():
        group = str(spec["group"])
        if group not in GROUPS:
            raise SystemExit(f"{name}: unknown group {group!r}")
        page = pages.get(name)
        # A Feature table splits one service into its behaviours; a row there is a service
        # row only when Emuplane carries a coverage page of its own for it.
        if spec.get("feature") and page is None:
            continue
        api = (page or {}).get("console_service") or None
        if api is None:
            candidate = normalise(name)
            match = next((key for key in catalogue if normalise(key) == candidate), None)
            api = match or BROWSE_ALIASES.get(name)
        icon = ICON_ALIASES.get(name) or icon_by_name.get(normalise(name))
        if icon and icon not in icons:
            raise SystemExit(f"{name}: icon {icon!r} is not in serviceIcons.jsx")
        gui_state = cli_state = None
        if page:
            coverage_spec = json.loads(
                (ROOT / "coverage" / f"{page['slug']}.json").read_text(encoding="utf-8")
            )
            excluded = set(coverage_spec.get("exclude") or [])
            operation_names = coverage_spec.get("operations") or [
                op for op in upstream[name]["operation_names"] if op not in excluded
            ]
            gui_state, cli_state = journey_states(coverage_spec, operation_names)
        rows.append(
            {
                "name": name,
                "group": group,
                "api": api,
                "catalogue": bool(api and api in catalogue_keys),
                "browse": bool(api and api in browse_keys),
                "icon": icon,
                "tests": test_module(page["slug"] if page else None),
                "coverage": page["page"] if page else None,
                "gui": gui_state,
                "cli": cli_state,
            }
        )

    rows.sort(key=lambda entry: entry["name"].lower())
    listed = {entry["api"] for entry in rows if entry["catalogue"]}
    if listed != catalogue_keys:
        raise SystemExit(
            "the catalogue and the manifest disagree: "
            f"manifest={sorted(listed)} catalogue={sorted(catalogue_keys)}"
        )
    browsed = {entry["api"] for entry in rows if entry["browse"]}
    if browsed != browse_keys:
        raise SystemExit(
            "the browse list and the manifest disagree: "
            f"manifest={sorted(browsed)} browse={sorted(browse_keys)}"
        )
    covered = {entry["coverage"] for entry in rows if entry["coverage"]}
    if covered != {page["page"] for page in pages.values()}:
        raise SystemExit("the coverage pages and the manifest disagree")
    return {"emulator": emulator_version(checkout), "source": SOURCE, "services": rows}


def render(manifest: dict) -> str:
    lines = ["{", f'  "emulator": {json.dumps(manifest["emulator"])},',
             f'  "source": {json.dumps(manifest["source"])},', '  "services": [']
    services = manifest["services"]
    for index, row in enumerate(services):
        suffix = "," if index < len(services) - 1 else ""
        lines.append("    " + json.dumps(row, ensure_ascii=False) + suffix)
    lines.extend(["  ]", "}", ""])
    return "\n".join(lines)


def verify(manifest: dict) -> list[str]:
    problems = []
    services = manifest.get("services") or []
    if not services:
        return ["the manifest lists no services"]
    names = [entry.get("name") for entry in services]
    if len(names) != len(set(names)):
        problems.append("the manifest repeats a service name")
    catalogue = set(catalogue_services())
    browse = set(browse_services())
    icons = set(icon_keys())
    pages = coverage_pages()
    expected_pages = {page["page"] for page in pages.values()}
    listed = set()
    browsed = set()
    covered = set()
    for entry in services:
        name = entry.get("name", "?")
        if entry.get("group") not in GROUPS:
            problems.append(f"{name}: unknown group {entry.get('group')!r}")
        api = entry.get("api")
        if api and api not in catalogue and api not in browse:
            problems.append(f"{name}: api {api!r} is not in the catalogue")
        if entry.get("catalogue"):
            if not api:
                problems.append(f"{name}: catalogued without an api name")
            else:
                listed.add(api)
        if entry.get("browse"):
            if not api:
                problems.append(f"{name}: browsable without an api name")
            else:
                browsed.add(api)
        icon = entry.get("icon")
        if icon and icon not in icons:
            problems.append(f"{name}: icon {icon!r} is not in serviceIcons.jsx")
        module = entry.get("tests")
        if module and not (ROOT / module).is_file():
            problems.append(f"{name}: test module {module} is missing")
        page = entry.get("coverage")
        if page:
            if not (ROOT / "site" / "docs" / f"{page}.md").is_file():
                problems.append(f"{name}: coverage page {page} is missing")
            covered.add(page)
    if listed != catalogue:
        problems.append(
            "the manifest's catalogue rows do not equal CATALOGUE: "
            f"missing={sorted(catalogue - listed)} extra={sorted(listed - catalogue)}"
        )
    if browsed != browse:
        problems.append(
            "the manifest's browse rows do not equal BROWSE_SERVICES: "
            f"missing={sorted(browse - browsed)} extra={sorted(browsed - browse)}"
        )
    if covered != expected_pages:
        problems.append(
            "the manifest's coverage links do not equal coverage/*.json: "
            f"missing={sorted(expected_pages - covered)} extra={sorted(covered - expected_pages)}"
        )
    return problems


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--input", help="the emulator README instead of EP_EMULATOR_SRC")
    parser.add_argument("--check", action="store_true", help="fail when the manifest is stale")
    parser.add_argument(
        "--verify",
        action="store_true",
        help="validate the committed manifest against this checkout alone",
    )
    args = parser.parse_args(argv)

    if args.verify:
        if not MANIFEST.is_file():
            print(f"{MANIFEST.relative_to(ROOT)} is missing")
            return 1
        manifest = json.loads(MANIFEST.read_text(encoding="utf-8"))
        problems = verify(manifest)
        if problems:
            print("Service manifest is invalid:")
            for problem in problems:
                print(f"  - {problem}")
            return 1
        print(f"Service manifest verified: {len(manifest['services'])} services")
        return 0

    source = Path(args.input) if args.input else EMULATOR / "README.md"
    if not source.is_file():
        print(
            f"no emulator README at {source}: set EP_EMULATOR_SRC or pass --input"
        )
        return 1
    checkout = source.parent
    manifest = build(source.read_text(encoding="utf-8"), checkout)
    rendered = render(manifest)

    if args.check:
        current = MANIFEST.read_text(encoding="utf-8") if MANIFEST.is_file() else ""
        if current != rendered:
            print(
                f"{MANIFEST.relative_to(ROOT)} is out of date: "
                "run scripts/services_manifest.py"
            )
            return 1
        print(f"Service manifest is current: {len(manifest['services'])} services")
        return 0

    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    MANIFEST.write_text(rendered, encoding="utf-8")
    print(
        f"Wrote {MANIFEST.relative_to(ROOT)}: "
        f"{len(manifest['services'])} services from emulator {manifest['emulator']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
