#!/usr/bin/env python3
"""Package the Helm charts and build the chart repository the docs site serves.

    python3 scripts/release/charts.py --check
    python3 scripts/release/charts.py --destination site/static/charts
    python3 scripts/release/charts.py --published

`--check` is the gate: every published chart exists, is named for the repository
rather than for a folder, and carries the release the docs serve. `--destination`
packages each chart there and writes `index.yaml`. `--published` writes no package
of its own: it copies the signed packages the release attached, so a released
version keeps the bytes and the pinned digests it shipped with. The packages the
published index already lists are fetched into the same directory first, so an
older release stays installable; one that can no longer be fetched, or that belongs
to a chart this release retired, is dropped rather than left as a dangling entry.
`artifacthub-repo.yml`
is copied beside the index, which is where Artifact Hub reads the publisher claim,
and so is the public signing key the provenance files name.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
HELM = ROOT / "charts"
UMBRELLA = HELM / "emuplane"
METADATA = HELM / "artifacthub-repo.yml"
SIGNING_KEY = HELM / "signing-key.asc"
SIGNING_FINGERPRINT = HELM / "signing-key.fingerprint"
SIGNING_IDENTITY = HELM / "signing-key.identity"
# What a user installs by name. Kubernetes is the microservices shape inside the
# `emuplane` chart, so the retired component charts are not published (or carried
# forward) any more.
PUBLISHED = (
    "emuplane",
    "ministack",
)
RETIRED = (
    "emuplane-bootstrap",
    "emuplane-gateway",
    "emuplane-web",
)
URL = "https://mathewmusango.github.io/emuplane/charts"
RELEASES = "https://github.com/mathewmusango/emuplane/releases/download"

NAME = re.compile(r"^name:[ \t]*(\S+)[ \t]*$", re.MULTILINE)
VERSION = re.compile(r"^version:[ \t]*\"?(\d+\.\d+\.\d+)\"?[ \t]*$", re.MULTILINE)
PACKAGE = re.compile(r"^[ \t]*-[ \t]+(\S+\.tgz)[ \t]*$", re.MULTILINE)
REPOSITORY_ID = re.compile(
    r"^repositoryID:[ \t]*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})[ \t]*$",
    re.MULTILINE,
)


def dependencies(text: str) -> list[dict[str, str]]:
    """The `dependencies:` blocks of a Chart.yaml, key by key."""
    start = text.find("\ndependencies:")
    if start < 0:
        return []
    found: list[dict[str, str]] = []
    current: dict[str, str] | None = None
    for line in text[start:].splitlines()[1:]:
        if line.strip().startswith("- "):
            current = {}
            found.append(current)
            line = line.strip()[2:]
        if current is None or ":" not in line:
            continue
        key, _, value = line.partition(":")
        if key.strip():
            current[key.strip()] = value.strip()
    return found


def release() -> str:
    """The version the docs site serves; every chart carries it."""
    versions = json.loads((ROOT / "site" / "versions.json").read_text(encoding="utf-8"))
    return str(versions[0])


def schema_problems() -> list[str]:
    """The committed values schema is derived from values.yaml, so a stale one is a failure."""
    here = str(Path(__file__).resolve().parent)
    if here not in sys.path:
        sys.path.insert(0, here)
    import chart_schema

    return chart_schema.check()


def docs_problems() -> list[str]:
    """The docs values tables are derived from values.yaml, so a stale one is a failure."""
    here = str(Path(__file__).resolve().parent)
    if here not in sys.path:
        sys.path.insert(0, here)
    import chart_docs

    return chart_docs.check()


def check() -> list[str]:
    problems: list[str] = []
    version = release()
    for name in PUBLISHED:
        path = HELM / name / "Chart.yaml"
        if not path.is_file():
            problems.append(f"{name}: no chart at charts/{name}")
            continue
        text = path.read_text(encoding="utf-8")
        declared = NAME.search(text)
        if not declared or declared.group(1) != name:
            problems.append(f"{name}: Chart.yaml names {declared.group(1) if declared else 'nothing'}")
        found = VERSION.search(text)
        if not found or found.group(1) != version:
            problems.append(f"{name}: version is {found.group(1) if found else 'missing'}, site serves {version}")
    umbrella = UMBRELLA / "Chart.yaml"
    if not umbrella.is_file():
        return problems + ["the umbrella chart is missing"]
    if dependencies(umbrella.read_text(encoding="utf-8")):
        problems.append("emuplane: carries chart dependencies; the components are templates")
    if (UMBRELLA / "charts").exists():
        problems.append("emuplane: charts/emuplane/charts holds vendored packages; remove them")
    for name in RETIRED:
        if (HELM / name).exists():
            problems.append(f"{name}: a retired chart still exists at charts/{name}")
    problems += metadata_problems()
    problems += signing_problems()
    problems += schema_problems()
    problems += docs_problems()
    return problems


def metadata_problems() -> list[str]:
    """The Artifact Hub file is what turns the published repository into a claimed one."""
    if not METADATA.is_file():
        return ["no artifacthub-repo.yml in charts/"]
    text = METADATA.read_text(encoding="utf-8")
    problems: list[str] = []
    if not REPOSITORY_ID.search(text):
        problems.append("artifacthub-repo.yml: no repositoryID")
    if not re.search(r"^owners:[ \t]*$", text, re.MULTILINE) or not re.search(
        r"^[ \t]+-[ \t]+name:[ \t]*\S", text, re.MULTILINE
    ):
        problems.append("artifacthub-repo.yml: no owners")
    return problems


def signing_problems() -> list[str]:
    """The provenance files are only verifiable against the key the repository serves."""
    if not SIGNING_KEY.is_file():
        return [f"no charts/{SIGNING_KEY.name}"]
    if not SIGNING_FINGERPRINT.is_file():
        return [f"no charts/{SIGNING_FINGERPRINT.name}"]
    if not SIGNING_IDENTITY.is_file():
        return [f"no charts/{SIGNING_IDENTITY.name}"]
    problems: list[str] = []
    if "BEGIN PGP PUBLIC KEY BLOCK" not in SIGNING_KEY.read_text(encoding="utf-8"):
        problems.append("charts/signing-key.asc: not an armored public key")
    fingerprint = SIGNING_FINGERPRINT.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r"[0-9A-F]{40}", fingerprint):
        problems.append("charts/signing-key.fingerprint: not a 40-character fingerprint")
    identity = SIGNING_IDENTITY.read_text(encoding="utf-8").strip()
    if not re.fullmatch(r".+ <.+>", identity):
        problems.append("charts/signing-key.identity: not a PGP identity")
    for name in PUBLISHED:
        path = HELM / name / "Chart.yaml"
        if not path.is_file():
            continue
        chart = path.read_text(encoding="utf-8")
        if f"fingerprint: {fingerprint}" not in chart:
            problems.append(f"{name}: artifacthub.io/signKey does not name the signing key")
        if f"url: {URL}/signing-key.asc" not in chart:
            problems.append(f"{name}: artifacthub.io/signKey does not name {URL}/signing-key.asc")
    return problems


def _http(address: str) -> bool:
    """The published index is network data: only http(s) from it may be fetched."""
    return urllib.parse.urlsplit(address).scheme in {"http", "https"}


def fetch(url: str, destination: Path) -> bool:
    """The index already published, so an older release stays installable."""
    try:
        with urllib.request.urlopen(url, timeout=10) as response:
            destination.write_bytes(response.read())
    except (urllib.error.URLError, OSError):
        return False
    return True


def carry_previous(url: str, destination: Path) -> int:
    """Fetch the packages the published index lists, so an older release stays installable."""
    with tempfile.TemporaryDirectory() as scratch:
        previous = Path(scratch) / "index.yaml"
        if not fetch(f"{url.rstrip('/')}/index.yaml", previous):
            return 0
        carried = 0
        for listed in PACKAGE.findall(previous.read_text(encoding="utf-8")):
            if listed.startswith(("http://", "https://")):
                address = listed
            else:
                address = f"{url.rstrip('/')}/{listed.lstrip('/')}"
            if not _http(address):
                print(
                    f"charts: dropping {listed} ({address} is not an http(s) URL)",
                    file=sys.stderr,
                )
                continue
            name = address.rsplit("/", 1)[-1]
            chart = name.rsplit("-", 1)[0]
            if chart in RETIRED:
                continue
            if (destination / name).exists():
                continue
            try:
                with urllib.request.urlopen(address, timeout=30) as response:
                    (destination / name).write_bytes(response.read())
            except (urllib.error.URLError, OSError) as error:
                # A version the site no longer serves is dropped, not indexed as a 404.
                print(f"charts: dropping {name} ({error})", file=sys.stderr)
                continue
            # A signed release keeps its provenance file when the package is carried.
            try:
                with urllib.request.urlopen(f"{address}.prov", timeout=30) as response:
                    (destination / f"{name}.prov").write_bytes(response.read())
            except (urllib.error.URLError, OSError):
                pass
            carried += 1
        return carried


def identity() -> str:
    """The key `helm package` selects; Helm matches identities, never fingerprints."""
    return SIGNING_IDENTITY.read_text(encoding="utf-8").strip()


def signing() -> list[str]:
    """The `helm package` flags for a provenance file; empty when no key is configured."""
    keyring = os.environ.get("HELM_SIGN_KEYRING", "")
    key = os.environ.get("HELM_SIGN_KEY", "")
    if key and not keyring:
        raise SystemExit("charts: HELM_SIGN_KEY is set but HELM_SIGN_KEYRING is not")
    if not keyring:
        return []
    flags = ["--sign", "--key", key or identity(), "--keyring", keyring]
    passphrase = os.environ.get("HELM_SIGN_PASSPHRASE_FILE", "")
    if passphrase:
        flags += ["--passphrase-file", passphrase]
    return flags


def _clean(destination: Path) -> None:
    """A package a retired chart left behind would be indexed again, so remove it."""
    for pattern in ("*.tgz", "*.tgz.prov"):
        for stale in destination.glob(pattern):
            if stale.name.rsplit("-", 1)[0] not in PUBLISHED:
                stale.unlink()


def _index(destination: Path, url: str) -> None:
    """Write the index from the files present, with the publisher claim and the public key."""
    subprocess.run(["helm", "repo", "index", str(destination), "--url", url], check=True)
    shutil.copyfile(METADATA, destination / METADATA.name)
    shutil.copyfile(SIGNING_KEY, destination / SIGNING_KEY.name)


def release_address(name: str, version: str) -> str:
    """Where the release attached a chart package: one file per version."""
    return f"{RELEASES}/v{version}/{name}-{version}.tgz"


def released(destination: Path, url: str) -> int:
    """Serve the packages the release attached, not a rebuild of a released version."""
    destination.mkdir(parents=True, exist_ok=True)
    _clean(destination)
    version = release()
    found = 0
    for name in PUBLISHED:
        address = release_address(name, version)
        package = destination / address.rsplit("/", 1)[-1]
        if not fetch(address, package):
            print(
                f"charts: {package.name} is not attached to release v{version}; not indexed",
                file=sys.stderr,
            )
            continue
        if not fetch(f"{address}.prov", destination / f"{package.name}.prov"):
            print(
                f"charts: {package.name}.prov is not attached to release v{version}",
                file=sys.stderr,
            )
        found += 1
    carried = carry_previous(url, destination)
    _index(destination, url)
    print(f"charts: {found} from release v{version}, {carried} carried over, index at {url}")
    return 0


def package(destination: Path, url: str, merge: bool) -> int:
    destination.mkdir(parents=True, exist_ok=True)
    # A stale vendored package would be rendered as a subchart and shipped inside the
    # umbrella, so a build never starts with one.
    shutil.rmtree(UMBRELLA / "charts", ignore_errors=True)
    _clean(destination)
    # The schema is checked before packaging; lint proves the values it describes render.
    # The umbrella has no emulator address of its own, so lint gets the same placeholder
    # every render test uses.
    for name in PUBLISHED:
        settings = (
            ("--set", "global.backend.host=ministack:4566")
            if name == "emuplane"
            else ()
        )
        subprocess.run(
            ["helm", "lint", str(HELM / name), *settings],
            check=True,
            stdout=subprocess.DEVNULL,
        )
    sign = signing()
    for name in PUBLISHED:
        provenance = destination / f"{name}-{release()}.tgz.prov"
        if provenance.exists() and not sign:
            provenance.unlink()
        subprocess.run(
            ["helm", "package", str(HELM / name), "--destination", str(destination), *sign],
            check=True,
            stdout=subprocess.DEVNULL,
        )
    carried = carry_previous(url, destination) if merge else 0
    # Every file in the directory is indexed, so an entry can never outlive its package.
    _index(destination, url)
    signed = ", signed" if sign else ""
    print(f"charts: {len(PUBLISHED)} packaged{signed}, {carried} carried over, index at {url}")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--check", action="store_true", help="validate the charts without packaging")
    parser.add_argument("--destination", type=Path, default=ROOT / "site" / "static" / "charts")
    parser.add_argument("--url", default=URL, help="the address the index is served from")
    parser.add_argument("--no-merge", action="store_true", help="do not keep the published versions")
    parser.add_argument(
        "--published", action="store_true", help="serve the packages attached to the release"
    )
    args = parser.parse_args()

    problems = check()
    if problems:
        for problem in problems:
            print(f"charts: {problem}", file=sys.stderr)
        return 1
    if args.check:
        print(f"charts: {len(PUBLISHED)} published charts, all at {release()}")
        return 0
    if args.published:
        return released(args.destination, args.url)
    return package(args.destination, args.url, not args.no_merge)


if __name__ == "__main__":
    raise SystemExit(main())
