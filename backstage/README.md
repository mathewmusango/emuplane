# Backstage catalog entities

One entity per file, grouped by kind. `../catalog-info.yaml` is the only file
that gets registered with a Backstage instance: it is a `Location` entity that
points at every file below, so adding an entity means adding the file and its
path to that list.

| Directory | Kind |
| --- | --- |
| `groups/` | `Group` |
| `domains/` | `Domain` |
| `systems/` | `System` |
| `components/` | `Component` |
| `apis/` | `API` |
| `resources/` | `Resource` |

Filenames match `metadata.name`, so references (`system: emuplane`,
`dependsOn: component:default/emuplane-gateway`) resolve by name and are
unaffected by moving a file.
