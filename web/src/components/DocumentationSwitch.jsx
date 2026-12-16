import { useGlobalDocumentation } from '../prefs'

export default function DocumentationSwitch({ compact = false }) {
  const { shown, setShown } = useGlobalDocumentation()
  return (
    <button
      type="button"
      role="switch"
      aria-checked={shown}
      aria-label="Service documentation"
      title={compact ? `Service documentation: ${shown ? 'on' : 'off'}` : undefined}
      className={`doc-switch${shown ? ' is-on' : ''}${compact ? ' doc-switch--compact' : ''}`}
      onClick={() => setShown(!shown)}
    >
      <span className="doc-switch__track" aria-hidden="true">
        <span className="doc-switch__thumb" />
      </span>
      {!compact && <span>{shown ? 'On' : 'Off'}</span>}
    </button>
  )
}
