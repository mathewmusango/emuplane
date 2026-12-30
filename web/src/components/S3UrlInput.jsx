// A Template URL textbox that browses S3: buckets first, then the objects under the
// typed prefix, so a folder or a template file can be picked while anything can be typed.
import { useEffect, useMemo, useRef, useState } from 'react'
import Autosuggest from '@cloudscape-design/components/autosuggest'
import Button from '@cloudscape-design/components/button'
import { api } from '../api'
import { useSession } from '../context'
import { gatewayBase } from '../gatewayUrls'

const pathOf = (text) => {
  const raw = String(text || '').trim()
  if (!raw) return ''
  if (/^https?:\/\//i.test(raw)) {
    try {
      return decodeURIComponent(new URL(raw).pathname)
    } catch {
      return ''
    }
  }
  return raw.startsWith('/') ? raw : `/${raw}`
}

export default function S3UrlInput({
  value,
  onChange,
  placeholder,
  ariaLabel = 'Template URL',
}) {
  const { account, region, meta } = useSession()
  const base = gatewayBase(meta)
  const [buckets, setBuckets] = useState(null)
  const [objects, setObjects] = useState([])
  const [loading, setLoading] = useState(false)
  const [bucketsLoading, setBucketsLoading] = useState(false)
  const [reload, setReload] = useState(0)
  const ticket = useRef(0)

  useEffect(() => {
    let live = true
    setBucketsLoading(true)
    api
      .browse(account, region, 's3')
      .then((payload) => {
        if (live) setBuckets(payload?.resources || [])
      })
      .catch(() => {
        if (live) setBuckets((current) => current || [])
      })
      .finally(() => {
        if (live) setBucketsLoading(false)
      })
    return () => {
      live = false
    }
  }, [account, region, reload])

  const parsed = useMemo(() => {
    const parts = pathOf(value).replace(/^\/+/, '').split('/')
    return { first: parts[0] || '', rest: parts.slice(1).join('/') }
  }, [value])

  const bucket = useMemo(
    () => (buckets || []).find((row) => row.name === parsed.first),
    [buckets, parsed.first],
  )

  useEffect(() => {
    if (!bucket) {
      setObjects([])
      setLoading(false)
      return
    }
    const current = ++ticket.current
    setLoading(true)
    api
      .s3Objects(account, bucket.region || region, bucket.name, parsed.rest)
      .then((payload) => {
        if (current === ticket.current) setObjects(payload?.objects || [])
      })
      .catch(() => {
        if (current === ticket.current) setObjects([])
      })
      .finally(() => {
        if (current === ticket.current) setLoading(false)
      })
  }, [account, region, bucket, parsed.rest, reload])

  const options = useMemo(() => {
    if (!buckets) return []
    if (bucket) {
      return objects.map((row) => ({
        value: `${base}/${bucket.name}/${row.key}`,
        label: row.key,
        description: row.key.endsWith('/') ? 'Folder' : 'Object',
      }))
    }
    return buckets
      .filter((row) => row.name.includes(parsed.first))
      .map((row) => ({ value: `${base}/${row.name}/`, label: row.name, description: 'Bucket' }))
  }, [base, bucket, buckets, objects, parsed.first])

  const busy = loading || buckets === null || bucketsLoading
  return (
    <div className="s3-url-input">
      <Autosuggest
        value={String(value ?? '')}
        onChange={onChange}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        options={options}
        filteringType="none"
        statusType={busy ? 'loading' : 'finished'}
        empty={busy ? 'Loading S3 objects…' : 'No S3 objects match'}
        i18nStrings={{ enteredTextLabel: (text) => `Use "${text}"` }}
      />
      <Button
        variant="icon"
        iconName="refresh"
        ariaLabel="Refresh S3 buckets and objects"
        loading={bucketsLoading || loading}
        onClick={() => setReload((count) => count + 1)}
      />
    </div>
  )
}
