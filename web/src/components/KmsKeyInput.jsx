// A KMS key ARN textbox that lists the account's keys and has a refresh, like the Template URL field.
import { useEffect, useMemo, useState } from 'react'
import Autosuggest from '@cloudscape-design/components/autosuggest'
import Button from '@cloudscape-design/components/button'
import { api } from '../api'
import { useSession } from '../context'

export default function KmsKeyInput({
  value,
  onChange,
  placeholder = 'Choose an AWS KMS key or enter an ARN',
  ariaLabel = 'KMS key ARN – optional',
}) {
  const { account, region } = useSession()
  const [keys, setKeys] = useState(null)
  const [loading, setLoading] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    let live = true
    setLoading(true)
    api
      .browse(account, region, 'kms')
      .then((payload) => {
        if (live) setKeys(payload?.resources || [])
      })
      .catch(() => {
        if (live) setKeys((current) => current || [])
      })
      .finally(() => {
        if (live) setLoading(false)
      })
    return () => {
      live = false
    }
  }, [account, region, reload])

  const options = useMemo(
    () =>
      (keys || []).map((row) => {
        const arn = row.detail?.arn || row.name
        const alias = (row.detail?.aliases || [])[0]
        return {
          value: arn,
          label: alias ? `${alias} (${row.name})` : arn,
          description: alias ? arn : 'KMS key',
        }
      }),
    [keys],
  )

  const busy = loading || keys === null
  return (
    <div className="s3-url-input kms-key-input">
      <Autosuggest
        value={String(value ?? '')}
        onChange={onChange}
        placeholder={placeholder}
        ariaLabel={ariaLabel}
        options={options}
        filteringType="auto"
        statusType={busy ? 'loading' : 'finished'}
        empty={busy ? 'Loading KMS keys…' : 'No KMS keys match; any ARN can be typed'}
        i18nStrings={{ enteredTextLabel: (text) => `Use "${text}"` }}
      />
      <Button
        variant="icon"
        iconName="refresh"
        ariaLabel="Refresh KMS keys"
        loading={loading}
        onClick={() => setReload((count) => count + 1)}
      />
    </div>
  )
}
