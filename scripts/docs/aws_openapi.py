#!/usr/bin/env python3
"""Write `aws-openapi.json` from the coverage ledger.

    python3 scripts/docs/aws_openapi.py           # rewrite the document
    python3 scripts/docs/aws_openapi.py --check   # fail when the document is stale
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
DATA = ROOT / "coverage"
SPEC = ROOT / "aws-openapi.json"
COMPATIBILITY = ROOT / "compatibility.json"


def slug(value: str) -> str:
    spaced = re.sub(r"(?<=[a-z0-9])(?=[A-Z])", "-", value)
    return re.sub(r"[^a-z0-9]+", "-", spaced.lower()).strip("-") or "operation"


def path(service: str, operation: str) -> str:
    return f"/{service}/{slug(operation)}"


def method(operation: str) -> str:
    if operation.startswith("Head"):
        return "head"
    if operation.startswith(("Get", "List", "Describe", "Search", "Lookup")):
        return "get"
    if operation.startswith(("Delete", "Remove", "Deregister", "Untag", "Disassociate", "Detach", "Revoke", "Cancel", "Abort", "Terminate", "Stop", "Disable", "Deactivate", "Reset", "Flush")):
        return "delete"
    if operation.startswith(("Put", "Set", "Update", "Modify", "Replace", "Copy", "Restore", "Import")):
        return "put"
    return "post"


def advertised(spec: dict) -> list[str]:
    if spec.get("operations"):
        names = list(spec["operations"])
    else:
        names = [
            *spec.get("covered", {}),
            *spec.get("blocked", {}),
            *spec.get("not_console", {}),
            *spec.get("pending_gui", {}),
        ]
    excluded = set(spec.get("exclude") or [])
    return [name for name in dict.fromkeys(names) if name not in excluded]


def ledger() -> list[tuple[str, dict]]:
    return [
        (entry.stem, json.loads(entry.read_text(encoding="utf-8")))
        for entry in sorted(DATA.glob("*.json"))
    ]


def ceiling() -> str:
    return json.loads(COMPATIBILITY.read_text(encoding="utf-8"))["ceiling"]


def document() -> dict[str, object]:
    paths: dict[str, dict[str, object]] = {}
    tags: list[dict[str, str]] = []
    for service, spec in ledger():
        operations = advertised(spec)
        if not operations:
            continue
        name = spec["service"]
        tags.append({"name": name, "description": f"{len(operations)} advertised operations."})
        for operation in operations:
            paths[path(service, operation)] = {
                method(operation): {
                    "tags": [name],
                    "operationId": f"{service}_{slug(operation).replace('-', '_')}",
                    "summary": f"{name} {operation}",
                    "description": (
                        f"The {operation} operation the coverage ledger advertises for "
                        f"{name}. This path is a coarse index, not a wire path."
                    ),
                    "x-aws-service": name,
                    "x-aws-operation": operation,
                    "responses": {"200": {"description": "The emulator's answer."}},
                }
            }
    return {
        "openapi": "3.0.3",
        "info": {
            "title": "Emuplane emulated AWS API",
            "version": ceiling(),
            "description": (
                "The advertised operations of the emulated AWS surface, generated from "
                "coverage/*.json by scripts/docs/aws_openapi.py. The paths and methods "
                "are a coarse index, not wire paths: AWS JSON and query services send calls "
                "to POST / with an X-Amz-Target or Action, and S3 uses bucket and object "
                "paths with query subresources. Request and response schemas are not described."
            ),
        },
        "servers": [
            {
                "url": "http://localhost:4571",
                "description": "The gateway's address in the split deployment.",
            },
            {
                "url": "http://localhost:4570",
                "description": "The all-in-one deployment, where / is the emulated surface.",
            },
        ],
        "security": [{"awsSignatureV4": []}],
        "components": {
            "securitySchemes": {
                "awsSignatureV4": {
                    "type": "apiKey",
                    "in": "header",
                    "name": "Authorization",
                    "description": "An AWS Signature Version 4 signed request.",
                }
            }
        },
        "tags": sorted(tags, key=lambda tag: tag["name"]),
        "paths": dict(sorted(paths.items())),
    }


def render() -> str:
    return json.dumps(document(), indent=2) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args()

    text = render()
    if args.check:
        current = SPEC.read_text(encoding="utf-8") if SPEC.is_file() else ""
        if current != text:
            print("aws-openapi.json is out of date: run scripts/docs/aws_openapi.py", file=sys.stderr)
            return 1
        print(f"aws-openapi.json is current ({len(json.loads(text)['paths'])} paths)")
        return 0

    SPEC.write_text(text, encoding="utf-8")
    print(f"wrote {SPEC.relative_to(ROOT)} ({len(json.loads(text)['paths'])} paths)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
