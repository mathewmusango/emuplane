// Amazon ECR, laid out as its console is: Repositories, Create repository, a repository's own tabs, and the registry.
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import ButtonDropdown from '@cloudscape-design/components/button-dropdown'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import Form from '@cloudscape-design/components/form'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import Link from '@cloudscape-design/components/link'
import Modal from '@cloudscape-design/components/modal'
import RadioGroup from '@cloudscape-design/components/radio-group'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Tabs from '@cloudscape-design/components/tabs'
import Textarea from '@cloudscape-design/components/textarea'
import { api } from '../api'
import { copyText } from '../clipboard'
import { consoleUrl } from '../consoleUrl'
import ConsoleTable from '../components/ConsoleTable'
import { Shell } from '../components/Shell'
import { useSession } from '../context'


// The registry is served by the gateway, so a client's address is the gateway's own host and
// the tenant travels in the path: `<host>/<account>/<region>/<repository>`. One host means one
// certificate, and the console's own two scopes are the address itself.
function gatewayHost(meta) {
  try {
    return new URL(meta?.gateway || '').host || 'registry.example.com'
  } catch {
    return 'registry.example.com'
  }
}

function registryFor(meta, account, region) {
  return `${gatewayHost(meta)}/${account}/${region}`
}

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
const run = (payload) => api.exec(payload, { keepErrors: true })

// ECR's own rule: 2–256 characters, starting with a letter, then lowercase letters, digits and . _ / -
const NAME_PATTERN = /^[a-z][a-z0-9._/-]*$/

const TAB_LABELS = {
  summary: 'Summary',
  images: 'Images',
  lifecycle: 'Lifecycle policy',
  permissions: 'Permissions',
  tags: 'Repository tags',
}

function payloadOf(answer) {
  try {
    return JSON.parse(answer.body || '{}')
  } catch {
    return {}
  }
}

function missing(answer) {
  const kind = payloadOf(answer).__type || ''
  return !answer.ok && /NotFoundException|does not exist/.test(kind || answer.error || '')
}

function stamp(seconds) {
  if (!seconds) return '\u2014'
  return `${new Date(Number(seconds) * 1000).toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

// The manifest media type, named the way a reader recognises it: the suffix alone is ambiguous
// (an OCI manifest and an OCI index both end in v1+json).
const MANIFEST_TYPES = {
  'application/vnd.oci.image.manifest.v1+json': 'OCI',
  'application/vnd.oci.image.index.v1+json': 'OCI index',
  'application/vnd.docker.distribution.manifest.v2+json': 'Docker v2',
  'application/vnd.docker.distribution.manifest.list.v2+json': 'Docker list v2',
  'application/vnd.docker.distribution.manifest.v1+json': 'Docker v1',
  'application/vnd.docker.distribution.manifest.v1+prettyjws': 'Docker v1 signed',
}

function manifestType(media) {
  if (!media) return '\u2014'
  return MANIFEST_TYPES[media] || media.split('.').pop()
}

function megabytes(bytes) {
  const value = Number(bytes)
  if (!value) return '\u2014'
  return `${(value / 1024 / 1024).toFixed(2)} MB`
}

/** ECR's `imageTagMutability` as the console prints it: a setting, not a wire value. */
function mutabilityLabel(value) {
  if (!value) return '\u2014'
  return value === 'immutable' ? 'Immutable' : 'Mutable'
}

function useFlash() {
  const [flash, setFlash] = useState([])
  const add = useCallback((type, content) => {
    const id = `flash-${Date.now()}-${Math.random().toString(16).slice(2)}`
    setFlash([{ id, type, content, dismissible: true, onDismiss: () => setFlash((all) => all.filter((item) => item.id !== id)) }])
  }, [])
  return [flash, add]
}

function registryBreadcrumbs(region, ...rest) {
  // The region rides in the address bar, so a link can be shared, as the S3 pages do.
  const home = `/ecr/home?region=${region}`
  return [
    { text: 'Amazon ECR', href: home },
    { text: 'Private registry', href: home },
    { text: 'Repositories', href: home },
    ...rest,
  ]
}

/** The push commands AWS shows for a repository: the login, then the latest and a tag of your own. */
function pushCommands(host, registry, region, name, tag = '<tag>') {
  return [
    `aws ecr get-login-password --region ${region} | docker login --username AWS --password-stdin ${host}`,
    [`docker build -t ${name} .`, `docker build -t ${name}:${tag} .`].join('\n'),
    [
      `docker tag ${name} ${registry}/${name}:latest`,
      `docker tag ${name}:${tag} ${registry}/${name}:${tag}`,
    ].join('\n'),
    [
      `docker push ${registry}/${name}:latest`,
      `docker push ${registry}/${name}:${tag}`,
    ].join('\n'),
  ]
}

function PushCommands({ registry, region, name, onClose }) {
  const { meta } = useSession()
  return (
    <Modal visible header="View push commands" onDismiss={onClose} size="large" footer={<Box float="right"><Button onClick={onClose}>Close</Button></Box>}>
      <SpaceBetween size="s">
        <Box>Push an image to <code>{name}</code> from a shell with the AWS CLI and a Docker client.</Box>
        <SpaceBetween size="xs">
          {pushCommands(gatewayHost(meta), registry, region, name).map((command) => (
            <pre key={command} className="result-body">{command}</pre>
          ))}
        </SpaceBetween>
      </SpaceBetween>
    </Modal>
  )
}

/** Summary: the repository as it is, and what is configured on it. */
function SummaryTab({ name, row, uri, onChanged }) {
  const { account, region, meta } = useSession()
  const [counts, setCounts] = useState({ lifecycle: null, permissions: null, tags: null })
  const [editing, setEditing] = useState(false)
  const [mutability, setMutability] = useState(row?.detail?.tags === 'immutable' ? 'IMMUTABLE' : 'MUTABLE')
  const [scanning, setScanning] = useState(row?.detail?.scan === 'on push')
  const [busy, setBusy] = useState(false)
  const [flash, addFlash] = useFlash()

  const load = useCallback(async () => {
    const [lifecycle, permissions, tags] = await Promise.all([
      run({ account, region, service: 'ecr', operation: 'get-lifecycle-policy', params: { repositoryName: name } }),
      run({ account, region, service: 'ecr', operation: 'get-repository-policy', params: { repositoryName: name } }),
      run({ account, region, service: 'ecr', operation: 'list-tags', params: { repositoryName: name } }),
    ])
    let lifecycleCount = 0
    if (!missing(lifecycle) && payloadOf(lifecycle).lifecyclePolicyText) {
      lifecycleCount = rulesOf(payloadOf(lifecycle).lifecyclePolicyText).length
    }
    setCounts({
      lifecycle: lifecycleCount,
      permissions: missing(permissions) ? false : Boolean(payloadOf(permissions).policyText),
      tags: missing(tags) ? 0 : (payloadOf(tags).tags || []).length,
    })
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    setMutability(row?.detail?.tags === 'immutable' ? 'IMMUTABLE' : 'MUTABLE')
    setScanning(row?.detail?.scan === 'on push')
  }, [row])

  const save = async () => {
    setBusy(true)
    try {
      const [tagged, scanned] = await Promise.all([
        run({ account, region, service: 'ecr', operation: 'put-image-tag-mutability', params: { repositoryName: name, imageTagMutability: mutability } }),
        run({ account, region, service: 'ecr', operation: 'put-image-scanning-configuration', params: { repositoryName: name, scanOnPush: scanning } }),
      ])
      if (tagged.ok && scanned.ok) {
        addFlash('success', 'Repository settings saved.')
        setEditing(false)
        onChanged?.()
      } else {
        addFlash('error', `Not saved: ${(tagged.error || scanned.error) || 'the emulator refused the change'}.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const arn = `arn:aws:ecr:${region}:${account}:repository/${name}`

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      <Container
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button onClick={() => setEditing(true)}>Edit</Button>
              </SpaceBetween>
            }
          >
            Repository details
          </Header>
        }
      >
        <ColumnLayout columns={3} variant="text-grid">
          <Box><Box variant="awsui-key-label">Repository name</Box>{name}</Box>
          <Box><Box variant="awsui-key-label">Created at</Box>{stamp(row?.detail?.created)}</Box>
          <Box>
            <Box variant="awsui-key-label">Repository ARN</Box>
            <CopyToClipboard
              variant="inline"
              textToCopy={arn}
              copyButtonAriaLabel="Copy ARN"
              copySuccessText="Repository ARN copied"
              copyErrorText="Could not copy the ARN"
              wrapText={false}
            />
          </Box>
          <Box><Box variant="awsui-key-label">Repository URI</Box><span className="mono">{uri}</span></Box>
          <Box><Box variant="awsui-key-label">Tag mutability</Box>{mutabilityLabel(row?.detail?.tags)}</Box>
          <Box><Box variant="awsui-key-label">Tag mutability exclusions</Box>{'\u2014'}</Box>
          <Box><Box variant="awsui-key-label">Encryption type</Box>{row?.detail?.encryption || 'AES256'}</Box>
          <Box><Box variant="awsui-key-label">Scan frequency</Box>{row?.detail?.scan === 'on push' ? 'On push' : 'Manual'}</Box>
        </ColumnLayout>
        <Box color="text-body-secondary" fontSize="body-s" padding={{ top: 'm' }}>
          Scan on push is stored on the repository. This emulator runs no scanner and
          answers no findings, so there are no results to show and no manual scan to run.
        </Box>
      </Container>

      <Container header={<Header variant="h2">Configuration</Header>}>
        <ColumnLayout columns={3} variant="text-grid">
          <Box>
            <Box variant="awsui-key-label">Lifecycle policy</Box>
            {counts.lifecycle === null
              ? '\u2014'
              : counts.lifecycle
                ? `${counts.lifecycle} rule${counts.lifecycle === 1 ? '' : 's'}`
                : 'No lifecycle policy'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">Permissions</Box>
            {counts.permissions === null
              ? '\u2014'
              : counts.permissions
                ? 'Repository permission policy set'
                : 'No repository permission policy'}
          </Box>
          <Box>
            <Box variant="awsui-key-label">AWS tags</Box>
            {counts.tags === null
              ? '\u2014'
              : counts.tags
                ? `${counts.tags} tag${counts.tags === 1 ? '' : 's'}`
                : 'No repository tags'}
          </Box>
        </ColumnLayout>
      </Container>

      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        header="Edit repository settings"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={save}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          <FormField label="Image tag mutability" description="Immutable tags cannot be overwritten by a later push.">
            <RadioGroup
              value={mutability}
              onChange={({ detail }) => setMutability(detail.value)}
              items={[
                { value: 'MUTABLE', label: 'Mutable', description: 'Image tags can be overwritten.' },
                { value: 'IMMUTABLE', label: 'Immutable', description: 'Image tags cannot be overwritten.' },
              ]}
            />
          </FormField>
          <Checkbox checked={scanning} onChange={({ detail }) => setScanning(detail.checked)}>
            Scan images on push
          </Checkbox>
          <Box color="text-body-secondary">Encryption is fixed when the repository is created.</Box>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

/** The emulator reports the manifest's own length; the control sums the manifests and fills the zeros a client sent. */
async function sized(account, region, name, details) {
  if (!details.length) return details
  let sizes = {}
  try {
    sizes = (await api.imageSizes({
      account,
      region,
      repository: name,
      digests: details.map((item) => item.imageDigest),
    })).sizes || {}
  } catch {
    // A size the control cannot work out is an em dash, not a failed page.
  }
  return details.map((item) => ({
    ...item,
    imageSizeInBytes: sizes[item.imageDigest] ?? null,
  }))
}

/** Images: what the registry holds, with the columns AWS's Images tab shows. */
function ImagesTab({ name, uri, registry }) {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [selected, setSelected] = useState([])
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [pushing, setPushing] = useState(false)
  const [manifest, setManifest] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'describe-images', params: { repositoryName: name } })
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        setRows([])
      } else {
        setRows(await sized(account, region, name, payloadOf(answer).imageDetails || []))
        setError('')
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const showManifest = async () => {
    if (!selected.length) return
    setBusy(true)
    try {
      const image = selected[0]
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation: 'batch-get-image',
        params: { repositoryName: name, imageIds: image.imageDigest },
      })
      if (answer.ok) {
        const body = payloadOf(answer)
        const found = (body.images || [])[0]
        setManifest({
          image,
          manifest: found?.imageManifest || JSON.stringify(body, null, 2),
        })
      } else {
        addFlash('error', `Could not read the image: ${answer.error || `HTTP ${answer.status}`}.`)
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const ids = selected
        .flatMap((image) => ((image.imageTags || []).length ? image.imageTags : [image.imageDigest]))
        .join(', ')
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation: 'batch-delete-image',
        params: { repositoryName: name, imageIds: ids },
      })
      if (answer.ok) {
        addFlash('success', `Deleted ${selected.length} image${selected.length === 1 ? '' : 's'}.`)
        setSelected([])
        setConfirming(false)
        await load()
      } else {
        addFlash('error', `Could not delete: ${answer.error || `HTTP ${answer.status}`}.`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read the images">{error}</Alert>}
      <ConsoleTable
        tableId="ecr-images"
        items={rows}
        paginated
        filterPlaceholder="Filter active images"
        itemNoun="images"
        preferencesTitle="Image preferences"
        loading={loading}
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'tags', header: 'Image tags', alwaysVisible: true, sortingValue: (item) => (item.imageTags || []).join(', '), cell: (item) => (item.imageTags || []).join(', ') || <em>untagged</em> },
          { id: 'type', header: 'Type', width: 140, sortingValue: (item) => manifestType(item.imageManifestMediaType), cell: (item) => manifestType(item.imageManifestMediaType) },
          { id: 'created', header: 'Created at', width: 200, sortingValue: (item) => Number(item.imagePushedAt || 0), cell: (item) => stamp(item.imagePushedAt) },
          { id: 'size', header: 'Image size (MB)', width: 175, sortingValue: (item) => Number(item.imageSizeInBytes || 0), cell: (item) => megabytes(item.imageSizeInBytes) },
          { id: 'digest', header: 'Image digest', sortingValue: (item) => item.imageDigest, cell: (item) => <span className="mono">{item.imageDigest}</span> },
        ]}
        header={
          <Header
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button disabled={!selected.length} loading={busy} onClick={showManifest}>Details</Button>
                <Button disabled={!selected.length} onClick={() => setConfirming(true)}>Delete</Button>
                <Button disabled={!selected.length} onClick={() => navigator.clipboard?.writeText(uri)}>Copy URI</Button>
                <Button variant="primary" onClick={() => setPushing(true)}>View push commands</Button>
              </SpaceBetween>
            }
          >
            Images
          </Header>
        }
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box variant="strong">No active images</Box>
              <Box color="text-body-secondary">Push an image with View push commands and it appears here.</Box>
            </SpaceBetween>
          </Box>
        }
      />
      <Modal
        visible={confirming}
        onDismiss={() => setConfirming(false)}
        header={`Delete ${selected.length} image${selected.length === 1 ? '' : 's'}?`}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirming(false)}>Cancel</Button>
              <Button variant="primary" loading={busy} onClick={remove}>Delete</Button>
            </SpaceBetween>
          </Box>
        }
      >
        Deleting an image removes its manifest and tags from this repository. This cannot be undone.
      </Modal>
      {pushing && (
        <PushCommands registry={registry} region={region} name={name} onClose={() => setPushing(false)} />
      )}
      {manifest && (
        <Modal
          visible
          onDismiss={() => setManifest(null)}
          header="Image details"
          size="large"
          footer={<Box float="right"><Button onClick={() => setManifest(null)}>Close</Button></Box>}
        >
          <SpaceBetween size="m">
            <ColumnLayout columns={2} variant="text-grid">
              <Box><Box variant="awsui-key-label">Digest</Box><span className="mono">{manifest.image.imageDigest}</span></Box>
              <Box><Box variant="awsui-key-label">Tags</Box>{(manifest.image.imageTags || []).join(', ') || 'Untagged'}</Box>
              <Box><Box variant="awsui-key-label">Type</Box>{manifestType(manifest.image.imageManifestMediaType)}</Box>
              <Box><Box variant="awsui-key-label">Size</Box>{megabytes(manifest.image.imageSizeInBytes)}</Box>
            </ColumnLayout>
            <pre className="result-body">{manifest.manifest}</pre>
          </SpaceBetween>
        </Modal>
      )}
    </SpaceBetween>
  )
}

/* ---- lifecycle rules ------------------------------------------------- */

const TAG_STATUS_LABELS = {
  tagged: 'Tagged (wildcard matching)',
  'tagged-prefix': 'Tagged (prefix matching)',
  untagged: 'Untagged',
  any: 'Any',
}

const CRITERIA_LABELS = {
  sinceImagePushed: 'Days since image created',
  sinceImagePulled: 'Days since last recorded pull time',
  sinceImageTransitioned: 'Days since image archived',
  imageCountMoreThan: 'Image count',
}

/** The AWS rule shape, read from the policy text the emulator stores. */
function rulesOf(text) {
  try {
    const rules = JSON.parse(text || '{}').rules
    return Array.isArray(rules) ? rules : []
  } catch {
    return []
  }
}

function ruleRow(rule) {
  const selection = rule.selection || {}
  return {
    priority: rule.rulePriority,
    tagStatus: selection.tagStatus === 'tagged' && selection.tagPatternList ? 'tagged' : selection.tagStatus === 'tagged' ? 'tagged-prefix' : (selection.tagStatus || 'any'),
    filters: selection.tagPatternList || selection.tagPrefixList || [],
    criteria: selection.countType || 'sinceImagePushed',
    count: selection.countNumber ?? 1,
    unit: selection.countUnit || 'days',
    action: rule.action?.type || 'expire',
    description: rule.description || '',
  }
}

function ruleJson(form) {
  const selection = { tagStatus: form.tagStatus === 'tagged-prefix' ? 'tagged' : form.tagStatus }
  if (form.tagStatus === 'tagged' || form.tagStatus === 'tagged-prefix') {
    if (form.tagStatus === 'tagged-prefix') selection.tagPrefixList = form.filters
    else selection.tagPatternList = form.filters
  }
  selection.countType = form.criteria
  selection.countNumber = Number(form.count) || 1
  if (form.criteria.startsWith('since')) selection.countUnit = 'days'
  const rule = { rulePriority: Number(form.priority) || 1, selection, action: { type: form.action } }
  if (form.description) rule.description = form.description
  return rule
}

function LifecycleRuleForm({ existing, onCancel, onSave, busy }) {
  const [priority, setPriority] = useState(String((existing.at(-1)?.rulePriority || 0) + 1))
  const [description, setDescription] = useState('')
  const [tagStatus, setTagStatus] = useState('tagged')
  const [filters, setFilters] = useState([])
  const [draftFilter, setDraftFilter] = useState('')
  const [criteria, setCriteria] = useState('sinceImagePushed')
  const [count, setCount] = useState('1')
  const [action, setAction] = useState('expire')

  const priorityTaken = existing.some((rule) => String(rule.rulePriority) === priority.trim())
  const valid = Number(priority) > 0 && !priorityTaken && Number(count) > 0

  const addFilter = () => {
    const value = draftFilter.trim()
    if (!value || filters.includes(value)) return
    setFilters([...filters, value])
    setDraftFilter('')
  }

  return (
    <Container header={<Header variant="h2">Create lifecycle rule</Header>}>
      <Form
        actions={
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onCancel}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={!valid}
              onClick={() =>
                onSave(ruleJson({ priority, description, tagStatus, filters, criteria, count, action }))
              }
            >
              Save
            </Button>
          </SpaceBetween>
        }
      >
        <SpaceBetween size="l">
          <Alert type="warning" header="Destructive action warning">
            A lifecycle rule expires images that match it. The emulator stores the policy
            and does not evaluate it, so nothing is deleted here.
          </Alert>
          <FormField
            label="Rule priority"
            description="Rule priority sets the order in which rules are applied."
            constraintText="A positive integer that is unique in the lifecycle policy."
            errorText={priorityTaken ? 'Another rule already has that priority.' : undefined}
          >
            <Input type="number" value={priority} onChange={({ detail }) => setPriority(detail.value)} ariaLabel="Rule priority" />
          </FormField>
          <FormField label="Rule description - optional" description="Specify a rule description.">
            <Textarea value={description} onChange={({ detail }) => setDescription(detail.value)} placeholder="Expire images with criteria…" />
          </FormField>
          <FormField label="Image tag status" description="Specify the image tag status for which images will be evaluated.">
            <RadioGroup
              value={tagStatus}
              onChange={({ detail }) => setTagStatus(detail.value)}
              items={Object.entries(TAG_STATUS_LABELS).map(([value, label]) => ({ value, label }))}
            />
          </FormField>
          <FormField
            label="Image tag filters"
            description="Wildcards (*) match zero or more characters."
            constraintText="Each filter is limited to 128 characters."
          >
            <SpaceBetween size="s">
              <SpaceBetween direction="horizontal" size="xs">
                <Input value={draftFilter} onChange={({ detail }) => setDraftFilter(detail.value)} placeholder="v*" ariaLabel="Image tag filter" />
                <Button onClick={addFilter}>Add filter</Button>
              </SpaceBetween>
              {filters.length > 0 && (
                <SpaceBetween size="xs">
                  {filters.map((filter) => (
                    <SpaceBetween key={filter} direction="horizontal" size="xs">
                      <Box><code>{filter}</code></Box>
                      <Button variant="inline-link" onClick={() => setFilters(filters.filter((item) => item !== filter))}>Remove</Button>
                    </SpaceBetween>
                  ))}
                </SpaceBetween>
              )}
            </SpaceBetween>
          </FormField>
          <FormField label="Match criteria" description="Specify the type of matching.">
            <RadioGroup
              value={criteria}
              onChange={({ detail }) => setCriteria(detail.value)}
              items={Object.entries(CRITERIA_LABELS).map(([value, label]) => ({ value, label }))}
            />
          </FormField>
          <FormField
            label={criteria === 'imageCountMoreThan' ? 'Count' : 'Days before action'}
            description={criteria === 'imageCountMoreThan' ? 'How many images to keep.' : 'Specify the number of days before the action is taken.'}
          >
            <Input type="number" value={count} onChange={({ detail }) => setCount(detail.value)} ariaLabel="Count" />
          </FormField>
          <FormField label="Rule action" description="Specify the action taken when the rule criteria is met.">
            <RadioGroup
              value={action}
              onChange={({ detail }) => setAction(detail.value)}
              items={[
                { value: 'expire', label: 'Expire', description: 'Deletes the image.' },
                { value: 'transition', label: 'Archive', description: 'Moves the image into an archive storage class.' },
              ]}
            />
          </FormField>
        </SpaceBetween>
      </Form>
    </Container>
  )
}

/** Lifecycle policy: the rules table, and the form that creates one. */
function LifecycleTab({ name }) {
  const { account, region } = useSession()
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [creating, setCreating] = useState(false)
  const [selected, setSelected] = useState([])
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'get-lifecycle-policy', params: { repositoryName: name } })
      if (missing(answer)) {
        setRules([])
        setError('')
      } else if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
      } else {
        setRules(rulesOf(payloadOf(answer).lifecyclePolicyText))
        setError('')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const write = async (next) => {
    setBusy(true)
    try {
      const answer = next.length
        ? await run({ account, region, service: 'ecr', operation: 'put-lifecycle-policy', params: { repositoryName: name, lifecyclePolicyText: JSON.stringify({ rules: next }) } })
        : await run({ account, region, service: 'ecr', operation: 'delete-lifecycle-policy', params: { repositoryName: name } })
      if (answer.ok) {
        addFlash('success', next.length ? 'Lifecycle policy saved.' : 'Lifecycle policy deleted.')
        setCreating(false)
        setSelected([])
        await load()
      } else {
        addFlash('error', `Not saved: ${answer.error || `HTTP ${answer.status}`}.`)
      }
    } finally {
      setBusy(false)
    }
  }

  if (creating) {
    return (
      <LifecycleRuleForm
        existing={rules}
        busy={busy}
        onCancel={() => setCreating(false)}
        onSave={(rule) => write([...rules, rule].sort((a, b) => a.rulePriority - b.rulePriority))}
      />
    )
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read the lifecycle policy">{error}</Alert>}
      <ConsoleTable
        tableId="ecr-lifecycle-rules"
        items={rules.map((rule, index) => ({ ...ruleRow(rule), id: String(index) }))}
        loading={loading}
        itemNoun="rules"
        preferencesTitle="Rule preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'priority', header: 'Priority', width: 110, alwaysVisible: true, sortingField: 'priority', cell: (item) => item.priority },
          { id: 'status', header: 'Tag status', sortingValue: (item) => TAG_STATUS_LABELS[item.tagStatus] || item.tagStatus, cell: (item) => TAG_STATUS_LABELS[item.tagStatus] || item.tagStatus },
          { id: 'filters', header: 'Tag filters', sortingValue: (item) => item.filters.join(', '), cell: (item) => item.filters.join(', ') || '\u2014' },
          { id: 'criteria', header: 'Match criteria', sortingValue: (item) => `${CRITERIA_LABELS[item.criteria] || item.criteria}: ${item.count}`, cell: (item) => `${CRITERIA_LABELS[item.criteria] || item.criteria}: ${item.count}` },
          { id: 'action', header: 'Action', width: 120, sortingValue: (item) => (item.action === 'transition' ? 'Archive' : 'Expire'), cell: (item) => (item.action === 'transition' ? 'Archive' : 'Expire') },
        ]}
        header={
          <Header
            variant="h2"
            description="With lifecycle policies, unused images are cleaned up by rules you define. The emulator stores the policy and does not evaluate it."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button
                  disabled={!selected.length}
                  onClick={() =>
                    write(rules.filter((_rule, index) => !selected.some((item) => item.id === String(index))))
                  }
                >
                  Delete
                </Button>
                <Button variant="primary" onClick={() => setCreating(true)}>Create rule</Button>
              </SpaceBetween>
            }
          >
            Lifecycle policy rules
          </Header>
        }
        empty={
          <Box textAlign="center">
            <SpaceBetween size="s">
              <Box variant="strong">No rules</Box>
              <Box color="text-body-secondary">No lifecycle policy was found for this registry.</Box>
            </SpaceBetween>
          </Box>
        }
      />
    </SpaceBetween>
  )
}

/** Permissions: the statements the repository policy holds, with the JSON behind them. */
function PermissionsTab({ name }) {
  const { account, region } = useSession()
  const [policy, setPolicy] = useState('')
  const [loading, setLoading] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [confirming, setConfirming] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'get-repository-policy', params: { repositoryName: name } })
      if (missing(answer)) {
        setPolicy('')
        setError('')
      } else if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
      } else {
        setPolicy(payloadOf(answer).policyText || '')
        setError('')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const statements = useMemo(() => {
    try {
      const document = JSON.parse(policy || '{}')
      const list = Array.isArray(document.Statement) ? document.Statement : [document.Statement].filter(Boolean)
      return list.map((statement, index) => ({
        id: statement.Sid || `statement-${index + 1}`,
        effect: statement.Effect || '\u2014',
        principal: typeof statement.Principal === 'string' ? statement.Principal : JSON.stringify(statement.Principal || {}),
        action: Array.isArray(statement.Action) ? statement.Action.join(', ') : statement.Action || '\u2014',
        condition: statement.Condition ? JSON.stringify(statement.Condition) : '\u2014',
      }))
    } catch {
      return []
    }
  }, [policy])

  const save = async () => {
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'set-repository-policy', params: { repositoryName: name, policyText: draft } })
      if (answer.ok) {
        addFlash('success', 'Policy saved.')
        setEditing(false)
        await load()
      } else {
        addFlash('error', `Not saved: ${answer.error || `HTTP ${answer.status}`}.`)
      }
    } catch (err) {
      addFlash('error', err.message)
    }
  }

  const discard = async () => {
    const answer = await run({ account, region, service: 'ecr', operation: 'delete-repository-policy', params: { repositoryName: name } })
    if (answer.ok) {
      addFlash('success', 'Policy deleted.')
      setConfirming(false)
      await load()
    } else {
      addFlash('error', `Not deleted: ${answer.error || `HTTP ${answer.status}`}.`)
    }
  }

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read the permissions policy">{error}</Alert>}
      <ConsoleTable
        tableId="ecr-permissions"
        items={statements}
        loading={loading}
        preferencesTitle="Statement preferences"
        columnDefinitions={[
          { id: 'id', header: 'Statement id', alwaysVisible: true, sortingValue: (item) => item.id, cell: (item) => <span className="mono">{item.id}</span> },
          { id: 'effect', header: 'Effect', width: 120, cell: (item) => item.effect },
          { id: 'principal', header: 'Principal', sortingValue: (item) => item.principal, cell: (item) => <span className="mono">{item.principal}</span> },
          { id: 'action', header: 'Action', cell: (item) => item.action },
          { id: 'condition', header: 'Condition', cell: (item) => item.condition },
        ]}
        header={
          <Header
            variant="h2"
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button disabled={!policy} onClick={() => setConfirming(true)}>Delete</Button>
                <Button
                  onClick={() => {
                    setDraft(policy || '{\n  "Version": "2012-10-17",\n  "Statement": []\n}')
                    setEditing(true)
                  }}
                >
                  Edit JSON
                </Button>
              </SpaceBetween>
            }
          >
            Permissions statements
          </Header>
        }
        empty={<Box textAlign="center">No statements. No repository permission policy is set.</Box>}
      />

      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        size="large"
        header="Edit permissions policy"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>Cancel</Button>
              <Button variant="primary" onClick={save}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="s">
          <Alert type="warning">
            A policy that is not JSON is refused by the emulator; nothing here validates it for you.
          </Alert>
          <FormField label="Policy (JSON)">
            <Textarea value={draft} onChange={({ detail }) => setDraft(detail.value)} rows={12} />
          </FormField>
        </SpaceBetween>
      </Modal>

      <Modal
        visible={confirming}
        onDismiss={() => setConfirming(false)}
        header="Delete the permissions policy?"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setConfirming(false)}>Cancel</Button>
              <Button variant="primary" onClick={discard}>Delete</Button>
            </SpaceBetween>
          </Box>
        }
      >
        The repository keeps its images; only the policy is removed. This cannot be undone.
      </Modal>
    </SpaceBetween>
  )
}

/** Repository tags: one key and one value at a time, as AWS's tag editor does. */
function TagsTab({ name }) {
  const { account, region } = useSession()
  const [tags, setTags] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [editing, setEditing] = useState(false)
  const [rows, setRows] = useState([])
  const [formError, setFormError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'list-tags', params: { repositoryName: name } })
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        setTags([])
      } else {
        setTags(payloadOf(answer).tags || [])
        setError('')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const openEditor = () => {
    setRows(tags.length ? tags.map((tag) => ({ key: tag.Key, value: tag.Value })) : [{ key: '', value: '' }])
    setFormError('')
    setEditing(true)
  }

  const save = async () => {
    const filled = rows.filter((row) => row.key.trim())
    const keys = filled.map((row) => row.key.trim())
    if (new Set(keys).size !== keys.length) {
      setFormError('Two tags cannot share a key.')
      return
    }
    const removed = tags.map((tag) => tag.Key).filter((key) => !keys.includes(key))
    if (filled.length) {
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation: 'tag-resource',
        params: { repositoryName: name, tags: filled.map((row) => `${row.key.trim()}=${row.value}`).join(', ') },
      })
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
    }
    if (removed.length) {
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation: 'untag-resource',
        params: { repositoryName: name, tagKeys: removed.join(', ') },
      })
      if (!answer.ok) {
        setFormError(answer.error || `HTTP ${answer.status}`)
        return
      }
    }
    addFlash('success', 'Tags saved.')
    setEditing(false)
    await load()
  }

  const remove = async (selected) => {
    const answer = await run({
      account,
      region,
      service: 'ecr',
      operation: 'untag-resource',
      params: { repositoryName: name, tagKeys: selected.map((tag) => tag.Key).join(', ') },
    })
    if (answer.ok) {
      addFlash('success', 'Tags removed.')
      await load()
    } else {
      addFlash('error', `Not removed: ${answer.error || `HTTP ${answer.status}`}.`)
    }
  }

  const [selected, setSelected] = useState([])

  return (
    <SpaceBetween size="l">
      {flash.length > 0 && <Flashbar items={flash} />}
      {error && <Alert type="error" header="Could not read the tags">{error}</Alert>}
      <ConsoleTable
        tableId="ecr-tags"
        items={tags}
        loading={loading}
        itemNoun="tags"
        preferencesTitle="Tag preferences"
        selectionType="single"
        selectedItems={selected}
        onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
        columnDefinitions={[
          { id: 'key', header: 'Key', alwaysVisible: true, sortingValue: (item) => item.Key, cell: (item) => <span className="mono">{item.Key}</span> },
          { id: 'value', header: 'Value', cell: (item) => item.Value },
        ]}
        header={
          <Header
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                <Button disabled={!selected.length} onClick={() => remove(selected)}>Remove</Button>
                <Button onClick={openEditor}>Edit</Button>
              </SpaceBetween>
            }
          >
            Repository tags
          </Header>
        }
        empty={<Box textAlign="center">No tags. Edit adds a key and a value.</Box>}
      />

      <Modal
        visible={editing}
        onDismiss={() => setEditing(false)}
        header="Edit repository tags"
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(false)}>Cancel</Button>
              <Button variant="primary" onClick={save}>Save</Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {formError && <Alert type="error">{formError}</Alert>}
          {rows.map((row, index) => (
            <SpaceBetween key={index} direction="horizontal" size="xs">
              <Input
                value={row.key}
                onChange={({ detail }) => setRows(rows.map((item, at) => (at === index ? { ...item, key: detail.value } : item)))}
                placeholder="Key"
                ariaLabel="Tag key"
              />
              <Input
                value={row.value}
                onChange={({ detail }) => setRows(rows.map((item, at) => (at === index ? { ...item, value: detail.value } : item)))}
                placeholder="Value"
                ariaLabel="Tag value"
              />
              <Button
                variant="icon"
                iconName="remove"
                ariaLabel="Remove tag"
                onClick={() => setRows(rows.length === 1 ? [{ key: '', value: '' }] : rows.filter((_item, at) => at !== index))}
              />
            </SpaceBetween>
          ))}
          <Button onClick={() => setRows([...rows, { key: '', value: '' }])}>Add tag</Button>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

export function ECRRepositories() {
  const navigate = useNavigate()
  const location = useLocation()
  const { account, region, meta } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [flash, addFlash] = useFlash()
  const [selected, setSelected] = useState([])
  const [deleting, setDeleting] = useState(null)
  const [deleteImages, setDeleteImages] = useState(false)
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)
  const [pushing, setPushing] = useState(null)

  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await api.browse(account, region, 'ecr')
      setRows(answer.resources || [])
      setError('')
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  // The create page hands back the name it made, so the list says so — once.
  useEffect(() => {
    const created = location.state?.created
    if (!created) return
    addFlash('success', `Repository ${created} created.`)
    navigate(`/ecr/home?region=${region}`, { replace: true, state: null })
  }, [location.state, navigate, addFlash])

  const remove = async () => {
    if (!deleting) return
    setBusy(true)
    try {
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation: 'delete-repository',
        params: { repositoryName: deleting.name, force: deleteImages },
      })
      if (answer.ok) {
        addFlash('success', `Repository ${deleting.name} deleted.`)
        setDeleting(null)
        setConfirmName('')
        setSelected([])
        await load()
      } else {
        addFlash('error', `Could not delete ${deleting.name}: ${answer.error || `HTTP ${answer.status}`}.`)
      }
    } catch (err) {
      addFlash('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell breadcrumbs={registryBreadcrumbs(region)}>
      <ContentLayout>
        <SpaceBetween size="l">
          {flash.length > 0 && <Flashbar items={flash} />}
          {error && <Alert type="error" header="Could not read the repositories">{error}</Alert>}
          <ConsoleTable
            tableId="ecr-repositories"
            items={rows}
            paginated
            filterPlaceholder="Find repositories"
            itemNoun="repositories"
            preferencesTitle="Repository preferences"
            loading={loading}
            selectionType="single"
            selectedItems={selected}
            onSelectionChange={({ detail }) => setSelected(detail.selectedItems)}
            columnDefinitions={[
              { id: 'name', header: 'Repository name', alwaysVisible: true, sortingField: 'name', width: 190, cell: (item) => {
                const href = `/ecr/repositories/${encodeURIComponent(item.name)}?region=${region}`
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
              } },
              // The cell's own wrapper is `nowrap` and `white-space` inherits, so the span re-enables
              // wrapping; the address has no spaces, so a zero-width space after each `/` gives it
              // somewhere sensible to break, at a size where a segment fits.
              { id: 'uri', header: 'URI', width: 235, sortingValue: (item) => item.name, cell: (item) => (
                <span className="mono" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere', fontSize: '12px' }}>
                  {`${registryFor(meta, account, region)}/${item.name}`.split('/').join('/\u200b')}
                </span>
              ) },
              { id: 'created', header: 'Created at', width: 220, sortingValue: (item) => Number(item.detail?.created || 0), cell: (item) => stamp(item.detail?.created) },
              { id: 'immutability', header: 'Tag immutability', width: 185, sortingValue: (item) => item.detail?.tags, cell: (item) => mutabilityLabel(item.detail?.tags) },
              { id: 'encryption', header: 'Encryption type', width: 185, sortingValue: (item) => item.detail?.encryption || 'AES256', cell: (item) => item.detail?.encryption || 'AES256' },
            ]}
            header={
              <Header
                actions={
                  <SpaceBetween direction="horizontal" size="xs">
                    <Button iconName="refresh" ariaLabel="Refresh" onClick={load} />
                    <Button disabled={selected.length !== 1} onClick={() => setPushing(selected[0])}>View push commands</Button>
                    <ButtonDropdown
                      disabled={selected.length !== 1}
                      items={[
                        { id: 'copy', text: 'Copy ARN' },
                        { id: 'delete', text: 'Delete' },
                      ]}
                      onItemClick={async ({ detail }) => {
                        if (detail.id === 'copy') {
                          const uri = `arn:aws:ecr:${region}:${account}:repository/${selected[0].name}`
                          try {
                            await copyText(uri)
                            addFlash('success', 'Repository ARN copied.')
                          } catch (err) {
                            addFlash('error', `Could not copy the ARN: ${err.message}`)
                          }
                          return
                        }
                        if (detail.id !== 'delete') return
                        setDeleteImages(false)
                        setConfirmName('')
                        setDeleting(selected[0])
                      }}
                    >
                      Actions
                    </ButtonDropdown>
                    <Button variant="primary" onClick={() => navigate(`/ecr/create?region=${region}`)}>Create repository</Button>
                  </SpaceBetween>
                }
              >
                Private repositories
              </Header>
            }
            empty={
              <Box textAlign="center">
                <SpaceBetween size="s">
                  <Box variant="strong">No repositories</Box>
                  <Box color="text-body-secondary">No repositories were found.</Box>
                </SpaceBetween>
              </Box>
            }
          />
        </SpaceBetween>

        <Modal
          visible={Boolean(deleting)}
          onDismiss={() => setDeleting(null)}
          header={`Delete ${deleting?.name || 'repository'}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(null)}>Cancel</Button>
                <Button variant="primary" loading={busy} disabled={confirmName !== deleting?.name} onClick={remove}>Delete</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>Deleting a repository cannot be undone. Type <code>{deleting?.name}</code> to confirm.</Box>
            <Checkbox checked={deleteImages} onChange={({ detail }) => setDeleteImages(detail.checked)}>
              Delete the images in this repository too
            </Checkbox>
            <FormField label="Repository name">
              <Input value={confirmName} onChange={({ detail }) => setConfirmName(detail.value)} placeholder={deleting?.name || ''} />
            </FormField>
          </SpaceBetween>
        </Modal>

        {pushing && (
          <PushCommands
            registry={registryFor(meta, account, region)}
            region={region}
            name={pushing.name}
            onClose={() => setPushing(null)}
          />
        )}
      </ContentLayout>
    </Shell>
  )
}

export function ECRCreate() {
  const navigate = useNavigate()
  const { account, region, meta } = useSession()
  const [name, setName] = useState('')
  const [mutability, setMutability] = useState('MUTABLE')
  const [scanOnPush, setScanOnPush] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const valid = name.length >= 2 && name.length <= 256 && NAME_PATTERN.test(name)

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation: 'create-repository',
        params: { repositoryName: name, imageTagMutability: mutability, scanOnPush },
      })
      if (answer.ok) {
        navigate(`/ecr/home?region=${region}`, { state: { created: name } })
      } else {
        setError(answer.error || `The emulator answered HTTP ${answer.status || 0}.`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Shell breadcrumbs={registryBreadcrumbs(region, { text: 'Create private repository' })}>
      <ContentLayout header={<Header variant="h1">Create private repository</Header>}>
        <form
          onSubmit={(event) => {
            event.preventDefault()
            if (valid && !busy) submit()
          }}
        >
          <Form
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => navigate(`/ecr/home?region=${region}`)}>Cancel</Button>
                <Button variant="primary" loading={busy} disabled={!valid} onClick={submit}>Create repository</Button>
              </SpaceBetween>
            }
          >
            <SpaceBetween size="l">
              {error && <Alert type="error" header="The repository was not created">{error}</Alert>}
              <Container header={<Header variant="h2">General settings</Header>}>
                <SpaceBetween size="m">
                  <FormField
                    label="Repository name"
                    description="A namespace can be included with the name, for example namespace/repo-name."
                    constraintText="2 to 256 characters. It must start with a letter and can contain lowercase letters, numbers and . _ / -"
                    errorText={name && !valid ? "The name does not match ECR's rule." : undefined}
                  >
                    <Input value={name} onChange={({ detail }) => setName(detail.value)} placeholder="namespace/repo-name" ariaLabel="Repository name" />
                  </FormField>
                  <Box color="text-body-secondary">
                    Images are pushed to <code>{registryFor(meta, account, region)}/{name || 'namespace/repo-name'}</code>
                  </Box>
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Image tag settings</Header>}>
                <SpaceBetween size="m">
                  <FormField label="Image tag mutability" description="Choose the tag mutability setting.">
                    <RadioGroup
                      value={mutability}
                      onChange={({ detail }) => setMutability(detail.value)}
                      items={[
                        { value: 'MUTABLE', label: 'Mutable', description: 'Image tags can be overwritten.' },
                        { value: 'IMMUTABLE', label: 'Immutable', description: 'Image tags cannot be overwritten.' },
                      ]}
                    />
                  </FormField>
                  <Checkbox checked={scanOnPush} onChange={({ detail }) => setScanOnPush(detail.checked)}>
                    Scan images on push
                  </Checkbox>
                </SpaceBetween>
              </Container>

              <Container header={<Header variant="h2">Encryption settings</Header>}>
                <SpaceBetween size="s">
                  <Alert type="warning">The encryption settings for a repository can't be changed once the repository is created.</Alert>
                  <Box>Every repository this emulator creates uses <code>AES-256</code>; a KMS key is not implemented.</Box>
                </SpaceBetween>
              </Container>
            </SpaceBetween>
          </Form>
        </form>
      </ContentLayout>
    </Shell>
  )
}

export function ECRRepository() {
  const { name } = useParams()
  const navigate = useNavigate()
  const { account, region, meta } = useSession()
  const [tab, setTab] = useState('summary')
  const [row, setRow] = useState(null)
  const [flash, addFlash] = useFlash()
  const [pushing, setPushing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [deleteImages, setDeleteImages] = useState(true)
  const [confirmName, setConfirmName] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!account) return
    try {
      const answer = await api.browse(account, region, 'ecr')
      setRow((answer.resources || []).find((item) => item.name === name) || null)
    } catch {
      setRow(null)
    }
  }, [account, region, name])

  useEffect(() => {
    load()
  }, [load])

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'delete-repository', params: { repositoryName: name, force: deleteImages } })
      if (answer.ok) {
        navigate(`/ecr/home?region=${region}`)
      } else {
        addFlash('error', `Could not delete ${name}: ${answer.error || `HTTP ${answer.status}`}.`)
        setDeleting(false)
      }
    } catch (err) {
      addFlash('error', err.message)
      setDeleting(false)
    } finally {
      setBusy(false)
    }
  }

  const uri = `${registryFor(meta, account, region)}/${name}`

  return (
    <Shell breadcrumbs={registryBreadcrumbs(region, { text: name })}>
      <ContentLayout
        header={
          <Header
            variant="h1"
            description={<span className="mono">{uri}</span>}
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={() => setPushing(true)}>View push commands</Button>
                <Button
                  onClick={() => {
                    setDeleteImages(true)
                    setConfirmName('')
                    setDeleting(true)
                  }}
                >
                  Delete repository
                </Button>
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
              { id: 'summary', label: TAB_LABELS.summary, content: tab === 'summary' ? <SummaryTab name={name} row={row} uri={uri} onChanged={load} /> : null },
              { id: 'images', label: TAB_LABELS.images, content: tab === 'images' ? <ImagesTab name={name} uri={uri} registry={registryFor(meta, account, region)} /> : null },
              { id: 'lifecycle', label: TAB_LABELS.lifecycle, content: tab === 'lifecycle' ? <LifecycleTab name={name} /> : null },
              { id: 'permissions', label: TAB_LABELS.permissions, content: tab === 'permissions' ? <PermissionsTab name={name} /> : null },
              { id: 'tags', label: TAB_LABELS.tags, content: tab === 'tags' ? <TagsTab name={name} /> : null },
            ]}
          />
        </SpaceBetween>

        {pushing && <PushCommands registry={registryFor(meta, account, region)} region={region} name={name} onClose={() => setPushing(false)} />}

        <Modal
          visible={deleting}
          onDismiss={() => setDeleting(false)}
          header={`Delete ${name}?`}
          footer={
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button variant="link" onClick={() => setDeleting(false)}>Cancel</Button>
                <Button variant="primary" loading={busy} disabled={confirmName !== name} onClick={remove}>Delete</Button>
              </SpaceBetween>
            </Box>
          }
        >
          <SpaceBetween size="m">
            <Box>Deleting a repository cannot be undone. Type <code>{name}</code> to confirm.</Box>
            <Checkbox checked={deleteImages} onChange={({ detail }) => setDeleteImages(detail.checked)}>
              Delete the images in this repository too
            </Checkbox>
            <FormField label="Repository name">
              <Input value={confirmName} onChange={({ detail }) => setConfirmName(detail.value)} placeholder={name} />
            </FormField>
          </SpaceBetween>
        </Modal>
      </ContentLayout>
    </Shell>
  )
}

function RegistryOverview() {
  const { account, region, meta } = useSession()
  const [registry, setRegistry] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'describe-registry', params: {} })
      if (!answer.ok) {
        setError(answer.error || `HTTP ${answer.status || 0}`)
        setRegistry(null)
      } else {
        setRegistry(payloadOf(answer))
        setError('')
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const rules = registry?.replicationConfiguration?.rules || []
  return (
    <SpaceBetween size="l">
      {error && <Alert type="error" header="Could not read the registry">{error}</Alert>}
      <Container header={<Header variant="h2" actions={<Button iconName="refresh" ariaLabel="Refresh" onClick={load} />}>Registry</Header>}>
        {loading ? (
          <Box color="text-body-secondary">Reading…</Box>
        ) : (
          <ColumnLayout columns={3} variant="text-grid">
            <Box><Box variant="awsui-key-label">Registry ID</Box><span className="mono">{registry?.registryId || '\u2014'}</span></Box>
            <Box><Box variant="awsui-key-label">URI</Box><span className="mono">{registryFor(meta, account, region)}</span></Box>
            <Box><Box variant="awsui-key-label">Replication</Box>{rules.length ? `${rules.length} rule(s)` : 'Not configured'}</Box>
          </ColumnLayout>
        )}
      </Container>
    </SpaceBetween>
  )
}

function RegistryPolicyPanel() {
  const { account, region } = useSession()
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    const answer = await run({ account, region, service: 'ecr', operation: 'get-registry-policy', params: {} })
    if (answer.ok) {
      setText(payloadOf(answer).policyText || '')
      setNotice('')
    } else {
      setText('')
      setNotice(answer.error || 'No registry policy is set.')
    }
    setError('')
    setLoading(false)
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'put-registry-policy', params: { policyText: text } })
      if (answer.ok) {
        await load()
        setNotice('Registry policy saved.')
      } else {
        setError(answer.error || `HTTP ${answer.status}`)
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    try {
      const answer = await run({ account, region, service: 'ecr', operation: 'delete-registry-policy', params: {} })
      if (answer.ok) {
        await load()
        setNotice('Registry policy deleted.')
      } else {
        setError(answer.error || `HTTP ${answer.status}`)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Container
      header={
        <Header
          variant="h2"
          description="A registry policy controls cross-account access to the private registry."
          actions={<Button iconName="refresh" ariaLabel="Refresh registry policy" onClick={load} />}
        >
          Registry permissions
        </Header>
      }
    >
      <SpaceBetween size="m">
        {notice && <Alert type="info">{notice}</Alert>}
        {error && <Alert type="error">{error}</Alert>}
        {loading ? (
          <Box color="text-body-secondary">Reading the registry policy…</Box>
        ) : (
          <>
            <FormField label="Registry policy">
              <Textarea value={text} onChange={({ detail }) => setText(detail.value)} rows={10} placeholder='{"Version": "2012-10-17", "Statement": []}' />
            </FormField>
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="primary" loading={busy} disabled={!text.trim()} onClick={save}>Save policy</Button>
              <Button loading={busy} disabled={!text.trim()} onClick={remove}>Delete policy</Button>
            </SpaceBetween>
          </>
        )}
      </SpaceBetween>
    </Container>
  )
}

function PullThroughCachePanel() {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null)
  const [prefix, setPrefix] = useState('')
  const [url, setUrl] = useState('')
  const [credentialArn, setCredentialArn] = useState('')
  const [roleArn, setRoleArn] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const answer = await run({ account, region, service: 'ecr', operation: 'describe-pull-through-cache-rules', params: {} })
    if (answer.ok) setRows(payloadOf(answer).pullThroughCacheRules || [])
    else setError(answer.error || `HTTP ${answer.status}`)
    setLoading(false)
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setEditing({ create: true })
    setPrefix('')
    setUrl('')
    setCredentialArn('')
    setRoleArn('')
    setError('')
    setNotice('')
  }

  const openUpdate = (row) => {
    setEditing({ create: false, prefix: row.ecrRepositoryPrefix })
    setPrefix(row.ecrRepositoryPrefix || '')
    setUrl(row.upstreamRegistryUrl || '')
    setCredentialArn(row.credentialArn || '')
    setRoleArn(row.customRoleArn || '')
    setError('')
    setNotice('')
  }

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const operation = editing.create ? 'create-pull-through-cache-rule' : 'update-pull-through-cache-rule'
      const params = editing.create
        ? { ecrRepositoryPrefix: prefix.trim(), upstreamRegistryUrl: url.trim(), credentialArn: credentialArn.trim(), customRoleArn: roleArn.trim() }
        : { ecrRepositoryPrefix: prefix.trim(), credentialArn: credentialArn.trim(), customRoleArn: roleArn.trim() }
      const answer = await run({ account, region, service: 'ecr', operation, params })
      if (answer.ok) {
        setNotice(editing.create ? 'Pull through cache rule created.' : 'Pull through cache rule updated.')
        setEditing(null)
        await load()
      } else {
        setError(answer.error || `HTTP ${answer.status}`)
      }
    } finally {
      setBusy(false)
    }
  }

  const remove = async (row) => {
    setBusy(true)
    const answer = await run({ account, region, service: 'ecr', operation: 'delete-pull-through-cache-rule', params: { ecrRepositoryPrefix: row.ecrRepositoryPrefix } })
    if (answer.ok) {
      setNotice(`Rule ${row.ecrRepositoryPrefix} deleted.`)
      await load()
    } else setError(answer.error || `HTTP ${answer.status}`)
    setBusy(false)
  }

  const validate = async (row) => {
    setBusy(true)
    const answer = await run({ account, region, service: 'ecr', operation: 'validate-pull-through-cache-rule', params: { ecrRepositoryPrefix: row.ecrRepositoryPrefix } })
    if (answer.ok) {
      const body = payloadOf(answer)
      setNotice(body.isValid ? `Rule ${row.ecrRepositoryPrefix} is valid.` : `Rule ${row.ecrRepositoryPrefix} is not valid: ${body.failure || body.failureReason || 'unknown reason'}`)
    } else setError(answer.error || `HTTP ${answer.status}`)
    setBusy(false)
  }

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      {notice && <Alert type="success">{notice}</Alert>}
      <Container
        header={
          <Header
            variant="h2"
            actions={<SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh pull through cache rules" onClick={load} />
              <Button variant="primary" onClick={openCreate}>Create rule</Button>
            </SpaceBetween>}
          >
            Pull through cache rules
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          loadingText="Reading pull through cache rules"
          trackBy={(row) => row.ecrRepositoryPrefix}
          columnDefinitions={[
            { id: 'prefix', header: 'Repository prefix', cell: (row) => row.ecrRepositoryPrefix },
            { id: 'url', header: 'Upstream registry URL', cell: (row) => <span className="mono">{row.upstreamRegistryUrl}</span> },
            { id: 'registry', header: 'Upstream registry', cell: (row) => row.upstreamRegistry || '\u2014' },
            { id: 'created', header: 'Created at', cell: (row) => stamp(row.createdAt) },
            {
              id: 'actions',
              header: '',
              cell: (row) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" loading={busy} onClick={() => validate(row)}>Validate</Button>
                  <Button variant="inline-link" onClick={() => openUpdate(row)}>Edit</Button>
                  <Button variant="inline-link" loading={busy} onClick={() => remove(row)}>Delete</Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No pull through cache rules.</Box>}
        />
      </Container>
      <Modal
        visible={Boolean(editing)}
        onDismiss={() => setEditing(null)}
        header={editing?.create ? 'Create pull through cache rule' : 'Update pull through cache rule'}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(null)}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!prefix.trim() || (editing?.create && !url.trim())} onClick={save}>
                {editing?.create ? 'Create rule' : 'Update rule'}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {error && <Alert type="error">{error}</Alert>}
          <FormField label="Repository prefix" constraintText="Required">
            <Input value={prefix} onChange={({ detail }) => setPrefix(detail.value)} disabled={!editing?.create} />
          </FormField>
          {editing?.create && (
            <FormField label="Upstream registry URL" constraintText="Required">
              <Input value={url} onChange={({ detail }) => setUrl(detail.value)} placeholder="registry-1.docker.io" />
            </FormField>
          )}
          <FormField label="Credential ARN">
            <Input value={credentialArn} onChange={({ detail }) => setCredentialArn(detail.value)} />
          </FormField>
          <FormField label="Custom role ARN">
            <Input value={roleArn} onChange={({ detail }) => setRoleArn(detail.value)} />
          </FormField>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

function RepositoryCreationTemplatesPanel() {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [editing, setEditing] = useState(null)
  const [prefix, setPrefix] = useState('')
  const [appliedFor, setAppliedFor] = useState('REPLICATION')
  const [description, setDescription] = useState('')
  const [mutability, setMutability] = useState('MUTABLE')
  const [encryptionType, setEncryptionType] = useState('AES256')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    const answer = await run({ account, region, service: 'ecr', operation: 'describe-repository-creation-templates', params: {} })
    if (answer.ok) setRows(payloadOf(answer).repositoryCreationTemplates || [])
    else setError(answer.error || `HTTP ${answer.status}`)
    setLoading(false)
  }, [account, region])

  useEffect(() => {
    load()
  }, [load])

  const openCreate = () => {
    setEditing({ create: true })
    setPrefix('')
    setAppliedFor('REPLICATION')
    setDescription('')
    setMutability('MUTABLE')
    setEncryptionType('AES256')
    setError('')
    setNotice('')
  }

  const openUpdate = (row) => {
    setEditing({ create: false })
    setPrefix(row.prefix || '')
    setAppliedFor((row.appliedFor || ['REPLICATION']).join(','))
    setDescription(row.description || '')
    setMutability(row.imageTagMutability || 'MUTABLE')
    setEncryptionType(row.encryptionConfiguration?.encryptionType || 'AES256')
    setError('')
    setNotice('')
  }

  const save = async () => {
    setBusy(true)
    setError('')
    try {
      const operation = editing.create ? 'create-repository-creation-template' : 'update-repository-creation-template'
      const answer = await run({
        account,
        region,
        service: 'ecr',
        operation,
        params: { prefix: prefix.trim(), appliedFor: appliedFor.trim(), description: description.trim(), imageTagMutability: mutability, encryptionType },
      })
      if (answer.ok) {
        setNotice(editing.create ? 'Repository creation template created.' : 'Repository creation template updated.')
        setEditing(null)
        await load()
      } else setError(answer.error || `HTTP ${answer.status}`)
    } finally {
      setBusy(false)
    }
  }

  const remove = async (row) => {
    setBusy(true)
    const answer = await run({ account, region, service: 'ecr', operation: 'delete-repository-creation-template', params: { prefix: row.prefix } })
    if (answer.ok) {
      setNotice(`Template ${row.prefix} deleted.`)
      await load()
    } else setError(answer.error || `HTTP ${answer.status}`)
    setBusy(false)
  }

  return (
    <SpaceBetween size="l">
      {error && <Alert type="error">{error}</Alert>}
      {notice && <Alert type="success">{notice}</Alert>}
      <Container
        header={
          <Header
            variant="h2"
            actions={<SpaceBetween direction="horizontal" size="xs">
              <Button iconName="refresh" ariaLabel="Refresh repository creation templates" onClick={load} />
              <Button variant="primary" onClick={openCreate}>Create template</Button>
            </SpaceBetween>}
          >
            Repository creation templates
          </Header>
        }
      >
        <Table
          items={rows}
          loading={loading}
          loadingText="Reading repository creation templates"
          trackBy={(row) => row.prefix}
          columnDefinitions={[
            { id: 'prefix', header: 'Prefix', cell: (row) => row.prefix },
            { id: 'applied', header: 'Applied for', cell: (row) => (row.appliedFor || []).join(', ') },
            { id: 'desc', header: 'Description', cell: (row) => row.description || '\u2014' },
            { id: 'mutability', header: 'Tag mutability', cell: (row) => row.imageTagMutability || 'MUTABLE' },
            {
              id: 'actions',
              header: '',
              cell: (row) => (
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="inline-link" onClick={() => openUpdate(row)}>Edit</Button>
                  <Button variant="inline-link" loading={busy} onClick={() => remove(row)}>Delete</Button>
                </SpaceBetween>
              ),
            },
          ]}
          empty={<Box textAlign="center">No repository creation templates.</Box>}
        />
      </Container>
      <Modal
        visible={Boolean(editing)}
        onDismiss={() => setEditing(null)}
        header={editing?.create ? 'Create repository creation template' : 'Update repository creation template'}
        footer={
          <Box float="right">
            <SpaceBetween direction="horizontal" size="xs">
              <Button variant="link" onClick={() => setEditing(null)}>Cancel</Button>
              <Button variant="primary" loading={busy} disabled={!prefix.trim() || !appliedFor.trim()} onClick={save}>
                {editing?.create ? 'Create template' : 'Save changes'}
              </Button>
            </SpaceBetween>
          </Box>
        }
      >
        <SpaceBetween size="m">
          {error && <Alert type="error">{error}</Alert>}
          <FormField label="Prefix" constraintText="Required">
            <Input value={prefix} onChange={({ detail }) => setPrefix(detail.value)} disabled={!editing?.create} placeholder="team/" />
          </FormField>
          <FormField label="Applied for" constraintText="Comma-separated">
            <Input value={appliedFor} onChange={({ detail }) => setAppliedFor(detail.value)} placeholder="REPLICATION,PULL_THROUGH_CACHE,CREATE_ON_PUSH" />
          </FormField>
          <FormField label="Description">
            <Input value={description} onChange={({ detail }) => setDescription(detail.value)} />
          </FormField>
          <FormField label="Image tag mutability">
            <Select
              selectedOption={{ label: mutability, value: mutability }}
              onChange={({ detail }) => setMutability(detail.selectedOption.value)}
              options={['MUTABLE', 'IMMUTABLE', 'MUTABLE_WITH_EXCLUSION', 'IMMUTABLE_WITH_EXCLUSION'].map((value) => ({ label: value, value }))}
            />
          </FormField>
          <FormField label="Encryption type">
            <Select
              selectedOption={{ label: encryptionType, value: encryptionType }}
              onChange={({ detail }) => setEncryptionType(detail.selectedOption.value)}
              options={['AES256', 'KMS', 'KMS_DSSE'].map((value) => ({ label: value, value }))}
            />
          </FormField>
        </SpaceBetween>
      </Modal>
    </SpaceBetween>
  )
}

export function ECRRegistry() {
  const { region } = useSession()
  const [tab, setTab] = useState('overview')
  return (
    <Shell activeHref="/ecr/registry" breadcrumbs={[{ text: 'Amazon ECR', href: `/ecr/home?region=${region}` }, { text: 'Private registry', href: `/ecr/home?region=${region}` }, { text: 'Features & Settings' }]}>
      <ContentLayout header={<Header variant="h1" description="Registry settings and the features this private registry supports.">Features & Settings</Header>}>
        <Tabs
          activeTabId={tab}
          onChange={({ detail }) => setTab(detail.activeTabId)}
          tabs={[
            { id: 'overview', label: 'Registry', content: tab === 'overview' ? <RegistryOverview /> : null },
            { id: 'permissions', label: 'Permissions', content: tab === 'permissions' ? <RegistryPolicyPanel /> : null },
            { id: 'ptc', label: 'Pull through cache', content: tab === 'ptc' ? <PullThroughCachePanel /> : null },
            { id: 'rct', label: 'Repository creation templates', content: tab === 'rct' ? <RepositoryCreationTemplatesPanel /> : null },
          ]}
        />
      </ContentLayout>
    </Shell>
  )
}
