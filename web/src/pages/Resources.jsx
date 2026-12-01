import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams, useLocation, Navigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Badge from '@cloudscape-design/components/badge'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import CollectionPreferences from '@cloudscape-design/components/collection-preferences'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Pagination from '@cloudscape-design/components/pagination'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'

import TextFilter from '@cloudscape-design/components/text-filter'
import { useCollection } from '@cloudscape-design/collection-hooks'
import { api } from '../api'
import { useSession } from '../context'
import { useRecent } from '../prefs'
import { regionName } from '../regionNames'
import { ServiceIcon } from '../serviceIcons'
import { consoleServices } from '../serviceCatalogue'
import { serviceLabel, serviceLongName } from '../serviceLabels'
import { Shell, loadCatalogue } from '../components/Shell'
import { SERVICE_ROUTES } from '../serviceRoutes'

// A listing is capped, so emptying re-lists after each pass; this bounds the loop in case a bucket never reports empty.
const EMPTY_PASSES = 100

export default function Resources() {
  const { service: routeService } = useParams()
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region: sessionRegion, setRegion, meta } = useSession()
  const [searchParams] = useSearchParams()
  const urlRegion = searchParams.get('region') || ''
  // The address bar is the page's region: after a Back it may still name the previous page's region,
  // while the session has already moved on, so reading the session here would show the wrong list.
  const region = urlRegion || sessionRegion
  const { addRecent } = useRecent(meta?.me?.account)

  const service = routeService || 's3'
  const [catalogue, setCatalogue] = useState(null)
  const [rows, setRows] = useState([])
  const [preferences, setPreferences] = useState({
    pageSize: 20,
    contentDensity: 'comfortable',
  })
  const [flash, setFlash] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  // A link carries the region it was made in: adopt it once at mount, so the picker and the
  // stored session agree with the page. Writing the URL again from the session is the shell's job
  // (`changeRegion` does it on a pick), and doing it here as well fights the browser's Back button.
  const adopted = useRef(false)
  useEffect(() => {
    if (adopted.current) return
    adopted.current = true
    if (urlRegion && urlRegion !== sessionRegion) setRegion(urlRegion)
    // Mount only: the URL seeds the page, it does not own it afterwards.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const [selected, setSelected] = useState([])
  const [confirmingDelete, setConfirmingDelete] = useState(null)
  const [deleteConfirm, setDeleteConfirm] = useState('')
  const [confirmingEmpty, setConfirmingEmpty] = useState(null)
  const [emptyConfirm, setEmptyConfirm] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    loadCatalogue().then(setCatalogue).catch(() => setCatalogue(null))
  }, [])

  const spec = catalogue?.services?.[service]
  const operations = spec?.operations || []
  // `/:service/home` is a catch-all: only a service the catalogue reports is a page; the rest answer `unknown service`.
  const unknown = Boolean(catalogue) && !spec

  const load = useCallback(async () => {
    // A phantom service still runs this once, so gating on `catalogue` here would refetch every real page.
    if (!account) return
    setLoading(true)
    try {
      const payload = await api.browse(account, region, service)
      setRows(payload.resources || [])
      setError('')
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, service])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    addRecent(service)
  }, [service, addRecent])

  const serviceOptions = useMemo(() => {
    // Only the services the console can open: the rest redirect back to All services.
    const offered = new Set(consoleServices(catalogue))
    return (catalogue?.groups || [])
      .map((group) => ({
        label: group.label,
        options: group.services
          .filter((name) => offered.has(name))
          .map((name) => ({
            label: serviceLabel(name),
            value: name,
          })),
      }))
      .filter((group) => group.options.length > 0)
  }, [catalogue])

  useEffect(() => {
    setSelected([])
  }, [service])

  const removeBucket = async () => {
    if (!confirmingDelete) return
    setBusy(true)
    try {
      const payload = await api.exec({
        account,
        // The action follows the row's own region, which a bucket may have set for itself.
        region: selected[0]?.region || region,
        service: 's3',
        operation: 'delete-bucket',
        params: { Bucket: confirmingDelete },
      })
      if (payload.ok) {
        addFlash('success', `Bucket ${confirmingDelete} deleted.`)
        setConfirmingDelete(null)
        setSelected([])
        load()
      } else {
        addFlash('error', payload.error || 'Could not delete the bucket.')
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  // Emptying is one DeleteObjects request per listing, not one call per key.
  const emptyBucket = async () => {
    if (!confirmingEmpty) return
    const { name, region: targetRegion } = confirmingEmpty
    setBusy(true)
    try {
      const answer = await api.emptyBucket({
        account,
        region: targetRegion,
        bucket: name,
      })
      addFlash(
        'success',
        `Bucket ${name} emptied (${answer.removed ?? 0} objects deleted).`,
      )
      setConfirmingEmpty(null)
      load()
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  const visible = rows

  const { items: visibleRows, collectionProps, paginationProps, filterProps } =
    useCollection(visible, {
      filtering: {},
      sorting: {},
      pagination: { pageSize: preferences.pageSize },
    })

  const addFlash = (type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash([
      {
        id,
        type,
        content,
        dismissible: true,
        onDismiss: () =>
          setFlash((current) => current.filter((item) => item.id !== id)),
      },
    ])
  }

  // The create page hands back the name it made, so the list says so — once.
  useEffect(() => {
    const created = location.state?.created
    if (!created) return
    addFlash('success', `Bucket ${created} created.`)
    navigate(`${location.pathname}${location.search}`, { replace: true, state: null })
    // Mount only: the flash belongs to the navigation that brought us here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Copy an S3 ARN the way the console does, straight from the selection.
  const copyArn = async () => {
    const name = selected[0]?.name
    if (!name) return
    try {
      await navigator.clipboard.writeText(`arn:aws:s3:::${name}`)
      addFlash('success', `Copied arn:aws:s3:::${name}`)
    } catch {
      // clipboard denied: the ARN is derivable from the name on screen
      addFlash('error', `Could not copy. The ARN is arn:aws:s3:::${name}`)
    }
  }

  const resourceTable = (
    <Table
      {...collectionProps}
      items={visibleRows}
      loading={loading}
      loadingText="Reading resources"
      trackBy={(item) => `${item.region || ''}/${item.kind}/${item.name}`}
      columnDefinitions={[
        ...(service === 's3'
          ? []
          : [
              {
                id: 'kind',
                header: 'Kind',
                cell: (item) => item.kind,
                sortingField: 'kind',
                width: 130,
              },
            ]),
        {
          id: 'name',
          header: 'Name',
          cell: (item) =>
            service === 's3' ? (
              <Button variant="inline-link" onClick={() =>
                  navigate(
                    `/s3/buckets/${item.name}?region=${item.region || region}`,
                    { state: { created: item.detail?.created } },
                  )
                }>
                {item.name}
              </Button>
            ) : (
              <span className="mono">{item.name}</span>
            ),
          sortingField: 'name',
        },
        {
          id: 'region',
          header: service === 's3' ? 'AWS Region' : 'Region',
          cell: (item) =>
            item.region ? (
              <span>
                {regionName(item.region)}{' '}
                <span className="mono">{item.region}</span>
              </span>
            ) : (
              '\u2014'
            ),
          sortingField: 'region',
          width: 240,
        },
        ...(service === 's3'
          ? [
              {
                id: 'created',
                header: 'Creation date',
                cell: (item) => item.detail?.created || '\u2014',
                width: 230,
              },
            ]
          : [
              {
                id: 'detail',
                header: 'Detail',
                cell: (item) =>
                  [
                    ...Object.entries(item.detail || {})
                      .filter(([, value]) => value)
                      .map(([key, value]) => `${key}=${value}`),
                    item.owner?.user ? `created by ${item.owner.user}` : '',
                  ]
                    .filter(Boolean)
                    .join(' · '),
              },
            ]),
      ]}
      filter={
        <TextFilter
          {...filterProps}
          filteringPlaceholder={
            service === 's3' ? 'Find buckets by name' : 'Find a resource'
          }
        />
      }
      pagination={<Pagination {...paginationProps} />}
      preferences={
        <CollectionPreferences
          title="Resource preferences"
          confirmLabel="Confirm"
          cancelLabel="Cancel"
          preferences={preferences}
          onConfirm={({ detail }) => setPreferences(detail)}
          pageSizePreference={{
            title: 'Page size',
            options: [10, 20, 50].map((value) => ({
              value,
              label: `${value} resources`,
            })),
          }}
          contentDensityPreference={{
            title: 'Content density',
            description: 'Use compact mode to fit more resources on screen.',
          }}
        />
      }
      contentDensity={preferences.contentDensity}
      {...(service === 's3'
        ? {
            selectionType: 'single',
            selectedItems: selected,
            onSelectionChange: ({ detail }) => setSelected(detail.selectedItems),
          }
        : {})}
      header={
        <Header
          counter={`(${visible.length})`}
          description={
            service === 's3'
              ? 'Buckets are containers for data stored in S3.'
              : spec?.description
          }
          actions={
            service === 's3' ? (
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button disabled={!selected.length} onClick={copyArn}>
                  Copy ARN
                </Button>
                <Button
                  disabled={!selected.length}
                  onClick={() => {
                    setEmptyConfirm('')
                    setConfirmingEmpty({
                      name: selected[0].name,
                      region: selected[0].region || region,
                    })
                  }}
                >
                  Empty
                </Button>
                <Button
                  disabled={!selected.length}
                  onClick={() => {
                    setDeleteConfirm('')
                    setConfirmingDelete(selected[0].name)
                  }}
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={() => navigate('/s3/create')}>
                  Create bucket
                </Button>
              </SpaceBetween>
            ) : undefined
          }
        >
          {service === 's3'
            ? 'General purpose buckets'
            : `${serviceLabel(service)} resources`}
        </Header>
      }
      empty={
        <Box textAlign="center">
          <SpaceBetween size="s">
            <Box color="text-body-secondary">
              Nothing in this account yet.
            </Box>
            <Button iconName="refresh" onClick={load}>
              Refresh
            </Button>
          </SpaceBetween>
        </Box>
      }
    />
  )

  if (unknown) {
    // A name the console does not serve is a child of another service (S3 Tables and S3 Files) or nothing to show at all.
    return <Navigate to={SERVICE_ROUTES[service] || '/services'} replace />
  }

  return (
    <Shell
      breadcrumbs={[
        { text: serviceLongName(service), href: `/${service}/home` },
        { text: service === 's3' ? 'Buckets' : 'Resources' },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={
              spec?.description ||
              'Read-only view. This service has no GUI actions defined yet.'
            }
            info={
              operations.length === 0 ? <Badge color="grey">Read-only</Badge> : undefined
            }
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <ServiceIcon name={service} size={22} />
              {service === 's3' ? 'Buckets' : serviceLabel(service)}
            </span>
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {/* The console's S3 page has no service chooser: the service menu in the bar moves between services. */}
          {service !== 's3' && (
            <Container>
              <SpaceBetween size="s">
                <Select
                  selectedOption={
                    serviceOptions
                      .flatMap((group) => group.options)
                      .find((option) => option.value === service) || null
                  }
                  onChange={({ detail }) =>
                    detail.selectedOption?.value &&
                    navigate(`/resources/${detail.selectedOption.value}`)
                  }
                  options={serviceOptions}
                  placeholder="Choose a service"
                  ariaLabel="Service"
                />
                <Box color="text-body-secondary" fontSize="body-s">
                  Account <code>{account}</code> · region <code>{region}</code>
                  {' · '}
                  resources are read in that region
                </Box>
              </SpaceBetween>
            </Container>
          )}

          {error && (
            <Alert type="error" header="Could not read this service">
              {error}
            </Alert>
          )}

          {service === 'iam' && (
            <Alert type="info" header="The account root is not an IAM user">
              The 12-digit account identity is the root of the account. IAM users
              below are separate principals created inside it.
            </Alert>
          )}

          {resourceTable}

          <Modal
            visible={Boolean(confirmingEmpty)}
            onDismiss={() => setConfirmingEmpty(null)}
            header="Empty bucket?"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setConfirmingEmpty(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={emptyConfirm !== confirmingEmpty?.name}
                    onClick={emptyBucket}
                  >
                    Empty
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <Box>
                Delete every object in <code>{confirmingEmpty?.name}</code>? The
                bucket itself stays, and this cannot be undone.
              </Box>
              <FormField
                label="Type the bucket name to confirm"
                constraintText={`Expected: ${confirmingEmpty?.name || ''}`}
              >
                <Input
                  value={emptyConfirm}
                  onChange={({ detail }) => setEmptyConfirm(detail.value)}
                  placeholder={confirmingEmpty?.name || ''}
                />
              </FormField>
            </SpaceBetween>
          </Modal>

          <Modal
            visible={Boolean(confirmingDelete)}
            onDismiss={() => setConfirmingDelete(null)}
            header="Delete bucket?"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setConfirmingDelete(null)}>
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    loading={busy}
                    disabled={deleteConfirm !== confirmingDelete}
                    onClick={removeBucket}
                  >
                    Delete
                  </Button>
                </SpaceBetween>
              </Box>
            }
          >
            <SpaceBetween size="m">
              <Box>
                Delete <code>{confirmingDelete}</code> from account{' '}
                <code>{account}</code>? This cannot be undone.
              </Box>
              <FormField
                label="Type the bucket name to confirm"
                constraintText={`Expected: ${confirmingDelete}`}
              >
                <Input
                  value={deleteConfirm}
                  onChange={({ detail }) => setDeleteConfirm(detail.value)}
                  placeholder={confirmingDelete || ''}
                />
              </FormField>
            </SpaceBetween>
          </Modal>

        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
