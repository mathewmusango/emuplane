// A text field that offers the account's existing values for the kind of resource its
// label names, while still accepting any value the user types.
import { useEffect, useMemo, useState } from 'react'
import { useLocation } from 'react-router-dom'
import Autosuggest from '@cloudscape-design/components/autosuggest'
import Input from '@cloudscape-design/components/input'
import { useFormFieldContext } from '@cloudscape-design/components/contexts/form-field'
import { resolveSource, useSuggestionOptions } from '../suggestions'

// Props the plain Input carries that Autosuggest does not, so those fields stay as they are.
const PLAIN_KEYS = ['type', 'onKeyDown', 'onKeyUp', 'autoComplete', 'inputMode', 'nativeInputAttributes', 'step']

export default function SuggestionInput(props) {
  const { ariaLabelledby } = useFormFieldContext({})
  const { pathname } = useLocation()
  const [fieldLabel, setFieldLabel] = useState('')

  useEffect(() => {
    if (!ariaLabelledby) {
      setFieldLabel('')
      return
    }
    const text = String(ariaLabelledby)
      .split(/\s+/)
      .map((id) => document.getElementById(id)?.textContent || '')
      .join(' ')
      .trim()
    setFieldLabel(text)
  }, [ariaLabelledby])

  const service = String(pathname || '').split('/')[1] || ''
  const label = fieldLabel || props.ariaLabel || props.placeholder || ''
  const source = useMemo(() => resolveSource(service, label), [service, label])
  const { options, loading } = useSuggestionOptions(source)
  const plain = PLAIN_KEYS.some((key) => props[key] !== undefined)

  if (!source || plain) return <Input {...props} />

  return (
    <Autosuggest
      value={String(props.value ?? '')}
      onChange={props.onChange}
      placeholder={props.placeholder}
      disabled={props.disabled}
      readOnly={props.readOnly}
      autoFocus={props.autoFocus}
      ariaLabel={props.ariaLabel || label || undefined}
      ariaRequired={props.ariaRequired}
      name={props.name}
      onBlur={props.onBlur}
      onFocus={props.onFocus}
      options={options}
      filteringType="auto"
      statusType={loading ? 'loading' : undefined}
      empty={loading ? 'Loading…' : `No ${source.noun || 'matching values'} available`}
      i18nStrings={{ enteredTextLabel: (text) => `Use "${text}"` }}
    />
  )
}
