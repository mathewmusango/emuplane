#!/usr/bin/env python3
"""Keep the working docs' image, tag and release-asset references at one release.

    python3 scripts/release/docs_tags.py --version X.Y.Z          # rewrite (release-plan)
    python3 scripts/release/docs_tags.py --version X.Y.Z --write
    python3 scripts/release/docs_tags.py --check                  # fail on a stale reference

Three image forms count, for the all-in-one and each role package:

    ghcr.io/mathewmusango/emuplane:0.14.0
    ghcr.io/mathewmusango/emuplane/web:0.14.0          (a role package)
    `ghcr.io/mathewmusango/emuplane` / `0.14.0`        (the Helm-values table)

Release assets carry the same tag in their name:

    emuplane-v0.14.0-all.spdx.json (and -web, -gateway, -bootstrap)
    emuplane-v0.14.0-compose.tar.gz
    emuplane-v0.14.0-provenance.intoto.jsonl
    each signed file's `<file>.sigstore.json` bundle

`latest`, a placeholder (`X.Y.Z`), and the two stable unversioned files
(`SHA256SUMS`, `IMAGE-DIGEST`) are left alone.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Optional

ROOT = Path(__file__).resolve().parent.parent.parent
SITE = ROOT / "site"
DOCS = SITE / "docs"
VERSIONS = SITE / "versions.json"
REGISTRY = "ghcr.io/mathewmusango/emuplane"
ROLES = ("web", "gateway", "bootstrap")
PACKAGES = (REGISTRY, *(f"{REGISTRY}/{role}" for role in ROLES))
ASSET_KINDS = (".spdx.json", "-compose.tar.gz", "-provenance.intoto.jsonl")
STABLE_ASSETS = ("SHA256SUMS", "IMAGE-DIGEST")

IMAGE = re.compile(
    r"(ghcr\.io/mathewmusango/emuplane(?:/(?:web|gateway|bootstrap))?)"
    r"(`?)([ \t]*[:/][ \t]*)(`?)v?(\d+\.\d+\.\d+)"
)
ROLE_REF = re.compile(rf"{re.escape(REGISTRY)}/([A-Za-z0-9_.-]+)")
ASSET = re.compile(
    r"emuplane-(?P<v>v?)(?P<version>\d+\.\d+\.\d+|X\.Y\.Z)"
    r"(?P<role>\[-role\]|-<role>|-(?:all|web|gateway|bootstrap))?"
    r"(?P<kind>-compose\.tar\.gz|-provenance\.intoto\.jsonl|\.spdx\.json)"
    r"(?P<sigstore>\.sigstore\.json)?"
)
# Any token that looks like a versioned release asset; an unrecognised one is a stale name.
ASSET_CANDIDATE = re.compile(
    r"emuplane-(?P<v>v?)(?P<version>\d+\.\d+\.\d+|X\.Y\.Z)"
    r"(?P<rest>[A-Za-z0-9._\-\[\]<>]*)"
)


def served(versions: Path = VERSIONS) -> str:
    """The release the site serves at /docs."""
    return str(json.loads(versions.read_text(encoding="utf-8"))[0])


def named(text: str) -> list[str]:
    """Every concrete release an image reference names."""
    return [match.group(5) for match in IMAGE.finditer(text)]


def rewrite(text: str, version: str) -> str:
    """The text with each concrete image tag replaced, keeping separators and role suffixes."""
    return IMAGE.sub(
        lambda match: "".join(match.group(1, 2, 3, 4)) + version, text
    )


def asset_tags(text: str) -> list[str]:
    """Every concrete release a versioned release-asset name carries."""
    return [
        match.group("version")
        for match in ASSET.finditer(text)
        if match.group("version") != "X.Y.Z"
    ]


def rewrite_assets(text: str, version: str) -> str:
    """The text with each concrete release-asset tag replaced and its `v` prefix canonical."""
    def replace(match: re.Match[str]) -> str:
        if match.group("version") == "X.Y.Z":
            return match.group(0)
        return (
            f"emuplane-v{version}"
            f"{match.group('role') or ''}"
            f"{match.group('kind')}"
            f"{match.group('sigstore') or ''}"
        )

    return ASSET.sub(replace, text)


def rewrite_all(text: str, version: str) -> str:
    """Image tags, role packages and release-asset names at one release."""
    return rewrite_assets(rewrite(text, version), version)


def invalid_roles(text: str) -> list[str]:
    """Role package names that Emuplane does not publish."""
    return sorted({role for role in ROLE_REF.findall(text) if role not in ROLES})


def unknown_assets(text: str) -> list[str]:
    """Versioned `emuplane-…` tokens that are not a published release asset name."""
    names = []
    for match in ASSET_CANDIDATE.finditer(text):
        if match.group("version") == "X.Y.Z":
            continue  # a placeholder in a table or in prose
        token = match.group(0)
        if token.endswith(".tgz"):
            continue  # a Helm chart package, not a release asset
        if not ASSET.fullmatch(token):
            names.append(token)
    return sorted(set(names))


def problems(directory: Optional[Path] = None, version: Optional[str] = None) -> list[str]:
    """Every stale image tag, asset tag or role name under one docs directory."""
    target = version or served()
    directory = directory or DOCS
    found: list[str] = []
    for page in sorted(directory.rglob("*.md")):
        text = page.read_text(encoding="utf-8")
        try:
            label = page.relative_to(ROOT).as_posix()
        except ValueError:
            label = page.as_posix()
        for tag in named(text):
            if tag != target:
                found.append(f"{label}: image tag {tag} is not {target}")
        for match in ASSET.finditer(text):
            tag = match.group("version")
            if tag == "X.Y.Z":
                continue
            if tag != target:
                found.append(f"{label}: release asset {match.group(0)} is not {target}")
            if not match.group("v"):
                found.append(
                    f"{label}: release asset {match.group(0)} must start emuplane-v{target}"
                )
        for asset in unknown_assets(text):
            found.append(f"{label}: unknown release asset name {asset}")
        for role in invalid_roles(text):
            found.append(f"{label}: unknown role image {REGISTRY}/{role}")
    return found


def main(argv: Optional[list[str]] = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--version", default="", help="bare release, e.g. 0.16.0")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--write", action="store_true", help="rewrite stale references")
    mode.add_argument("--check", action="store_true", help="fail when a reference is stale")
    args = parser.parse_args(argv)

    version = args.version.lstrip("v")
    if args.check:
        target = version or served()
        found = problems(version=target)
        for problem in found:
            print(f"docs_tags: {problem}", file=sys.stderr)
        if found:
            print(
                f"docs_tags: {len(found)} stale reference(s); run "
                f"scripts/release/docs_tags.py --version {target} --write",
                file=sys.stderr,
            )
            return 1
        print(f"docs_tags: docs reference release {target} consistently")
        return 0

    if not version:
        if not args.write:
            parser.error("give --version X.Y.Z, --write or --check")
        version = served()

    for page in sorted(DOCS.rglob("*.md")):
        text = page.read_text(encoding="utf-8")
        updated = rewrite_all(text, version)
        if updated != text:
            page.write_text(updated, encoding="utf-8")
            print(page.relative_to(ROOT).as_posix())
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
