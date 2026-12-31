import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Badge from '@cloudscape-design/components/badge'
import Box from '@cloudscape-design/components/box'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Header from '@cloudscape-design/components/header'
import Link from '@cloudscape-design/components/link'
import Pagination from '@cloudscape-design/components/pagination'
import Table from '@cloudscape-design/components/table'
import TextFilter from '@cloudscape-design/components/text-filter'
import { useCollection } from '@cloudscape-design/collection-hooks'
import { LayoutGrid } from 'lucide-react'
import { Shell } from '../components/Shell'
import DocumentationSwitch from '../components/DocumentationSwitch'
import { docUrl } from '../docs'
import { consoleUrl } from '../consoleUrl'
import { serviceHref } from '../serviceRoutes'
import { serviceLabel } from '../serviceLabels'
import { ServiceIcon } from '../serviceIcons'
import manifest from '../serviceManifest.json'
import './services.css'

const SERVICES = manifest.services

// One console service can answer several advertised rows (CloudFormation facets, API Gateway
// versions): keep each row's own name there, so the catalogue still says which row is which.
const apiCounts = SERVICES.reduce((counts, entry) => {
  if (entry.api) counts[entry.api] = (counts[entry.api] || 0) + 1
  return counts
}, {})

const displayName = (entry) =>
  entry.api && apiCounts[entry.api] === 1 ? serviceLabel(entry.api) : entry.name

const Flag = ({ on }) =>
  on ? (
    <Badge color="green">Yes</Badge>
  ) : (
    <Box color="text-body-secondary">—</Box>
  )

const JOURNEY = {
  complete: { icon: '🟢', label: 'Complete' },
  progress: { icon: '🟡', label: 'In progress' },
  none: { icon: '🔴', label: 'Not started' },
}

const JOURNEY_RANK = { none: 0, progress: 1, complete: 2 }

const isFlag = (id) => ['catalogue', 'browse', 'icon', 'tests', 'coverage'].includes(id)

const isJourney = (id) => ['gui', 'cli'].includes(id)

const flagValue = (entry, id) =>
  id === 'tests' ? Boolean(entry.tests) : id === 'coverage' ? Boolean(entry.coverage) : Boolean(entry[id])

const compare = (left, right, id) => {
  if (id === 'name') {
    return displayName(left).localeCompare(displayName(right), undefined, {
      numeric: true,
      sensitivity: 'base',
    })
  }
  if (isFlag(id)) return Number(flagValue(left, id)) - Number(flagValue(right, id))
  if (isJourney(id)) return (JOURNEY_RANK[left[id]] ?? -1) - (JOURNEY_RANK[right[id]] ?? -1)
  return String(left[id] ?? '').localeCompare(String(right[id] ?? ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  })
}

const matches = (entry, text) =>
  [entry.name, entry.group, entry.api, displayName(entry)]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .includes(text.toLowerCase())

// Read-only audit of every service the emulator answers: the menu offers only the ones with a page and a mark.
export default function ServiceCatalogue() {
  const navigate = useNavigate()
  const [sort, setSort] = useState({ id: 'name', descending: false })

  const sorted = useMemo(
    () =>
      [...SERVICES].sort(
        (left, right) => compare(left, right, sort.id) * (sort.descending ? -1 : 1),
      ),
    [sort],
  )

  const collection = useCollection(sorted, {
    filtering: { filteringFunction: matches },
    pagination: { pageSize: 25 },
  })

  const totals = useMemo(
    () => ({
      services: SERVICES.length,
      catalogue: SERVICES.filter((entry) => entry.catalogue).length,
      browse: SERVICES.filter((entry) => entry.browse).length,
      icon: SERVICES.filter((entry) => entry.icon).length,
      tests: SERVICES.filter((entry) => entry.tests).length,
      coverage: SERVICES.filter((entry) => entry.coverage).length,
      guiComplete: SERVICES.filter((entry) => entry.gui === 'complete').length,
    }),
    [],
  )

  const columns = [
    {
      id: 'name',
      header: 'Service',
      sortingField: 'name',
      cell: (entry) => (
        <span className="catalogue-service">
          {entry.icon && (
            <ServiceIcon name={entry.icon} size={20} className="catalogue-service__icon" />
          )}
          {entry.catalogue ? (
            <Link
              href={consoleUrl(serviceHref(entry.api))}
              onFollow={(event) => {
                event.preventDefault()
                navigate(serviceHref(entry.api))
              }}
            >
              {displayName(entry)}
            </Link>
          ) : (
            displayName(entry)
          )}
        </span>
      ),
    },
    { id: 'group', header: 'Group', sortingField: 'group', width: 150, cell: (entry) => entry.group },
    {
      id: 'catalogue',
      header: 'Catalogue',
      sortingField: 'catalogue',
      width: 110,
      cell: (entry) => <Flag on={entry.catalogue} />,
    },
    {
      id: 'browse',
      header: 'Browse',
      sortingField: 'browse',
      width: 100,
      cell: (entry) => <Flag on={entry.browse} />,
    },
    {
      id: 'icon',
      header: 'Icon',
      sortingField: 'icon',
      width: 90,
      cell: (entry) => <Flag on={Boolean(entry.icon)} />,
    },
    {
      id: 'gui',
      header: 'GUI',
      sortingField: 'gui',
      width: 140,
      cell: (entry) =>
        entry.gui ? `${JOURNEY[entry.gui].icon} ${JOURNEY[entry.gui].label}` : '—',
    },
    {
      id: 'cli',
      header: 'CLI',
      sortingField: 'cli',
      width: 140,
      cell: (entry) =>
        entry.cli ? `${JOURNEY[entry.cli].icon} ${JOURNEY[entry.cli].label}` : '—',
    },
    {
      id: 'tests',
      header: 'Tests',
      sortingField: 'tests',
      width: 100,
      cell: (entry) => (
        <span title={entry.tests || 'no dedicated test module'}>
          <Flag on={Boolean(entry.tests)} />
        </span>
      ),
    },
    {
      id: 'coverage',
      header: 'Coverage',
      sortingField: 'coverage',
      width: 120,
      cell: (entry) =>
        entry.coverage ? (
          <Link href={docUrl(entry.coverage)} external>
            Coverage
          </Link>
        ) : (
          <Box color="text-body-secondary">—</Box>
        ),
    },
  ]

  const activeColumn = columns.find((column) => column.id === sort.id)

  return (
    <Shell
      activeHref="/services"
      breadcrumbs={[
        { text: 'All services', href: '/services' },
        { text: 'Service catalogue' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            actions={<DocumentationSwitch compact />}
            description={
              <span>
                <Box variant="span" display="block">
                  Every service MiniStack advertises, and which console surfaces carry it. The menu
                  offers only the services with a console page and an official mark, so this is the
                  audit of everything else.
                </Box>
                <Box variant="span" display="block" color="text-body-secondary">
                  {totals.services} services · {totals.catalogue} with console actions ·{' '}
                  {totals.browse} browsable · {totals.icon} with a mark · {totals.tests} tested ·{' '}
                  {totals.coverage} with a coverage page · {totals.guiComplete} GUI complete.
                </Box>
                <Box
                  variant="span"
                  display="block"
                  color="text-body-secondary"
                  fontSize="body-s"
                >
                  Catalogue is the action operations behind /api/exec; Browse is the generic
                  resource list; Icon is an official mark in serviceIcons.jsx (some services share
                  one); Tests is a dedicated test module (Stack Operations and StackSets share
                  CloudFormation's); Coverage links to the generated page on the documentation site; GUI and CLI show each service's coverage journey.
                </Box>
              </span>
            }
          >
            <span className="catalogue-title">
              <LayoutGrid size={24} aria-hidden="true" />
              Service catalogue
            </span>
          </Header>
        }
      >
        <Table
          {...collection.collectionProps}
          items={collection.items}
          columnDefinitions={columns}
          sortingColumn={activeColumn}
          sortingDescending={sort.descending}
          onSortingChange={({ detail }) =>
            setSort({
              id: detail.sortingColumn.id,
              descending: Boolean(detail.isDescending),
            })
          }
          filter={
            <TextFilter
              {...collection.filterProps}
              filteringPlaceholder="Find a service"
              filteringAriaLabel="Find a service"
            />
          }
          pagination={<Pagination {...collection.paginationProps} />}
          header={
            <Header variant="h2" counter={`(${totals.services})`}>
              Services
            </Header>
          }
          empty={
            <Box textAlign="center" color="inherit">
              No services match the filter.
            </Box>
          }
          stickyHeader
        />
      </ContentLayout>
    </Shell>
  )
}
