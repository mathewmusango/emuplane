"""The Backstage descriptor is one Location index over per-entity files."""

from __future__ import annotations

import re
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
INDEX = ROOT / "catalog-info.yaml"
ENTITIES = ROOT / "backstage"

# Fields Backstage requires per kind; an entity missing one fails to process.
REQUIRED = {
    "Group": {"type"},
    "Domain": {"owner"},
    "System": {"owner"},
    "Component": {"type", "owner", "lifecycle"},
    "API": {"type", "owner", "lifecycle", "definition"},
    "Resource": {"type", "owner"},
}
NAME = re.compile(r"^[a-z0-9][a-z0-9._-]*$")


def documents(path: Path) -> list[dict]:
    """Every non-empty document in a YAML file."""
    text = path.read_text(encoding="utf-8")
    return [doc for doc in yaml.safe_load_all(text) if doc]


def targets() -> list[Path]:
    """The paths the root Location index points at."""
    index = documents(INDEX)
    assert len(index) == 1, "catalog-info.yaml must hold a single Location document"
    assert index[0]["kind"] == "Location", "catalog-info.yaml must be the Location index"
    return [ROOT / target for target in index[0]["spec"]["targets"]]


def test_the_index_lists_every_entity_file_once() -> None:
    """An entity file the index does not name is silently never ingested."""
    paths = targets()
    assert paths, "the index has no targets"
    assert len(paths) == len(set(paths)), "the index lists a target twice"
    for path in paths:
        assert path.is_file(), f"missing target {path.relative_to(ROOT)}"
    on_disk = set(ENTITIES.rglob("*.yaml"))
    orphaned = sorted(path.relative_to(ROOT) for path in on_disk - set(paths))
    missing = sorted(path.relative_to(ROOT) for path in set(paths) - on_disk)
    assert not orphaned and not missing, f"unindexed: {orphaned}, missing: {missing}"


def test_every_entity_declares_a_kind_and_a_unique_name() -> None:
    """References are `kind:namespace/name`, so a duplicate silently wins."""
    seen: set[tuple[str, str]] = set()
    for path in targets():
        for entity in documents(path):
            assert entity["apiVersion"] == "backstage.io/v1alpha1", path
            kind = entity["kind"]
            assert kind in REQUIRED, f"{path.relative_to(ROOT)}: unsupported kind {kind}"
            name = entity["metadata"]["name"]
            assert NAME.fullmatch(name), f"{path.relative_to(ROOT)}: bad name {name}"
            key = (kind, name)
            assert key not in seen, f"duplicate entity {kind}/{name}"
            seen.add(key)


def test_every_entity_has_the_fields_its_kind_requires() -> None:
    """A missing required field makes the entity fail to process."""
    for path in targets():
        for entity in documents(path):
            missing = REQUIRED[entity["kind"]] - set(entity.get("spec", {}))
            assert not missing, (
                f"{entity['kind']}/{entity['metadata']['name']} is missing "
                f"spec: {', '.join(sorted(missing))}"
            )


def test_the_filename_matches_the_entity_name() -> None:
    """One entity per file makes blame and CODEOWNERS land on the entity."""
    for path in targets():
        entities = documents(path)
        assert len(entities) == 1, f"{path.relative_to(ROOT)} holds {len(entities)} entities"
        name = entities[0]["metadata"]["name"]
        assert path.stem == name, f"{path.relative_to(ROOT)} holds {name}"
