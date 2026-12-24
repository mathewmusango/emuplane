// A value the page shows with the copy icon beside it, the same affordance an ARN has.
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'

export default function CopyValue({ value, label = 'value', display, variant = 'inline' }) {
  const text = value == null ? '' : String(value)
  if (!text || text === '\u2014') return <span>{display ?? '\u2014'}</span>
  const capital = `${label.charAt(0).toUpperCase()}${label.slice(1)}`
  return (
    <CopyToClipboard
      variant={variant}
      textToCopy={text}
      textToDisplay={display ?? <span className="mono">{text}</span>}
      copyButtonAriaLabel={`Copy ${label}`}
      copySuccessText={`${capital} copied`}
      copyErrorText={`Could not copy the ${label}`}
    />
  )
}
