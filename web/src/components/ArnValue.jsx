// An ARN is always copyable: the value with its copy icon beside it.
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'

export default function ArnValue({ value, label = 'ARN', onCopy }) {
  if (!value) return <span>{'\u2014'}</span>
  return (
    <span className="arn-value">
      <span className="mono">{value}</span>
      <CopyToClipboard
        variant="icon"
        textToCopy={value}
        copyButtonAriaLabel={`Copy ${label}`}
        copySuccessText={`${label} copied`}
        copyErrorText={`Could not copy the ${label}`}
        onCopySuccess={() => onCopy?.(`${label} copied.`)}
        onCopyFailure={() => onCopy?.(`Could not copy the ${label}.`, 'error')}
      />
    </span>
  )
}
