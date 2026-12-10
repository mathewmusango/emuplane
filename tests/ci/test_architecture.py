"""The architecture in tests: clients reach services through the gateway, never the emulator directly.

`(ui, terraform, cli) -> gateway -> MiniStack`. The UI speaks to the control, the control
and the bootstrap are the trusted half of the same deployment, and nothing else may
publish the emulator to a client. The registry protocol is the one client protocol ECR
adds, so it is served at the gateway too — `tests/control/test_registry_gateway.py`
proves the tenant, the credential and the forward.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
COMPOSES = ["docker-compose.yml", "docker-compose.all.yml"]
# Every file that passes the container contract to the `emuplane` service.
COMPOSE_FILES = ["docker-compose.yml", "docker-compose.all.yml", "docker-compose.socket.yml"]
# The role images as four services: the same contract, one role per service.
ROLES_COMPOSE = "docker-compose.roles.yml"
# The console/control and the gateway: the monolith serves both on one port, the split on two.
CLIENT_PORTS = {"4570"}
# Documented but deliberately not passed by compose: it overrides the version baked
# into the image, so a deployment sets it (or does not) rather than being handed it.
OVERRIDES = {"EP_VERSION"}


def published(path: Path) -> dict[str, list[str]]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    ports: dict[str, list[str]] = {}
    for name, service in (data.get("services") or {}).items():
        entries = service.get("ports") or []
        if entries:
            ports[name] = [str(entry).rsplit(":", 1)[-1].split("/")[0] for entry in entries]
    return ports


def test_a_client_is_only_ever_given_the_control_or_the_gateway():
    # One port in the monolith: `/console` and `/api` are the console's, `/` is the emulator's.
    for name in COMPOSES:
        ports = published(ROOT / name)
        assert set(ports) == {"emuplane"}, f"{name}: publishes {sorted(ports)}"
        assert set(ports["emuplane"]) == CLIENT_PORTS, f"{name}: {ports['emuplane']}"


def test_the_roles_compose_gives_each_client_its_own_port():
    """The split publishes the console and the gateway from their own services, nothing else."""
    ports = published(ROOT / ROLES_COMPOSE)
    assert ports == {"gateway": ["4571"], "web": ["4570"]}, ports


def test_no_compose_publishes_the_emulator():
    for name in COMPOSES + [ROLES_COMPOSE]:
        ports = published(ROOT / name)
        flattened = {port for entries in ports.values() for port in entries}
        assert "4566" not in flattened, f"{name} publishes the emulator"


def test_only_the_trusted_half_names_the_backend():
    """`EP_BACKEND_URL` is the control's and the bootstrap's own path, never a client's."""
    trusted = {"control", "bootstrap", "tests", "qa", "scripts", ".github", "kubernetes"}
    allowed = {
        "docker-compose.yml",
        "docker-compose.all.yml",
        "docker-compose.socket.yml",
        "docker-compose.roles.yml",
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



def documented_settings() -> set[str]:
    """The `EP_` keys named in the first column of the configuration table.

    Only table rows count: the prose above the table names retired keys (`EP_BACKEND`),
    and a prose mention is not a setting. One row can name two keys (`EP_MAIL_USER` /
    `EP_MAIL_PASSWORD`).
    """
    page = ROOT / "site" / "docs" / "reference" / "configuration.md"
    found: set[str] = set()
    for line in page.read_text(encoding="utf-8").splitlines():
        if not line.startswith("|"):
            continue
        first_cell = line.strip().strip("|").split("|")[0]
        for token in first_cell.split("/"):
            token = token.strip().strip("`").strip()
            if re.fullmatch(r"EP_[A-Z0-9_]+", token):
                found.add(token)
    return found


def compose_settings(path: Path, service: str = "emuplane") -> set[str]:
    """The `EP_` keys a compose file hands one service, anchors resolved."""
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    environment = ((data.get("services") or {}).get(service) or {}).get("environment") or {}
    if isinstance(environment, list):
        environment = dict(entry.split("=", 1) for entry in environment)
    return {key for key in environment if re.fullmatch(r"EP_[A-Z0-9_]+", key)}


def test_the_documented_settings_and_the_compose_contract_are_the_same_list():
    """Every container setting is documented, and every documented one is passed.

    A setting that only the control reads, or only the docs know, drifts until a
    deployment supplies the wrong one. This is the gate that keeps the two lists one
    list; `EP_VERSION` is the deliberate exception (see `OVERRIDES`).
    """
    documented = documented_settings() - OVERRIDES
    assert documented, "the configuration table names no settings"
    for name in COMPOSE_FILES:
        contract = compose_settings(ROOT / name)
        assert contract == documented, (
            f"{name}: not passed {sorted(documented - contract)}; "
            f"undocumented {sorted(contract - documented)}"
        )


def test_the_roles_stack_passes_the_documented_settings_to_the_console():
    """`web` is the all-in-one's `emuplane` service; the gateway and the job take less."""
    documented = documented_settings() - OVERRIDES
    contract = compose_settings(ROOT / ROLES_COMPOSE, "web")
    assert contract == documented, (
        f"{ROLES_COMPOSE} (web): not passed {sorted(documented - contract)}; "
        f"undocumented {sorted(contract - documented)}"
    )


def test_every_role_passes_only_documented_settings():
    documented = documented_settings() - OVERRIDES
    data = yaml.safe_load((ROOT / ROLES_COMPOSE).read_text(encoding="utf-8"))
    for name, service in (data.get("services") or {}).items():
        environment = service.get("environment") or {}
        if isinstance(environment, list):
            environment = dict(entry.split("=", 1) for entry in environment)
        keys = {key for key in environment if re.fullmatch(r"EP_[A-Z0-9_]+", key)}
        assert keys <= documented, f"{name} passes undocumented {sorted(keys - documented)}"


def test_the_account_closure_grace_is_one_value_in_every_install_shape():
    """Compose passes `EP_ACCOUNT_CLOSE_DAYS`; the chart renders it from one value."""
    assert "EP_ACCOUNT_CLOSE_DAYS" in compose_settings(ROOT / "docker-compose.yml")

    values = yaml.safe_load((ROOT / "charts" / "emuplane" / "values.yaml").read_text())
    assert values["global"]["account"]["closeDays"] >= 0

    template = (ROOT / "charts" / "emuplane" / "templates" / "shared.yaml.tpl").read_text()
    assert "EP_ACCOUNT_CLOSE_DAYS" in template

    schema = json.loads((ROOT / "charts" / "emuplane" / "values.schema.json").read_text())
    close = schema["properties"]["global"]["properties"]["account"]["properties"]["closeDays"]
    kinds = close["type"] if isinstance(close["type"], list) else [close["type"]]
    assert "integer" in kinds, close

    page = (ROOT / "site" / "docs" / "deployment" / "kubernetes-values.md").read_text()
    assert "global.account.closeDays" in page


def test_every_module_app_imports_is_copied_into_the_image():
    """`control/` is copied by name, so an import that is not listed breaks the image at startup.

    The Dockerfile names each module deliberately: a narrower COPY keeps the build cache
    warm when only one file changes. The cost is that a module added to an entrypoint's
    imports silently ships nothing until it is added here too — which is how `ecr_sizes`
    failed on the first rebuild. The imports live where they are needed: the entrypoints
    name the two handlers, and `core/state.py` names the flat modules they both use.
    Not every file in `control/` belongs in the image: `compatibility.py` is the gate's
    reader, so only what an entrypoint reaches is required.
    """
    control = ROOT / "control"
    sources = [
        control / "app.py",
        control / "gateway.py",
        control / "web.py",
        control / "core" / "state.py",
    ]
    imported = set()
    for source in sources:
        for line in source.read_text(encoding="utf-8").splitlines():
            found = re.match(r"^(?:import|from) (\w+)\b", line)
            if found and (control / f"{found.group(1)}.py").is_file():
                imported.add(found.group(1))
    copied = set()
    dockerfile = (ROOT / "Dockerfile").read_text(encoding="utf-8")
    for line in dockerfile.splitlines():
        if "control/" not in line or line.lstrip().startswith("#"):
            continue
        for token in line.replace("\\", " ").split():
            if token.startswith("control/") and token.endswith(".py"):
                copied.add(Path(token).stem)
    assert imported, "the entrypoints import none of their own modules"
    missing = sorted(imported - copied)
    assert not missing, f"the Dockerfile does not copy {missing} into /app"
    assert "COPY --chown=10001:10001 control/core /app/core" in dockerfile, (
        "the shared `control/core` package is not copied into /app"
    )
