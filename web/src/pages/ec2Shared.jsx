// Shared pieces for the EC2 pages: the Query call helper, the page frame, the
// generic create/confirm modals and the tag panel used by several resources.
import { useCallback, useEffect, useMemo, useState } from 'react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Checkbox from '@cloudscape-design/components/checkbox'
import ColumnLayout from '@cloudscape-design/components/column-layout'
import ContentLayout from '@cloudscape-design/components/content-layout'
import Flashbar from '@cloudscape-design/components/flashbar'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '../components/SuggestionInput'
import TextInput from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import Multiselect from '@cloudscape-design/components/multiselect'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import Table from '@cloudscape-design/components/table'
import Textarea from '@cloudscape-design/components/textarea'
import TokenGroup from '@cloudscape-design/components/token-group'
import { api } from '../api'
import { PolicyEditor } from '../components/PolicyEditor'
import { Shell } from '../components/Shell'
import { useSession } from '../context'
import { execResult, first, items } from './ec2Xml'

export const SERVICE = 'ec2'

// A refusal from the emulator is a result on these pages: read `ok` rather than catching the status.
export const run = (payload) => api.exec(payload, { keepErrors: true })

export async function ec2Call(account, region, operation, params = {}) {
  const answer = await run({ account, region, service: SERVICE, operation, params })
  return execResult(answer)
}

export function text(value, fallback = '\u2014') {
  return value === undefined || value === null || value === '' ? fallback : String(value)
}

export function firstOf(value, fallback = '') {
  const resolved = first(value, fallback)
  return typeof resolved === 'object' ? fallback : resolved
}

const OCTET = /^(0|[1-9][0-9]{0,2})$/

export function ipv4(value) {
  const parts = String(value || '').trim().split('.')
  return parts.length === 4 && parts.every((part) => OCTET.test(part) && Number(part) <= 255)
}

export function cidr4(value) {
  const [ip, prefix, ...rest] = String(value || '').trim().split('/')
  if (rest.length || !ipv4(ip) || !/^[0-9]{1,2}$/.test(prefix || '')) return false
  const bits = Number(prefix)
  if (bits > 32) return false
  const octets = ip.split('.').map(Number)
  const number = ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0
  const size = bits === 0 ? 2 ** 32 : 2 ** (32 - bits)
  return number % size === 0
}

export function cidr4Error(value) {
  if (!String(value || '').trim()) return ''
  return cidr4(value) ? '' : 'Enter a canonical IPv4 CIDR block, such as 10.0.0.0/16.'
}

export function ipv4Error(value) {
  if (!String(value || '').trim()) return ''
  return ipv4(value) ? '' : 'Enter an IPv4 address, such as 203.0.113.9.'
}

export const USER_DATA_EXAMPLE = '#cloud-config\npackage_update: true\npackages:\n  - nginx\n'

export function userDataError(value) {
  const text = String(value || '')
  if (!text) return ''
  if (new TextEncoder().encode(text).length > 16384) return 'User data must be 16 KB or smaller.'
  for (const char of text) {
    const code = char.charCodeAt(0)
    if ((code < 32 && ![9, 10, 13].includes(code)) || code === 127) {
      return 'User data contains control characters.'
    }
  }
  return ''
}

export async function ensurePrimaryNetworkInterface(account, region, instance) {
  if (!instance?.id || !instance?.subnetId) return ''
  if (['terminated', 'shutting-down'].includes(String(instance.state || '').toLowerCase())) return ''
  const sgIds = (instance.securityGroups || []).map((group) => group.id).filter(Boolean)
  const answer = await ec2Call(account, region, 'create-network-interface', {
    SubnetId: instance.subnetId,
    Description: `Primary network interface for ${instance.id}`,
    ...(sgIds.length ? { SecurityGroupIds: sgIds.join(',') } : {}),
  })
  if (!answer.ok) return ''
  const eniId = firstOf(answer.result?.networkInterfaceId)
  if (!eniId) return ''
  const attached = await ec2Call(account, region, 'attach-network-interface', {
    NetworkInterfaceId: eniId,
    InstanceId: instance.id,
    DeviceIndex: '0',
  })
  return attached.ok ? eniId : ''
}

export async function listIamInstanceProfiles(account, region) {
  const answer = await api.exec(
    { account, region, service: 'iam', operation: 'list-instance-profiles', params: {} },
    { keepErrors: true },
  )
  if (!answer?.ok) return []
  const doc = new DOMParser().parseFromString(String(answer.body || ''), 'application/xml')
  if (doc.getElementsByTagName('parsererror').length) return []
  const box = doc.getElementsByTagName('InstanceProfiles')[0]
  if (!box) return []
  return Array.from(box.children)
    .map((member) => ({
      name: member.getElementsByTagName('InstanceProfileName')[0]?.textContent || '',
      arn: member.getElementsByTagName('Arn')[0]?.textContent || '',
    }))
    .filter((profile) => profile.arn)
}

export function stamp(value) {
  if (!value) return '\u2014'
  const numeric = Number(value)
  const date = Number.isFinite(numeric) && numeric > 0 ? new Date(numeric < 1e12 ? numeric * 1000 : numeric) : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return `${date.toISOString().replace('T', ' ').slice(0, 19)} UTC`
}

export function optionsOf(values, labelOf = (value) => value) {
  return (values || []).map((value) => ({
    label: typeof value === 'string' ? labelOf(value) : value.label || value.value,
    value: typeof value === 'string' ? value : value.value,
  }))
}

export function optionFor(options, value) {
  if (!value) return null
  return options.find((option) => option.value === value) || { label: value, value }
}

export function useFlash() {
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
        onDismiss: () => setFlash((current) => current.filter((item) => item.id !== id)),
      },
    ])
  }, [])
  return [flash, add]
}

export function ec2Breadcrumbs(region, ...rest) {
  const home = `/ec2/home?region=${region}`
  return [{ text: 'EC2', href: home }, ...rest]
}

export function vpcBreadcrumbs(region, ...rest) {
  const home = `/vpc/home?region=${region}`
  return [{ text: 'VPC', href: home }, ...rest]
}

export function Ec2Page({ activeHref, breadcrumbs, title, description, actions, flash, error, errorHeader, children }) {
  return (
    <Shell activeHref={activeHref} breadcrumbs={breadcrumbs}>
      <ContentLayout
        header={
          <Header variant="h1" description={description} actions={actions}>
            {title}
          </Header>
        }
      >
        <SpaceBetween size="l">
          {flash && flash.length > 0 && <Flashbar items={flash} />}
          {error && (
            <Alert type="error" header={errorHeader || `Could not read ${title}`}>
              {error}
            </Alert>
          )}
          {children}
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}

export function ConfirmModal({
  header,
  children,
  confirmLabel = 'Confirm',
  confirmText = '',
  busy = false,
  onConfirm,
  onDismiss,
}) {
  const [typed, setTyped] = useState('')
  const accepted = (confirmText ? [confirmText] : ['delete', 'confirm']).map((word) => word.toLowerCase())
  const confirmed = accepted.includes(typed.trim().toLowerCase())
  return (
    <Modal
      visible
      onDismiss={onDismiss}
      header={header}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button variant="primary" loading={busy} disabled={!confirmed} onClick={onConfirm}>
              {confirmLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        <Box>{children}</Box>
        <FormField
          label="Confirmation"
          description={`Type ${accepted.join(' or ')} to confirm this action.`}
          constraintText="Required"
        >
          <TextInput
            value={typed}
            onChange={({ detail }) => setTyped(detail.value)}
            placeholder={accepted[0]}
            ariaLabel="Confirmation"
          />
        </FormField>
      </SpaceBetween>
    </Modal>
  )
}

function defaultValue(field) {
  if (field.default !== undefined) return field.default
  if (field.type === 'checkbox') return false
  if (field.type === 'select') return field.options?.[0]?.value ?? ''
  if (field.type === 'multiselect') return []
  return ''
}

const listOf = (value) =>
  Array.isArray(value)
    ? value
    : String(value || '')
        .split(',')
        .map((entry) => entry.trim())
        .filter(Boolean)

export function TagsEditor({ value, onChange, label = 'Tags' }) {
  const [draft, setDraft] = useState({ key: '', value: '' })
  const tags = useMemo(
    () =>
      String(value || '')
        .split(/[,\n]/)
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          const [key, ...rest] = part.split('=')
          return { key: key.trim(), value: rest.join('=').trim() }
        })
        .filter((tag) => tag.key),
    [value],
  )
  const write = (next) => onChange(next.map((tag) => (tag.value ? `${tag.key}=${tag.value}` : tag.key)).join(', '))
  const add = () => {
    const key = draft.key.trim()
    if (!key) return
    write([...tags.filter((tag) => tag.key !== key), { key, value: draft.value.trim() }])
    setDraft({ key: '', value: '' })
  }
  return (
    <SpaceBetween size="xs">
      {tags.length > 0 ? (
        <TokenGroup
          items={tags.map((tag) => ({
            label: tag.value ? `${tag.key}=${tag.value}` : tag.key,
            dismissLabel: `Remove tag ${tag.key}`,
          }))}
          onDismiss={({ detail }) => write(tags.filter((_, index) => index !== detail.itemIndex))}
        />
      ) : (
        <Box color="text-body-secondary">No tags. Add a key and value below.</Box>
      )}
      <SpaceBetween direction="horizontal" size="xs" alignItems="end">
        <TextInput
          value={draft.key}
          onChange={({ detail }) => setDraft((current) => ({ ...current, key: detail.value }))}
          placeholder="Key"
          ariaLabel={`${label} key`}
        />
        <TextInput
          value={draft.value}
          onChange={({ detail }) => setDraft((current) => ({ ...current, value: detail.value }))}
          placeholder="Value"
          ariaLabel={`${label} value`}
        />
        <Button onClick={add} disabled={!draft.key.trim()}>
          Add tag
        </Button>
      </SpaceBetween>
    </SpaceBetween>
  )
}

export function CreateModal({ header, fields = [], initial = {}, submitLabel = 'Create', busy = false, onDismiss, onSubmit }) {
  const start = useMemo(
    () => ({
      ...Object.fromEntries(fields.map((field) => [field.name, defaultValue(field)])),
      ...initial,
    }),
    // The form is mounted per open: one snapshot is the starting state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )
  const [values, setValues] = useState(start)
  const setValue = (name, value) => setValues((current) => ({ ...current, [name]: value }))
  const visibleFields = fields.filter((field) => !field.when || field.when(values))
  const missing = visibleFields.filter((field) => {
    const raw = values[field.name]
    const empty = Array.isArray(raw) ? raw.length === 0 : !String(raw ?? '').trim()
    return field.required && empty
  })
  const problemOf = (field) => (field.validate ? field.validate(String(values[field.name] ?? '')) : '')
  const invalid = visibleFields.filter((field) => problemOf(field))
  const submit = () => {
    const visible = new Set(visibleFields.map((field) => field.name))
    onSubmit(Object.fromEntries(Object.entries(values).filter(([name]) => visible.has(name))))
  }

  return (
    <Modal
      visible
      onDismiss={onDismiss}
      header={header}
      footer={
        <Box float="right">
          <SpaceBetween direction="horizontal" size="xs">
            <Button variant="link" onClick={onDismiss}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={busy}
              disabled={missing.length > 0 || invalid.length > 0}
              onClick={submit}
            >
              {submitLabel}
            </Button>
          </SpaceBetween>
        </Box>
      }
    >
      <SpaceBetween size="m">
        {visibleFields.map((field) => (
          <FormField
            key={field.name}
            label={field.label || field.name}
            description={field.description}
            constraintText={field.required ? 'Required' : field.constraintText}
            errorText={problemOf(field) || undefined}
          >
            {field.type === 'tags' ? (
              <TagsEditor
                value={String(values[field.name] ?? '')}
                onChange={(next) => setValue(field.name, next)}
                label={field.label || field.name}
              />
            ) : field.type === 'multiselect' ? (
              <Multiselect
                selectedOptions={listOf(values[field.name])
                  .map((entry) => optionFor(field.options || [], entry))
                  .filter(Boolean)}
                options={field.options || []}
                placeholder={field.placeholder || 'Choose options'}
                onChange={({ detail }) =>
                  setValue(field.name, detail.selectedOptions.map((option) => option.value))
                }
              />
            ) : field.type === 'policy' ? (
              <PolicyEditor
                value={String(values[field.name] ?? '')}
                onChange={(next) => setValue(field.name, next)}
                label={field.label || 'Policy document (JSON)'}
                description={field.description}
                rows={8}
                mode="resource"
              />
            ) : field.type === 'textarea' ? (
              <Textarea
                value={String(values[field.name] ?? '')}
                placeholder={field.placeholder}
                onChange={({ detail }) => setValue(field.name, detail.value)}
                ariaLabel={field.label || field.name}
              />
            ) : field.type === 'checkbox' ? (
              <Checkbox
                checked={Boolean(values[field.name])}
                onChange={({ detail }) => setValue(field.name, detail.checked)}
              >
                {field.checkboxLabel || field.label || field.name}
              </Checkbox>
            ) : field.type === 'select' ? (
              <Select
                selectedOption={optionFor(field.options || [], values[field.name])}
                options={field.options || []}
                placeholder={field.placeholder || 'Choose an option'}
                onChange={({ detail }) => setValue(field.name, detail.selectedOption?.value ?? '')}
              />
            ) : (
              <Input
                type={field.type === 'number' ? 'number' : 'text'}
                value={String(values[field.name] ?? '')}
                placeholder={field.placeholder}
                onChange={({ detail }) => setValue(field.name, detail.value)}
                ariaLabel={field.label || field.name}
              />
            )}
          </FormField>
        ))}
      </SpaceBetween>
    </Modal>
  )
}

export function useAsyncList(operation, parse) {
  const { account, region } = useSession()
  const [rows, setRows] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const load = useCallback(async () => {
    if (!account) return
    setLoading(true)
    try {
      const answer = await ec2Call(account, region, operation)
      if (!answer.ok) {
        setError(answer.error)
        setRows([])
      } else {
        setError('')
        setRows(parse(answer.result))
      }
    } catch (err) {
      setError(err.message)
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [account, region, operation, parse])
  useEffect(() => {
    load()
  }, [load])
  return { account, region, rows, loading, error, load }
}

export function TagsPanel({ account, region, resourceId, tags = [], reload, addFlash }) {
  const [draft, setDraft] = useState({ key: '', value: '' })
  const [busy, setBusy] = useState(false)
  const add = async () => {
    const key = draft.key.trim()
    if (!key) return
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, 'create-tags', {
        ResourceIds: resourceId,
        Tags: `${key}=${draft.value}`,
      })
      if (answer.ok) {
        addFlash('success', `Tag ${key} added.`)
        setDraft({ key: '', value: '' })
        await reload()
      } else {
        addFlash('error', `Could not add the tag: ${answer.error}.`)
      }
    } finally {
      setBusy(false)
    }
  }
  const remove = async (tag) => {
    setBusy(true)
    try {
      const answer = await ec2Call(account, region, 'delete-tags', {
        ResourceIds: resourceId,
        Tags: `${tag.Key}=${tag.Value}`,
      })
      if (answer.ok) {
        addFlash('success', `Tag ${tag.Key} removed.`)
        await reload()
      } else {
        addFlash('error', `Could not remove the tag: ${answer.error}.`)
      }
    } finally {
      setBusy(false)
    }
  }
  return (
    <SpaceBetween size="m">
      <Table
        columnDefinitions={[
          { id: 'key', header: 'Key', cell: (item) => item.Key },
          { id: 'value', header: 'Value', cell: (item) => item.Value || '\u2014' },
          {
            id: 'actions',
            header: '',
            cell: (item) => (
              <Button variant="inline-link" disabled={busy} onClick={() => remove(item)}>
                Remove
              </Button>
            ),
          },
        ]}
        items={tags}
        trackBy={(item) => item.Key}
        empty={<Box textAlign="center">No tags are associated with the resource.</Box>}
        header={<Header counter={`(${tags.length})`}>Tags</Header>}
      />
      <ColumnLayout columns={3}>
        <FormField label="Key">
          <Input
            value={draft.key}
            onChange={({ detail }) => setDraft((current) => ({ ...current, key: detail.value }))}
            ariaLabel="Tag key"
          />
        </FormField>
        <FormField label="Value">
          <Input
            value={draft.value}
            onChange={({ detail }) => setDraft((current) => ({ ...current, value: detail.value }))}
            ariaLabel="Tag value"
          />
        </FormField>
        <FormField label=" ">
          <Button loading={busy} disabled={!draft.key.trim()} onClick={add}>
            Add tag
          </Button>
        </FormField>
      </ColumnLayout>
    </SpaceBetween>
  )
}

export function TagsActionButton({ account, region, selected, reload, addFlash }) {
  const [open, setOpen] = useState(false)
  const item = selected.length === 1 ? selected[0] : null
  return (
    <>
      <Button disabled={!item} onClick={() => setOpen(true)}>
        Edit tags
      </Button>
      {open && item && (
        <Modal
          visible
          onDismiss={() => setOpen(false)}
          header={`Edit tags · ${item.id}`}
          footer={
            <Box float="right">
              <Button variant="primary" onClick={() => setOpen(false)}>
                Close
              </Button>
            </Box>
          }
        >
          <TagsPanel
            account={account}
            region={region}
            resourceId={item.id}
            tags={item.tags || []}
            reload={reload}
            addFlash={addFlash}
          />
        </Modal>
      )}
    </>
  )
}

export function useResource(operation, parse) {
  const list = useAsyncList(operation, parse)
  const [flash, addFlash] = useFlash()
  const [selected, setSelected] = useState([])
  const [busy, setBusy] = useState(false)
  const { account, region } = useSession()
  const reload = list.load
  const act = useCallback(
    async (op, params, what) => {
      setBusy(true)
      try {
        const answer = await ec2Call(account, region, op, params)
        if (answer.ok) {
          addFlash('success', `${String(what || 'done').replace(/^./, (char) => char.toUpperCase())}.`)
          await reload()
          return answer
        }
        addFlash('error', `Could not ${what}: ${answer.error}.`)
        return answer
      } finally {
        setBusy(false)
      }
    },
    [account, region, reload, addFlash],
  )
  return { ...list, flash, addFlash, selected, setSelected, act, busy, account, region }
}

export function flatten(result, key, listKey) {
  return items(result?.[key] ?? result).flatMap((entry) => items(entry?.[listKey]))
}

export function valueOf(node, ...keys) {
  let current = node
  for (const key of keys) {
    if (current === undefined || current === null) return ''
    current = current[key]
  }
  return first(current)
}
