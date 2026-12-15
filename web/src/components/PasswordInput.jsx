import { useState } from 'react'
import { Eye, EyeOff } from 'lucide-react'
import Input from '@cloudscape-design/components/input'
import './password-input.css'

export default function PasswordInput({
  value,
  onChange,
  autoComplete = 'current-password',
  ...rest
}) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="password-input">
      <Input
        {...rest}
        type={visible ? 'text' : 'password'}
        autoComplete={autoComplete}
        value={value}
        onChange={onChange}
      />
      <button
        type="button"
        className="password-input__eye"
        onClick={() => setVisible((shown) => !shown)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        title={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? (
          <EyeOff size={18} strokeWidth={2} aria-hidden="true" />
        ) : (
          <Eye size={18} strokeWidth={2} aria-hidden="true" />
        )}
      </button>
    </div>
  )
}
