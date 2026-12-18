// S3 Tables: one table bucket's overview, namespaces and tables, and its configuration.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import { PolicyEditor } from '../components/PolicyEditor'
import { Shell } from '../components/Shell'
import { useSession } from '../context'

const payloadOf = (answer) => {
  try {
    return JSON.parse(answer?.body || '{}')
  } catch {
    return {}
  }
}

const stamp = (value) => {
  if (!value) return '\u2014'
  const at = new Date(value)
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

export function S3TableBucketDetail() {
  const { name = '' } = useParams()
  const navigate = useNavigate()
  const { account, region } = useSession()
  const [flash, addFlash] = useFlash()
  const [tab, setTab] = useState('overview')
  const [bucket, setBucket] = useState(null)
  const [encryption, setEncryption] = useState(null)
  const [storageClass, setStorageClass] = useState(null)
  const [maintenance, setMaintenance] = useState(null)
  const [metrics, setMetrics] = useState(null)
  const [policy, setPolicy] = useState('')
  const [policyNotice, setPolicyNotice] = useState('')
  const [tags, setTags] = useState({})
  const [loading, setLoading] = useState(true)
  const [namespaces, setNamespaces] = useState([])
  const [namespacesLoading, setNamespacesLoading] = useState(true)
  const [namespace, setNamespace] = useState('')
  const [tables, setTables] = useState([])
  const [tablesLoading, setTablesLoading] = useState(false)
  const [activeNamespace, setActiveNamespace] = useState('')
  const [tableName, setTableName] = useState('')
  const [selectedTable, setSelectedTable] = useState(null)
  const [tableDetails, setTableDetails] = useState(null)
  const [namespaceDetails, setNamespaceDetails] = useState(null)
  const [dialog, setDialog] = useState('')
  const [form, setForm] = useState({})
  const [busy, setBusy] = useState(false)

  const arn = `arn:aws:s3tables:${region}:${account}:bucket/${name}`

  const exec = useCallback(
    (operation, params = {}) =>
      api.exec(
        { account, region, service: 's3tables', operation, params },
        { keepErrors: true },
      ),
    [account, region],
  )

  const loadBucket = useCallback(async () => {
    setLoading(true)
    const [described, encrypted, storage, maintained, metric, policyAnswer, tagAnswer] =
      await Promise.all([
        exec('get-table-bucket', { tableBucketARN: arn }),
        exec('get-table-bucket-encryption', { tableBucketARN: arn }),
        exec('get-table-bucket-storage-class', { tableBucketARN: arn }),
        exec('get-table-bucket-maintenance-configuration', { tableBucketARN: arn }),
        exec('get-table-bucket-metrics-configuration', { tableBucketARN: arn }),
        exec('get-table-bucket-policy', { tableBucketARN: arn }),
        exec('list-tags-for-resource', { resourceArn: arn }),
      ])
    setBucket(described.ok ? payloadOf(described) : null)
    setEncryption(encrypted.ok ? payloadOf(encrypted).encryptionConfiguration || null : null)
    setStorageClass(storage.ok ? payloadOf(storage).storageClassConfiguration || null : null)
    setMaintenance(maintained.ok ? payloadOf(maintained).configuration || null : null)
    setMetrics(metric.ok ? payloadOf(metric) : null)
    setPolicy(policyAnswer.ok ? payloadOf(policyAnswer).resourcePolicy || '' : '')
    setPolicyNotice(policyAnswer.ok ? '' : policyAnswer.error || '')
    setTags(tagAnswer.ok ? payloadOf(tagAnswer).tags || {} : {})
    setLoading(false)
  }, [exec, arn])

  const loadNamespaces = useCallback(async () => {
    setNamespacesLoading(true)
    const answer = await exec('list-namespaces', { tableBucketARN: arn })
    setNamespaces(answer.ok ? (payloadOf(answer).namespaces || []).map((row) => row.namespace?.[0] || row.namespace).filter(Boolean) : [])
    setNamespacesLoading(false)
  }, [exec, arn])

  const loadTables = useCallback(
    async (namespaceName) => {
      setTablesLoading(true)
      const answer = await exec('list-tables', { tableBucketARN: arn, namespace: namespaceName })
      setTables(answer.ok ? payloadOf(answer).tables || [] : [])
      setTablesLoading(false)
    },
    [exec, arn],
  )

  useEffect(() => {
    loadBucket()
    loadNamespaces()
  }, [loadBucket, loadNamespaces])

  useEffect(() => {
    if (activeNamespace) loadTables(activeNamespace)
  }, [activeNamespace, loadTables])

  const act = async (operation, params, message, after) => {
    setBusy(true)
    const answer = await exec(operation, params)
    if (answer.ok) {
      addFlash('success', message)
      if (after) await after()
    } else {
      addFlash('error', answer.error || 'The emulator refused the change.')
    }
    setBusy(false)
    return answer
  }

  const removeBucket = async () => {
    const answer = await act(
      'delete-table-bucket',
      { tableBucketARN: arn },
      `Table bucket ${name} deleted.`,
    )
    if (answer.ok) navigate(`/s3/table-buckets?region=${region}`)
  }

  const createNamespace = async () => {
    const answer = await act(
      'create-namespace',
      { tableBucketARN: arn, namespace: namespace.trim() },
      `Namespace ${namespace.trim()} created.`,
      loadNamespaces,
    )
    if (answer.ok) {
      setDialog('')
      setNamespace('')
    }
  }

  const deleteNamespace = async (value) => {
    await act(
      'delete-namespace',
      { tableBucketARN: arn, namespace: value },
      `Namespace ${value} deleted.`,
      async () => {
        if (activeNamespace === value) {
          setActiveNamespace('')
          setTables([])
        }
        await loadNamespaces()
      },
    )
  }

  const showNamespace = async (value) => {
    const answer = await exec('get-namespace', { tableBucketARN: arn, namespace: value })
    setNamespaceDetails({ title: `Namespace ${value}`, body: answer.ok ? payloadOf(answer) : {} })
    setDialog('namespace-details')
  }

  const createTable = async () => {
    const answer = await act(
      'create-table',
      { tableBucketARN: arn, namespace: activeNamespace, name: tableName.trim(), format: 'ICEBERG' },
      `Table ${tableName.trim()} created.`,
      () => loadTables(activeNamespace),
    )
    if (answer.ok) {
      setDialog('')
      setTableName('')
    }
  }

  const deleteTable = async (row) => {
    await act(
      'delete-table',
      { tableBucketARN: arn, namespace: activeNamespace, name: row.name },
      `Table ${row.name} deleted.`,
      () => loadTables(activeNamespace),
    )
  }

  const showTable = async (row) => {
    setSelectedTable(row)
    const [
      details,
      metadata,
      policyAnswer,
      encryptionAnswer,
      storageAnswer,
      maintenanceAnswer,
      jobAnswer,
    ] = await Promise.all([
      exec('get-table', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
      exec('get-table-metadata-location', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
      exec('get-table-policy', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
      exec('get-table-encryption', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
      exec('get-table-storage-class', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
      exec('get-table-maintenance-configuration', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
      exec('get-table-maintenance-job-status', { tableBucketARN: arn, namespace: activeNamespace, name: row.name }),
    ])
    setTableDetails({
      details: details.ok ? payloadOf(details) : {},
      metadata: metadata.ok ? payloadOf(metadata) : {},
      policy: policyAnswer.ok ? payloadOf(policyAnswer).resourcePolicy || '' : '',
      encryption: encryptionAnswer.ok ? payloadOf(encryptionAnswer).encryptionConfiguration || {} : {},
      storage: storageAnswer.ok ? payloadOf(storageAnswer).storageClassConfiguration || {} : {},
      maintenance: maintenanceAnswer.ok ? payloadOf(maintenanceAnswer).configuration || {} : {},
      maintenanceJobStatus: jobAnswer.ok ? payloadOf(jobAnswer) : {},
    })
    setDialog('table-details')
  }

  const saveTablePolicy = async () => {
    const params = { tableBucketARN: arn, namespace: activeNamespace, name: selectedTable.name }
    if (form.policy?.trim()) {
      await act('put-table-policy', { ...params, resourcePolicy: form.policy.trim() }, 'Table policy saved.')
    } else {
      await act('delete-table-policy', params, 'Table policy deleted.')
    }
    if (selectedTable) await showTable(selectedTable)
  }

  const saveTableMaintenance = async () => {
    await act(
      'put-table-maintenance-configuration',
      {
        tableBucketARN: arn,
        namespace: activeNamespace,
        name: selectedTable.name,
        kind: form.kind || 'icebergUnreferencedFileRemoval',
        valueJson: form.valueJson || '{"status":"enabled"}',
      },
      'Table maintenance configuration saved.',
    )
    if (selectedTable) await showTable(selectedTable)
  }

  const untag = async (key) => {
    await act(
      'untag-resource',
      { resourceArn: arn, tagKeys: key },
      `Tag ${key} removed.`,
      loadBucket,
    )
  }

  const renameTable = async () => {
    const answer = await act(
      'rename-table',
      {
        tableBucketARN: arn,
        namespace: activeNamespace,
        name: selectedTable.name,
        newName: form.newName.trim(),
      },
      `Table renamed to ${form.newName.trim()}.`,
      () => loadTables(activeNamespace),
    )
    if (answer.ok) {
      setDialog('')
      setSelectedTable(null)
    }
  }

  const resetEncryption = async () => {
    await act(
      'delete-table-bucket-encryption',
      { tableBucketARN: arn },
      'Encryption configuration reset.',
      loadBucket,
    )
    setDialog('')
  }

  const saveConfiguration = async () => {
    if (dialog === 'policy') {
      if (form.policy?.trim()) {
        await act(
          'put-table-bucket-policy',
          { tableBucketARN: arn, resourcePolicy: form.policy.trim() },
          'Table bucket policy saved.',
          loadBucket,
        )
      } else {
        await act(
          'delete-table-bucket-policy',
          { tableBucketARN: arn },
          'Table bucket policy deleted.',
          loadBucket,
        )
      }
    } else if (dialog === 'encryption') {
      await act(
        'put-table-bucket-encryption',
        { tableBucketARN: arn, sseAlgorithm: form.sseAlgorithm || 'AES256', kmsKeyArn: form.kmsKeyArn || '' },
        'Encryption configuration saved.',
        loadBucket,
      )
    } else if (dialog === 'storage-class') {
      await act(
        'put-table-bucket-storage-class',
        { tableBucketARN: arn, storageClass: form.storageClass || 'STANDARD' },
        'Storage class saved.',
        loadBucket,
      )
    } else if (dialog === 'maintenance') {
      await act(
        'put-table-bucket-maintenance-configuration',
        {
          tableBucketARN: arn,
          kind: form.kind || 'icebergUnreferencedFileRemoval',
          valueJson: form.valueJson || '{"status":"enabled"}',
        },
        'Maintenance configuration saved.',
        loadBucket,
      )
    } else if (dialog === 'tags') {
      await act(
        'tag-resource',
        { resourceArn: arn, tags: form.tags || '' },
        'Tags saved.',
        loadBucket,
      )
    }
    setDialog('')
  }

  const toggleMetrics = async () => {
    if (metrics) {
      await act(
        'delete-table-bucket-metrics-configuration',
        { tableBucketARN: arn },
        'Table bucket metrics disabled.',
        loadBucket,
      )
    } else {
      await act(
        'put-table-bucket-metrics-configuration',
        { tableBucketARN: arn },
        'Table bucket metrics enabled.',
        loadBucket,
      )
    }
  }

  const overview = (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh table bucket" onClick={loadBucket} />
                <Button onClick={() => setDialog('encryption')}>Edit encryption</Button>
              </SpaceBetween>
            }
          >
            Overview
          </Header>
        }
      >
        {loading ? (
          <Box color="text-body-secondary">Reading the table bucket…</Box>
        ) : !bucket ? (
          <Alert type="error" header="Could not read this table bucket">
            It may have been deleted, or it belongs to another account.
          </Alert>
        ) : (
          <ColumnLayout columns={3} variant="text-grid">
            <Box><Box variant="awsui-key-label">Name</Box>{bucket.name}</Box>
            <Box><Box variant="awsui-key-label">ARN</Box><span className="mono">{bucket.arn}</span></Box>
            <Box><Box variant="awsui-key-label">Created</Box>{stamp(bucket.createdAt)}</Box>
            <Box><Box variant="awsui-key-label">Type</Box>{bucket.type || 'customer'}</Box>
            <Box><Box variant="awsui-key-label">Encryption</Box>{encryption?.sseAlgorithm || 'AES256'}</Box>
            <Box><Box variant="awsui-key-label">Storage class</Box>{storageClass?.storageClass || 'STANDARD'}</Box>
            <Box><Box variant="awsui-key-label">Metrics</Box>{metrics?.id ? `Enabled (${metrics.id})` : 'Disabled'}</Box>
          </ColumnLayout>
        )}
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            description="Maintenance jobs keep Iceberg tables compact and snapshots bounded."
            actions={<Button onClick={() => setDialog('maintenance')}>Edit maintenance</Button>}
          >
            Maintenance configuration
          </Header>
        }
      >
        {maintenance ? (
          <pre className="result-body">{JSON.stringify(maintenance, null, 2)}</pre>
        ) : (
          <Box color="text-body-secondary">No maintenance configuration is recorded.</Box>
        )}
      </Container>

      <Container
        header={
          <Header
            variant="h2"
            description="A resource policy controls who may read and write tables in this bucket."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setDialog('policy')}>Edit policy</Button>
              </SpaceBetween>
            }
          >
            Resource policy
          </Header>
        }
      >
        {policy ? (
          <pre className="result-body">{policy}</pre>
        ) : (
          <Box color="text-body-secondary">{policyNotice || 'No resource policy is set.'}</Box>
        )}
      </Container>

      <Container header={<Header variant="h2" actions={<Button onClick={() => setDialog('tags')}>Edit tags</Button>}>Tags</Header>}>
        {Object.keys(tags).length ? (
          <ColumnLayout columns={3} variant="text-grid">
            {Object.entries(tags).map(([key, value]) => (
              <Box key={key}>
                <Box variant="awsui-key-label">{key}</Box>
                {value}{' '}
                <Button variant="inline-link" loading={busy} onClick={() => untag(key)}>
                  Remove
                </Button>
              </Box>
            ))}
          </ColumnLayout>
        ) : (
          <Box color="text-body-secondary">No tags.</Box>
        )}
      </Container>
    </SpaceBetween>
  )

  const namespacesTab = (
    <SpaceBetween size="l">
      <Container
        header={
          <Header
            variant="h2"
            counter={`(${namespaces.length})`}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh namespaces" onClick={loadNamespaces} />
                <Button variant="primary" onClick={() => setDialog('namespace')}>Create namespace</Button>
              </SpaceBetween>
            }
          >
            Namespaces
          </Header>
        }
      >
        <Table
          items={namespaces.map((value) => ({ value }))}
          loading={namespacesLoading}
          loadingText="Reading namespaces"
          trackBy="value"
          columnDefinitions={[
            {
              id: 'name',
              header: 'Namespace',
              cell: (row) => (
                <Button variant="inline-link" onClick={() => setActiveNamespace(row.value)}>
                  {row.value}
                </Button>
              ),
            },
            {
              id: 'actions',
              header: '',
              cell: (row) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" onClick={() => showNamespace(row.value)}>
                    Details
                  </Button>
                  <Button variant="inline-link" loading={busy} onClick={() => deleteNamespace(row.value)}>
                    Delete
                  </Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No namespaces yet.</Box>}
        />
      </Container>

      {activeNamespace && (
        <Container
          header={
            <Header
              variant="h2"
              counter={`(${tables.length})`}
              description={`Tables in ${activeNamespace}.`}
              actions={
                <SpaceBetween direction="horizontal" size="xs">
                  <Button iconName="refresh" ariaLabel="Refresh tables" onClick={() => loadTables(activeNamespace)} />
                  <Button variant="primary" onClick={() => setDialog('table')}>Create table</Button>
                </SpaceBetween>
              }
            >
              Tables
            </Header>
          }
        >
          <Table
            items={tables}
            loading={tablesLoading}
            loadingText="Reading tables"
            trackBy={(row) => row.tableARN || row.name}
            columnDefinitions={[
              { id: 'name', header: 'Name', cell: (row) => row.name },
              { id: 'arn', header: 'Table ARN', cell: (row) => <span className="mono">{row.tableARN}</span> },
              { id: 'created', header: 'Created', cell: (row) => stamp(row.createdAt) },
              {
                id: 'actions',
                header: '',
                cell: (row) => (
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button variant="inline-link" onClick={() => showTable(row)}>Details</Button>
                    <Button
                      variant="inline-link"
                      onClick={() => {
                        setSelectedTable(row)
                        setForm({ newName: row.name })
                        setDialog('rename')
                      }}
                    >
                      Rename
                    </Button>
                    <Button variant="inline-link" loading={busy} onClick={() => deleteTable(row)}>
                      Delete
                    </Button>
                  </SpaceBetween>
                ),
              },
            ]}
            empty={<Box textAlign="center">No tables in this namespace.</Box>}
          />
        </Container>
      )}
    </SpaceBetween>
  )

  return (
    <Shell
      breadcrumbs={[
        { text: 'Amazon S3', href: '/s3/home' },
        { text: 'Table Buckets', href: '/s3/table-buckets' },
        { text: name },
      ]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<span className="mono">{arn}</span>}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={toggleMetrics} loading={busy}>
                  {metrics ? 'Disable metrics' : 'Enable metrics'}
                </Button>
                <Button onClick={() => setDialog('storage-class')}>Edit storage class</Button>
                <Button loading={busy} onClick={removeBucket}>Delete</Button>
              </SpaceBetween>
            }
          >
            {name}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          <Tabs
            activeTabId={tab}
            onChange={({ detail }) => setTab(detail.activeTabId)}
            tabs={[
              { id: 'overview', label: 'Overview', content: tab === 'overview' ? overview : null },
              { id: 'namespaces', label: 'Namespaces', content: tab === 'namespaces' ? namespacesTab : null },
            ]}
          />
        </SpaceBetween>
      </ContentLayout>

      <Modal
        visible={dialog === 'namespace'}
        onDismiss={() => setDialog('')}
        header="Create namespace"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!namespace.trim()} onClick={createNamespace}>
                Create namespace
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Namespace" constraintText="Required">
          <Input value={namespace} onChange={({ detail }) => setNamespace(detail.value)} />
        </FormField>
      </Modal>

      <Modal
        visible={dialog === 'table'}
        onDismiss={() => setDialog('')}
        header="Create table"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!tableName.trim()} onClick={createTable}>
                Create table
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Table name" constraintText="Required">
          <Input value={tableName} onChange={({ detail }) => setTableName(detail.value)} />
        </FormField>
      </Modal>

      <Modal
        visible={dialog === 'rename'}
        onDismiss={() => setDialog('')}
        header={`Rename ${selectedTable?.name || 'table'}`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!form.newName?.trim()}
                onClick={renameTable}
              >
                Rename table
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="New table name" constraintText="Required">
          <Input
            value={form.newName || ''}
            onChange={({ detail }) => setForm((current) => ({ ...current, newName: detail.value }))}
          />
        </FormField>
      </Modal>

      <Modal
        visible={dialog === 'table-details'}
        onDismiss={() => {
          setDialog('')
          setSelectedTable(null)
          setTableDetails(null)
        }}
        header={`Table ${selectedTable?.name || ''}`}
        size="large"
        footer={<Box float="right"><Button onClick={() => { setDialog(''); setSelectedTable(null); setTableDetails(null) }}>Close</Button></Box>}
      >
        {tableDetails && (
          <SpaceBetween size="m">
            <SpaceBetween direction="horizontal" size="xs">
              <Button
                onClick={() => {
                  setForm({ policy: tableDetails.policy || '' })
                  setDialog('table-policy')
                }}
              >
                Edit policy
              </Button>
              <Button
                onClick={() => {
                  setForm({
                    kind: 'icebergUnreferencedFileRemoval',
                    valueJson: JSON.stringify(tableDetails.maintenance || {}, null, 2),
                  })
                  setDialog('table-maintenance')
                }}
              >
                Edit maintenance
              </Button>
            </SpaceBetween>
            <pre className="result-body">{JSON.stringify(tableDetails.details, null, 2)}</pre>
            <Box><Box variant="awsui-key-label">Metadata location</Box><span className="mono">{tableDetails.metadata.metadataLocation || '\u2014'}</span></Box>
            <Box><Box variant="awsui-key-label">Warehouse location</Box><span className="mono">{tableDetails.metadata.warehouseLocation || '\u2014'}</span></Box>
            <Box><Box variant="awsui-key-label">Encryption</Box>{tableDetails.encryption.sseAlgorithm || 'AES256'}</Box>
            <Box><Box variant="awsui-key-label">Storage class</Box>{tableDetails.storage.storageClass || 'STANDARD'}</Box>
            <pre className="result-body">{JSON.stringify(tableDetails.maintenance, null, 2)}</pre>
            <Box><Box variant="awsui-key-label">Maintenance job status</Box><pre className="result-body">{JSON.stringify(tableDetails.maintenanceJobStatus, null, 2)}</pre></Box>
            {tableDetails.policy && <pre className="result-body">{tableDetails.policy}</pre>}
          </SpaceBetween>
        )}
      </Modal>

      <Modal
        visible={dialog === 'table-policy'}
        onDismiss={() => setDialog('table-details')}
        header="Table policy"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('table-details')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveTablePolicy}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <PolicyEditor
          value={form.policy ?? ''}
          onChange={(value) => setForm((current) => ({ ...current, policy: value }))}
          label="Resource policy (JSON)"
          description="Leave it empty and save to delete the policy."
          rows={12}
          mode="resource"
        />
      </Modal>

      <Modal
        visible={dialog === 'table-maintenance'}
        onDismiss={() => setDialog('table-details')}
        header="Table maintenance configuration"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('table-details')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveTableMaintenance}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Maintenance type">
            <Input
              value={form.kind ?? 'icebergUnreferencedFileRemoval'}
              onChange={({ detail }) => setForm((current) => ({ ...current, kind: detail.value }))}
            />
          </FormField>
          <FormField label="Value (JSON)">
            <Textarea
              value={form.valueJson ?? '{"status":"enabled"}'}
              onChange={({ detail }) => setForm((current) => ({ ...current, valueJson: detail.value }))}
              rows={6}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={dialog === 'namespace-details'}
        onDismiss={() => setDialog('')}
        header={namespaceDetails?.title || 'Namespace'}
        size="large"
        footer={<Box float="right"><Button onClick={() => setDialog('')}>Close</Button></Box>}
      >
        <pre className="result-body">{JSON.stringify(namespaceDetails?.body || {}, null, 2)}</pre>
      </Modal>

      <Modal
        visible={dialog === 'policy'}
        onDismiss={() => setDialog('')}
        header="Table bucket policy"
        size="large"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveConfiguration}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <PolicyEditor
          value={form.policy ?? policy}
          onChange={(value) => setForm((current) => ({ ...current, policy: value }))}
          label="Resource policy (JSON)"
          description="Leave it empty and save to delete the policy."
          rows={12}
          mode="resource"
        />
      </Modal>

      <Modal
        visible={dialog === 'encryption'}
        onDismiss={() => setDialog('')}
        header="Table bucket encryption"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="link" loading={busy} onClick={resetEncryption}>Reset to default</Button>
              <Button variant="primary" loading={busy} onClick={saveConfiguration}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="SSE algorithm">
            <Select
              selectedOption={{ label: form.sseAlgorithm || encryption?.sseAlgorithm || 'AES256', value: form.sseAlgorithm || encryption?.sseAlgorithm || 'AES256' }}
              onChange={({ detail }) => setForm((current) => ({ ...current, sseAlgorithm: detail.selectedOption.value }))}
              options={['AES256', 'aws:kms'].map((value) => ({ label: value, value }))}
            />
          </FormField>
          <FormField label="KMS key ARN">
            <Input
              value={form.kmsKeyArn ?? ''}
              onChange={({ detail }) => setForm((current) => ({ ...current, kmsKeyArn: detail.value }))}
              placeholder={encryption?.kmsKeyArn || ''}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={dialog === 'storage-class'}
        onDismiss={() => setDialog('')}
        header="Table bucket storage class"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveConfiguration}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Storage class">
          <Select
            selectedOption={{ label: form.storageClass || storageClass?.storageClass || 'STANDARD', value: form.storageClass || storageClass?.storageClass || 'STANDARD' }}
            onChange={({ detail }) => setForm((current) => ({ ...current, storageClass: detail.selectedOption.value }))}
            options={['STANDARD', 'INTELLIGENT_TIERING'].map((value) => ({ label: value, value }))}
          />
        </FormField>
      </Modal>

      <Modal
        visible={dialog === 'maintenance'}
        onDismiss={() => setDialog('')}
        header="Table bucket maintenance configuration"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveConfiguration}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Maintenance type">
            <Input
              value={form.kind ?? 'icebergUnreferencedFileRemoval'}
              onChange={({ detail }) => setForm((current) => ({ ...current, kind: detail.value }))}
            />
          </FormField>
          <FormField label="Value (JSON)">
            <Textarea
              value={form.valueJson ?? '{"status":"enabled"}'}
              onChange={({ detail }) => setForm((current) => ({ ...current, valueJson: detail.value }))}
              rows={6}
            />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={dialog === 'tags'}
        onDismiss={() => setDialog('')}
        header="Table bucket tags"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setDialog('')}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={saveConfiguration}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <FormField label="Tags" description="Comma-separated key=value pairs.">
          <Input
            value={form.tags ?? Object.entries(tags).map(([key, value]) => `${key}=${value}`).join(', ')}
            onChange={({ detail }) => setForm((current) => ({ ...current, tags: detail.value }))}
          />
        </FormField>
      </Modal>
    </Shell>
  )
}
