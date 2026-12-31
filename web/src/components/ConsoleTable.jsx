// Every console table's behaviour in one place: columns you can resize and hide, a sort on each
// header, and collection preferences (page size, density, column order) kept per account.
//
// Callers pass the same props they always passed to Cloudscape's Table (header, loading, empty,
// selection, trackBy…). A column sorts on `item[column.id]` unless it declares `sortingField`,
// `sortingValue(item)` or `sortingComparator`. Sorting happens here rather than in Cloudscape so a
// comparator can be rebuilt on each render without losing the active sort.
import { useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Table from '@cloudscape-design/components/table'
import TextFilter from '@cloudscape-design/components/text-filter'
import Pagination from '@cloudscape-design/components/pagination'
import CollectionPreferences from '@cloudscape-design/components/collection-preferences'
import FormField from '@cloudscape-design/components/form-field'
import Toggle from '@cloudscape-design/components/toggle'
import { useCollection } from '@cloudscape-design/collection-hooks'
import { useSession } from '../context'
import { useResourceDocumentation, useTablePreferences } from '../prefs'

// Cloudscape marks a column sortable by the presence of a comparator or field. Columns that sort on
// their value need a comparator too, and every column needs a *distinct* stable one: the table uses
// function identity to tell which column is currently sorted. A comparator per (table, column) id,
// cached for the life of the page, gives that.
const NOOP_SORTERS = new Map()
const noopSorter = (tableId, id) => {
  const key = `${tableId}:${id}`
  if (!NOOP_SORTERS.has(key)) NOOP_SORTERS.set(key, () => 0)
  return NOOP_SORTERS.get(key)
}

const readField = (path, item) =>
  path.split('.').reduce((value, key) => (value == null ? undefined : value[key]), item)

const valueOf = (column, item) => {
  if (typeof column.sortingValue === 'function') return column.sortingValue(item)
  if (column.sortingField) return readField(column.sortingField, item)
  return item?.[column.id]
}

const compareValues = (left, right) => {
  if (typeof left === 'number' && typeof right === 'number') return left - right
  return String(left ?? '').localeCompare(String(right ?? ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  })
}

const hasSorter = (column) => Boolean(column.sortingComparator || column.sortingField)

const labelOf = (column) => (typeof column.header === 'string' ? column.header : column.id)

export default function ConsoleTable({
  tableId,
  items = [],
  columnDefinitions = [],
  paginated = false,
  pageSize = 20,
  pageSizeOptions = [10, 20, 50],
  itemNoun = 'items',
  preferencesTitle = 'Preferences',
  filterPlaceholder,
  filterAriaLabel,
  filterFunction,
  filterAddon,
  header,
  empty,
  ...rest
}) {
  const { meta } = useSession()
  const { pathname } = useLocation()
  const service = String(pathname || '').split('/')[1] || ''
  const { shown: documentationShown, setShown: setDocumentationShown } =
    useResourceDocumentation(service)
  const [sort, setSort] = useState(null)

  const columns = useMemo(
    () =>
      columnDefinitions.map((column, index) =>
        column.sortable === false || hasSorter(column)
          ? column
          : { ...column, sortingComparator: noopSorter(tableId, column.id ?? index) },
      ),
    [tableId, columnDefinitions],
  )

  const defaults = useMemo(
    () => ({
      pageSize,
      contentDensity: 'comfortable',
      contentDisplay: columnDefinitions.map(({ id }) => ({ id, visible: true })),
    }),
    [pageSize, columnDefinitions],
  )
  const [preferences, setPreferences] = useTablePreferences(
    tableId,
    defaults,
    meta?.me?.account,
  )

  const activeColumn = sort ? columns.find((column) => column.id === sort.id) : undefined
  const activeSort = activeColumn
    ? columnDefinitions.find((column) => column.id === activeColumn.id)
    : undefined
  const sorted = useMemo(() => {
    if (!activeSort) return items
    const direction = sort.descending ? -1 : 1
    const compare = activeSort.sortingComparator
      ? (left, right) => activeSort.sortingComparator(left, right) * direction
      : (left, right) =>
          compareValues(valueOf(activeSort, left), valueOf(activeSort, right)) * direction
    return [...items].sort(compare)
  }, [items, activeSort, sort])

  const collection = useCollection(sorted, {
    ...(filterPlaceholder
      ? { filtering: filterFunction ? { filteringFunction: filterFunction } : {} }
      : {}),
    ...(paginated ? { pagination: { pageSize: preferences.pageSize } } : {}),
  })

  return (
    <Table
      {...collection.collectionProps}
      {...rest}
      items={collection.items}
      columnDefinitions={columns}
      resizableColumns
      columnDisplay={preferences.contentDisplay}
      contentDensity={preferences.contentDensity}
      sortingColumn={activeColumn}
      sortingDescending={Boolean(sort?.descending)}
      onSortingChange={({ detail }) => {
        const id = detail.sortingColumn.id
        if (id) setSort({ id, descending: Boolean(detail.isDescending) })
      }}
      filter={
        filterPlaceholder ? (
          filterAddon ? (
            <div className="console-filter-row">
              <div className="console-filter-row__search">
                <TextFilter
                  {...collection.filterProps}
                  filteringPlaceholder={filterPlaceholder}
                  filteringAriaLabel={filterAriaLabel || filterPlaceholder}
                />
              </div>
              {filterAddon}
            </div>
          ) : (
            <TextFilter
              {...collection.filterProps}
              filteringPlaceholder={filterPlaceholder}
              filteringAriaLabel={filterAriaLabel || filterPlaceholder}
            />
          )
        ) : undefined
      }
      pagination={
        paginated ? <Pagination {...collection.paginationProps} /> : undefined
      }
      preferences={
        <CollectionPreferences
          title={preferencesTitle}
          confirmLabel="Confirm"
          cancelLabel="Cancel"
          preferences={{ ...preferences, custom: documentationShown }}
          onConfirm={({ detail }) => {
            setPreferences(detail)
            // The panel's own close button writes this immediately; the toggle follows Confirm.
            setDocumentationShown(detail.custom !== false)
          }}
          pageSizePreference={
            paginated
              ? {
                  title: 'Page size',
                  options: pageSizeOptions.map((value) => ({
                    value,
                    label: `${value} ${itemNoun}`,
                  })),
                }
              : undefined
          }
          contentDisplayPreference={{
            title: 'Column preferences',
            description: 'Choose which columns to show and the order they appear in.',
            options: columnDefinitions.map((column) => ({
              id: column.id,
              label: labelOf(column),
              alwaysVisible: Boolean(column.alwaysVisible),
            })),
          }}
          contentDensityPreference={{
            title: 'Content density',
            description: 'Use compact mode to fit more rows on screen.',
          }}
          customPreference={(custom, setCustom) => (
            <FormField description="The documentation panel at the top of this resource's pages. The panel's own close button hides it too.">
              <Toggle
                checked={custom !== false}
                onChange={({ detail }) => setCustom(detail.checked)}
              >
                Resource documentation
              </Toggle>
            </FormField>
          )}
        />
      }
      header={header}
      empty={empty}
    />
  )
}
