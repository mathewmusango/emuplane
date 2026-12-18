// Resource pickers: every place the console asks for an id, ARN or name offers the
// resources the account actually holds instead of an empty text box.
import { useEffect, useMemo, useState } from 'react'
import FormField from '@cloudscape-design/components/form-field'
import Input from '@cloudscape-design/components/input'
import Multiselect from '@cloudscape-design/components/multiselect'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { api } from '../api'
import { useSession } from '../context'

const CACHE = new Map()
const keyOf = (account, region, service) => `${account}:${region}:${service}`

/** Browse rows for one service, cached per account/region; the picker stays usable offline. */
export function useBrowseRows(service, region) {
  const { account } = useSession()
  const [rows, setRows] = useState(() =>
    account ? CACHE.get(keyOf(account, region, service)) || [] : [],
  )

  useEffect(() => {
    if (!account) {
      setRows([])
      return undefined
    }
    const key = keyOf(account, region, service)
    const cached = CACHE.get(key)
    if (cached) setRows(cached)
    let live = true
    api
      .browse(account, region, service)
      .then((payload) => {
        if (!live) return
        const next = payload.resources || []
        CACHE.set(key, next)
        setRows(next)
      })
      .catch(() => {
        if (live && !cached) setRows([])
      })
    return () => {
      live = false
    }
  }, [account, region, service])

  return rows
}

export const optionOf = (value, label = value) => ({ label: label || value, value })
export const splitValues = (value) =>
  String(value || '')
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)

export function vpcOptions(rows) {
  return (rows || [])
    .filter((row) => row.kind === 'vpc')
    .map((row) => ({
      label: row.detail?.cidr ? `${row.name} · ${row.detail.cidr}` : row.name,
      value: row.name,
    }))
}

export function subnetOptions(rows, vpcId = '') {
  return (rows || [])
    .filter((row) => row.kind === 'subnet')
    .filter((row) => !vpcId || !row.detail?.vpc || row.detail.vpc === vpcId)
    .map((row) => ({
      label: [row.name, row.detail?.cidr, row.detail?.az].filter(Boolean).join(' · '),
      value: row.name,
    }))
}

export function securityGroupOptions(rows) {
  return (rows || [])
    .filter((row) => row.kind === 'security group')
    .map((row) => {
      const id = row.detail?.id || row.name
      return {
        label: row.name && row.name !== id ? `${row.name} · ${id}` : id,
        value: id,
      }
    })
}

export function roleOptions(rows) {
  return (rows || [])
    .filter((row) => row.kind === 'role')
    .map((row) => ({
      label: row.name,
      value: row.detail?.arn || row.name,
      description: row.detail?.arn || '',
    }))
}

export function logGroupOptions(rows) {
  return (rows || [])
    .filter((row) => row.kind === 'log group')
    .map((row) => ({ label: row.name, value: row.name }))
}

function arnOptions(rows, kinds) {
  const wanted = Array.isArray(kinds) ? kinds : [kinds]
  return (rows || [])
    .filter((row) => wanted.includes(row.kind))
    .map((row) => {
      const value = row.detail?.arn || row.detail?.url || row.name
      return {
        label: row.name,
        value,
        description: value !== row.name ? value : '',
      }
    })
}

export const queueOptions = (rows) => arnOptions(rows, 'queue')
export const topicOptions = (rows) => arnOptions(rows, 'topic')
export const functionOptions = (rows) => arnOptions(rows, 'function')
export const streamOptions = (rows) => arnOptions(rows, 'stream')
export const busOptions = (rows) => arnOptions(rows, ['event bus', 'bus'])
export const secretOptions = (rows) => arnOptions(rows, 'secret')

export function ResourceSelect({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Choose a resource',
  description,
  constraintText,
  empty = 'None exist in this account and Region.',
}) {
  const selectedOption = useMemo(() => {
    if (!value) return null
    return options.find((option) => option.value === value) || { label: value, value }
  }, [options, value])
  return (
    <FormField label={label} description={description} constraintText={constraintText}>
      <Select
        selectedOption={selectedOption}
        onChange={({ detail }) => onChange(detail.selectedOption?.value || '')}
        options={options}
        placeholder={options.length ? placeholder : empty}
        filteringType="auto"
        filteringAriaLabel={`Filter ${label} options`}
        ariaLabel={label}
        empty={empty}
      />
    </FormField>
  )
}

/** A readable ARN box that still offers the account's matching resources. */
export function ResourceArnPicker({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Choose a resource',
  description,
  constraintText,
  empty = 'None exist in this account and Region.',
  inputPlaceholder = 'arn:aws:…',
}) {
  const selectedOption = useMemo(() => {
    if (!value) return null
    return options.find((option) => option.value === value) || { label: value, value }
  }, [options, value])
  return (
    <FormField label={label} description={description} constraintText={constraintText}>
      <SpaceBetween size="xs">
        <Input
          value={value}
          placeholder={inputPlaceholder}
          ariaLabel={label}
          onChange={({ detail }) => onChange(detail.value)}
        />
        <Select
          selectedOption={selectedOption}
          onChange={({ detail }) => onChange(detail.selectedOption?.value || '')}
          options={options}
          placeholder={options.length ? placeholder : empty}
          filteringType="auto"
          filteringAriaLabel={`Filter ${label} options`}
          ariaLabel={`${label} from account resources`}
          empty={empty}
        />
      </SpaceBetween>
    </FormField>
  )
}

export function ResourceMultiSelect({
  label,
  value,
  onChange,
  options = [],
  placeholder = 'Choose resources',
  description,
  constraintText,
  empty = 'None exist in this account and Region.',
}) {
  const selectedOptions = useMemo(
    () =>
      splitValues(value).map(
        (item) => options.find((option) => option.value === item) || { label: item, value: item },
      ),
    [options, value],
  )
  return (
    <FormField label={label} description={description} constraintText={constraintText}>
      <Multiselect
        selectedOptions={selectedOptions}
        onChange={({ detail }) =>
          onChange((detail.selectedOptions || []).map((option) => option.value).join(', '))
        }
        options={options}
        placeholder={options.length ? placeholder : empty}
        filteringType="auto"
        filteringAriaLabel={`Filter ${label} options`}
        ariaLabel={label}
        empty={empty}
      />
    </FormField>
  )
}
