"""Which half of the control a process runs: both (`all`), the console (`web`) or the gateway."""

from __future__ import annotations

import os

ROLES = ("all", "gateway", "web")
DEFAULT_ROLE = "all"


def resolve(role: str | None = None) -> str:
    """The role this process runs: the flag, then `EP_ROLE`, then both."""
    name = role if role is not None else os.environ.get("EP_ROLE") or DEFAULT_ROLE
    chosen = str(name).strip().lower()
    if chosen not in ROLES:
        raise SystemExit(
            f"control: unknown role {chosen!r}; expected one of {', '.join(ROLES)}"
        )
    return chosen


def from_argv(argv: list[str]) -> str:
    """`--role X` / `--role=X` out of a command line; anything else is refused."""
    role = None
    index = 0
    while index < len(argv):
        item = argv[index]
        if item == "--role":
            if index + 1 >= len(argv):
                raise SystemExit("control: --role needs a value")
            role = argv[index + 1]
            index += 2
            continue
        if item.startswith("--role="):
            role = item.split("=", 1)[1]
            index += 1
            continue
        raise SystemExit(f"control: unknown argument {item!r}")
    return resolve(role)
