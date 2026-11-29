"""The architecture in tests: clients reach services through the gateway, never the emulator directly.

`(ui, terraform, cli) -> gateway -> MiniStack`. The UI speaks to the control, the control
and the bootstrap are the trusted half of the same deployment, and nothing else may
publish the emulator to a client. The registry protocol is the one client protocol ECR
adds, so it is served at the gateway too — `tests/control/test_registry_gateway.py`
proves the tenant, the credential and the forward.
"""

from __future__ import annotations

import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
COMPOSES = ["docker-compose.yml", "docker-compose.all.yml"]
# The console/control and the gateway: the only two ports a client is ever given.
CLIENT_PORTS = {"4570", "4571"}


def published(path: Path) -> dict[str, list[str]]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    ports: dict[str, list[str]] = {}
    for name, service in (data.get("services") or {}).items():
        entries = service.get("ports") or []
        if entries:
            ports[name] = [str(entry).rsplit(":", 1)[-1].split("/")[0] for entry in entries]
    return ports


def test_a_client_is_only_ever_given_the_control_or_the_gateway():
    for name in COMPOSES:
        ports = published(ROOT / name)
        assert set(ports) == {"emuplane"}, f"{name}: publishes {sorted(ports)}"
        assert set(ports["emuplane"]) == CLIENT_PORTS, f"{name}: {ports['emuplane']}"


def test_no_compose_publishes_the_emulator():
    for name in COMPOSES:
        ports = published(ROOT / name)
        flattened = {port for entries in ports.values() for port in entries}
        assert "4566" not in flattened, f"{name} publishes the emulator"


def test_only_the_trusted_half_names_the_backend():
    """`EP_BACKEND_URL` is the control's and the bootstrap's own path, never a client's."""
    trusted = {"control", "bootstrap", "tests", "qa", "scripts", ".github"}
    allowed = {
        "docker-compose.yml",
        "docker-compose.all.yml",
        "docker-compose.socket.yml",
        "test_architecture.py",
    }
    offenders = []
    for path in ROOT.rglob("*"):
        if path.suffix not in {".py", ".yml", ".yaml", ".toml"}:
            continue
        if {"node_modules", ".git"} & set(path.parts):
            continue
        relative = path.relative_to(ROOT)
        if set(relative.parts[:-1]) & trusted or relative.name in allowed:
            continue
        if "EP_BACKEND_URL" in path.read_text(encoding="utf-8", errors="ignore"):
            offenders.append(str(relative))
    assert not offenders, f"a client-facing file names the backend: {offenders}"



def test_every_module_app_imports_is_copied_into_the_image():
    """`control/` is copied by name, so an import that is not listed breaks the image at startup.

    The Dockerfile names each module deliberately: a narrower COPY keeps the build cache
    warm when only one file changes. The cost is that a module added to `app.py`'s imports
    silently ships nothing until it is added here too — which is how `ecr_sizes` failed on
    the first rebuild. Not every file in `control/` belongs in the image: `compatibility.py`
    is the gate's reader, so only what `app.py` imports is required.
    """
    control = ROOT / "control"
    imported = set()
    for line in (control / "app.py").read_text(encoding="utf-8").splitlines():
        found = re.match(r"^import (\w+)\b", line)
        if found and (control / f"{found.group(1)}.py").is_file():
            imported.add(found.group(1))
    copied = set()
    for line in (ROOT / "Dockerfile").read_text(encoding="utf-8").splitlines():
        if "control/" not in line or line.lstrip().startswith("#"):
            continue
        for token in line.replace("\\", " ").split():
            if token.startswith("control/") and token.endswith(".py"):
                copied.add(Path(token).stem)
    assert imported, "app.py imports none of its own modules"
    missing = sorted(imported - copied)
    assert not missing, f"the Dockerfile does not copy {missing} into /app"
