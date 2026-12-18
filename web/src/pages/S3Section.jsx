import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { api } from '../api'
import ConsoleTable from '../components/ConsoleTable'
import { useSession } from '../context'
import { Shell } from '../components/Shell'
import { consoleUrl } from '../consoleUrl'
import { ResourceSelect, roleOptions, useBrowseRows } from '../components/ResourcePicker'

// The S3 console's other tabs, only the ones this emulator backs: S3 Tables and S3 Files are separate APIs; directory and vector buckets have no backend.
const SECTIONS = {
  'table-buckets': {
    title: 'Table Buckets',
    summary:
      'Table buckets are the S3 Tables container for Apache Iceberg tables, their namespaces and policies.',
    source: 's3tables',
    list: api.s3TableBuckets,
    createOp: 'create-table-bucket',
    deleteOp: 'delete-table-bucket',
    columns: [
      {
        id: 'name',
        header: 'Name',
        alwaysVisible: true,
        sortingValue: (item) => item.name,
        cell: (item, navigate, region) => {
          const href = `/s3/table-buckets/${encodeURIComponent(item.name)}?region=${region}`
          return (
            <Link
              href={consoleUrl(href)}
              onFollow={(event) => {
                event.preventDefault()
                navigate(href)
              }}
            >
              {item.name}
            </Link>
          )
        },
        sortingField: 'name',
      },
      {
        id: 'arn',
        header: 'ARN',
        sortingValue: (item) => item.arn,
        cell: (item) => <span className="mono">{item.arn}</span>,
      },
      {
        id: 'created',
        header: 'Creation date',
        sortingValue: (item) => item.createdAt || '',
        cell: (item) => item.createdAt || '\u2014',
        width: 230,
      },
    ],
  },
  files: {
    title: 'File Systems',
    summary:
      'File systems let S3 data be mounted and shared; each one names the bucket behind it.',
    source: 's3files',
    list: api.s3FileSystems,
    createOp: 'create-file-system',
    deleteOp: 'delete-file-system',
    columns: [
      {
        id: 'name',
        header: 'Name',
        alwaysVisible: true,
        sortingValue: (item) => item.name || item.fileSystemId,
        cell: (item, navigate, region) => {
          const href = `/s3/files/${encodeURIComponent(item.fileSystemId)}?region=${region}`
          return (
            <Link
              href={consoleUrl(href)}
              onFollow={(event) => {
                event.preventDefault()
                navigate(href)
              }}
            >
              {item.name || item.fileSystemId}
            </Link>
          )
        },
      },
      {
        id: 'id',
        header: 'File system ID',
        sortingValue: (item) => item.fileSystemId,
        cell: (item) => <span className="mono">{item.fileSystemId}</span>,
      },
      { id: 'bucket', header: 'Bucket', cell: (item) => item.bucket },
      { id: 'status', header: 'Status', cell: (item) => item.status, width: 140 },
      {
        id: 'created',
        header: 'Creation date',
        sortingValue: (item) => Number(item.creationTime || 0),
        cell: (item) => stamp(item.creationTime),
        width: 230,
      },
    ],
  },
}

// S3 Files reports `creationTime` as epoch seconds.
const stamp = (value) => {
  if (!value) return '\u2014'
  const at = new Date(Number(value) * 1000)
  return Number.isNaN(at.getTime())
    ? String(value)
    : at.toISOString().replace('T', ' ').slice(0, 19)
}

function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash((all) => [
      ...all,
      {
        id,
        type,
        content,
        dismissible: true,
        onDismiss: () => setFlash((items) => items.filter((item) => item.id !== id)),
      },
    ])
  }, [])
  return [flash, add]
}

const run = (payload) => api.exec(payload, { keepErrors: true })

export default function S3Section({ section }) {
  const navigate = useNavigate()
  const { account, region } = useSession()
  const detail = SECTIONS[section]
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selected, setSelected] = useState([])
  const [flash, addFlash] = useFlash()
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const [bucketChoice, setBucketChoice] = useState(null)
  const [buckets, setBuckets] = useState([])
  const [roleArn, setRoleArn] = useState('')
  const [busy, setBusy] = useState(false)
  const iamRows = useBrowseRows('iam', region)
  const roles = roleOptions(iamRows)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await detail.list(account, region)
      setRows(answer?.items || [])
      setError('')
    } catch (err) {
      setRows([])
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, detail])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (section !== 'files' || !account) return undefined
    let live = true
    api
      .browse(account, 'all', 's3')
      .then((payload) => {
        if (live) setBuckets((payload.resources || []).map((row) => row.name).filter(Boolean))
      })
      .catch(() => {
        if (live) setBuckets([])
      })
    return () => {
      live = false
    }
  }, [section, account])

  if (!detail) return null

  const parameters = (row) =>
    section === 'table-buckets' ? { tableBucketARN: row.arn } : { fileSystemId: row.fileSystemId }

  const create = async () => {
    setBusy(true)
    try {
      const params =
        section === 'table-buckets'
          ? { name: name.trim() }
          : { bucket: bucketChoice?.value || '', roleArn: roleArn.trim(), name: name.trim() }
      const answer = await run({
        account,
        region,
        service: detail.source,
        operation: detail.createOp,
        params,
      })
      if (answer.ok) {
        addFlash('success', `${detail.title} created.`)
        setCreating(false)
        setName('')
        setBucketChoice(null)
        setRoleArn('')
        await load()
      } else {
        addFlash('error', answer.error || 'The emulator refused the change.')
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (row) => {
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: detail.source,
        operation: detail.deleteOp,
        params: parameters(row),
      })
      if (answer.ok) {
        addFlash('success', `${detail.title} deleted.`)
        setSelected([])
        await load()
      } else {
        addFlash('error', answer.error || 'The emulator refused the change.')
      }
    } finally {
      setBusy(false)
    }
  }

  const columns = detail.columns.map((column) => ({
    ...column,
    cell: (item) => column.cell(item, navigate, region),
  }))

  const canCreate =
    section === 'table-buckets'
      ? Boolean(name.trim())
      : Boolean(bucketChoice?.value && roleArn.trim())

  return (
    <Shell breadcrumbs={[{ text: 'Amazon S3', href: '/s3/home' }, { text: detail.title }]}>
      <ContentLayout
        header={
          <Header variant="h1" description={detail.summary}>
            {detail.title}
          </Header>
        }
      >
        <Container>
          <SpaceBetween size="m">
            {flash.length > 0 && <Flashbar items={flash} />}
            {error && (
              <Alert type="error" header="Could not read this listing">
                {error}
              </Alert>
            )}
            <ConsoleTable
              tableId={`s3-${section}`}
              items={rows}
              loading={loading}
              loadingText={`Reading ${detail.title.toLowerCase()}`}
              selectionType="single"
              selectedItems={selected}
              onSelectionChange={({ detail: change }) => setSelected(change.selectedItems)}
              columnDefinitions={columns}
              trackBy={(item) => item.arn || item.fileSystemId || item.name}
              itemNoun={detail.title.toLowerCase()}
              preferencesTitle={`${detail.title} preferences`}
              header={
                <Header
                  counter={`(${rows.length})`}
                  actions={
                    <SpaceBetween direction="horizontal" size="xs">
                      <Button iconName="refresh" ariaLabel={`Refresh ${detail.title}`} onClick={load} />
                      <Button
                        disabled={selected.length !== 1}
                        loading={busy}
                        onClick={() => remove(selected[0])}
                      >
                        Delete
                      </Button>
                      <Button variant="primary" onClick={() => setCreating(true)}>
                        {section === 'table-buckets' ? 'Create table bucket' : 'Create file system'}
                      </Button>
                    </SpaceBetween>
                  }
                >
                  {detail.title}
                </Header>
              }
              empty={
                <Box textAlign="center" color="text-body-secondary">
                  No {detail.title.toLowerCase()} in this account and region.
                </Box>
              }
            />
          </SpaceBetween>
        </Container>
      </ContentLayout>

      <Modal
        visible={creating}
        onDismiss={() => setCreating(false)}
        header={section === 'table-buckets' ? 'Create table bucket' : 'Create file system'}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setCreating(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!canCreate} onClick={create}>
                {section === 'table-buckets' ? 'Create table bucket' : 'Create file system'}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Name" constraintText={section === 'table-buckets' ? 'Required' : 'Optional'}>
            <Input value={name} onChange={({ detail: change }) => setName(change.value)} />
          </FormField>
          {section === 'files' && (
            <>
              <FormField label="Bucket" constraintText="Required">
                <Select
                  selectedOption={bucketChoice}
                  onChange={({ detail: change }) => setBucketChoice(change.selectedOption)}
                  options={buckets.map((item) => ({ label: item, value: item }))}
                  placeholder="Choose a bucket (e.g. logs-bucket)"
                  filteringType="auto"
                  filteringAriaLabel="Filter buckets"
                  empty="No S3 buckets in this account"
                />
              </FormField>
              <ResourceSelect
                label="Role ARN"
                value={roleArn}
                onChange={setRoleArn}
                options={roles}
                placeholder="Choose an IAM role"
                constraintText="Required"
                empty="No IAM roles exist in this account."
              />
            </>
          )}
        </SpaceBetween>
      </Modal>
    </Shell>
  )
}
