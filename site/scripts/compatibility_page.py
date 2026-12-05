#!/usr/bin/env python3
"""Write the emulator support window into docs/reference/compatibility.md."""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPOSITORY = ROOT.parent
PAGE = ROOT / "docs" / "reference" / "compatibility.md"
BEGIN = "<!-- versions:begin -->"
END = "<!-- versions:end -->"

sys.path.insert(0, str(REPOSITORY / "control"))

from compatibility import Compatibility, load, split  # noqa: E402


def name(compat: Compatibility, service: str) -> str:
    """The service's display name, as the coverage pages print it."""
    return str(compat.services.get(service, {}).get("name") or service.upper())


def text(value: str) -> str:
    """A delta's prose is escaped: MDX reads `<` and `{` as markup, not text."""
    escaped = str(value).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")
    return escaped.replace("{", "&#123;").replace("}", "&#125;")


def listing(compat: Compatibility, entries: list[str]) -> str:
    """`service:Operation` entries as one sentence, grouped by service."""
    groups: dict[str, list[str]] = {}
    for entry in entries:
        service, operation = split(entry)
        groups.setdefault(service, []).append(operation)
    ordered = sorted(groups.items(), key=lambda item: name(compat, item[0]))
    return "; ".join(
        f"**{name(compat, service)}** — " + ", ".join(f"`{operation}`" for operation in sorted(operations))
        for service, operations in ordered
    )


def section(compat: Compatibility, version: str) -> list[str]:
    """One release's delta, with advertised entries that are also added folded into *Added*."""
    delta = compat.deltas.get(version, {})
    added = list(delta.get("added") or [])
    advertised = [entry for entry in delta.get("advertised") or [] if entry not in added]
    removed = list(delta.get("removed") or [])
    changed = [text(item).rstrip(".") for item in delta.get("changed") or []]
    if version == compat.ceiling:
        position = "current"
    elif version == compat.floor:
        position = "floor"
    else:
        position = "supported"
    lines = [f"### {version} — {position}", ""]
    if version == compat.floor:
        lines += ["The chain starts here: every release above is described as a delta from this one.", ""]
    for label, entries in (("Added", added), ("Now advertised", advertised), ("Removed", removed)):
        if entries:
            lines += [f"**{label}:** {listing(compat, entries)}.", ""]
    if changed:
        lines += ["**Behaviour:** " + "; ".join(changed) + ".", ""]
    if not (added or advertised or removed or changed) and version != compat.floor:
        lines += ["No operation or behaviour changed.", ""]
    return lines


def block(compat: Compatibility) -> str:
    added = sum(len(compat.added(version)) for version in compat.versions)
    lines = [
        f"MiniStack **{compat.floor}** through **{compat.ceiling}**, {len(compat.versions)} releases, "
        f"{added} operation(s) added across the window. Newest first.",
        "",
    ]
    for version in reversed(compat.versions):
        lines += section(compat, version)
    return "\n".join(lines).rstrip() + "\n"


def main() -> int:
    if not PAGE.is_file():
        raise SystemExit(f"compatibility_page: no {PAGE}")
    page = PAGE.read_text(encoding="utf-8")
    if BEGIN not in page or END not in page:
        raise SystemExit(f"compatibility_page: {PAGE} has no generated block markers")
    head, _, rest = page.partition(BEGIN)
    _, _, tail = rest.partition(END)
    compat = load()
    # The clone command above the block names the ceiling too, so move it with the data.
    clone = re.compile(r"(--branch )v\d+\.\d+\.\d+")
    head = clone.sub(rf"\g<1>v{compat.ceiling}", head)
    tail = clone.sub(rf"\g<1>v{compat.ceiling}", tail)
    PAGE.write_text(head + BEGIN + "\n\n" + block(compat) + "\n" + END + tail, encoding="utf-8")
    print(f"wrote {len(compat.versions)} versions into {PAGE.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
