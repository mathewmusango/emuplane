// Switch Role: the AWS form for assuming a role in another account. The console's
// session cannot assume an IAM role, so the form stays read-only with the note.
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import Select from '@cloudscape-design/components/select'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { useSession } from '../context'
import './switch-role.css'

const COLOR_SWATCHES = {
  None: null,
  Blue: '#0972d3',
  Orange: '#ff9900',
  Green: '#037f0c',
  Red: '#d13212',
  Purple: '#7d3ac1',
  Teal: '#0e8a8a',
}

const DISPLAY_COLORS = Object.keys(COLOR_SWATCHES).map((value) => ({
  value,
  label: value,
}))

export default function SwitchRole() {
  const navigate = useNavigate()
  const { region } = useSession()
  const [accountId, setAccountId] = useState('')
  const [roleName, setRoleName] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [displayColor, setDisplayColor] = useState(DISPLAY_COLORS[0])

  const cancel = () => navigate(region ? `/?region=${encodeURIComponent(region)}` : '/')

  return (
    <div className="switch-role">
      <header className="switch-role__bar">
        <span className="switch-role__brand">Emuplane</span>
      </header>
      <main className="switch-role__main">
        <div className="switch-role__card">
          <SpaceBetween size="l">
            <SpaceBetween size="xs">
              <Header variant="h1">Switch Role</Header>
              <Box color="text-body-secondary">
                Switching roles enables you to manage resources across Amazon Web Services
                accounts using a single user. When you switch roles, you temporarily take on the
                permissions assigned to the new role. When you exit the role, you give up those
                permissions and get your original permissions back.
                <span className="switch-role__learn"> Learn more</span>
              </Box>
            </SpaceBetween>
            <Alert type="info" header="Switching roles is not available in this emulator">
              The console session cannot assume an IAM role here. Use Switch identity or Add
              session in the account menu to change accounts or IAM users.
            </Alert>
            <SpaceBetween size="l">
              <FormField
                label="Account ID"
                description="The 12-digit account number or the alias of the account in which the role exists."
              >
                <Input
                  value={accountId}
                  onChange={({ detail }) => setAccountId(detail.value)}
                />
              </FormField>
              <FormField
                label="IAM role name"
                description="The name of the role that you want to assume which can be found at the end of the role's ARN. For example, provide the TestRole role name from the following role ARN: arn:aws:iam::123456789012:role/TestRole."
              >
                <Input
                  value={roleName}
                  onChange={({ detail }) => setRoleName(detail.value)}
                />
              </FormField>
              <FormField
                label="Display name - optional"
                description="This name will appear in the console navigation bar when active. Choose a name to help identify the permission set assigned to the role."
              >
                <Input
                  value={displayName}
                  onChange={({ detail }) => setDisplayName(detail.value)}
                />
              </FormField>
              <FormField
                label="Display color - optional"
                description="The selected color displays in the console navigation when this role is active"
              >
                <Select
                  selectedOption={displayColor}
                  options={DISPLAY_COLORS}
                  onChange={({ detail }) => setDisplayColor(detail.selectedOption)}
                  renderOption={({ item }) => {
                    const color = COLOR_SWATCHES[item.option?.value]
                    return (
                      <span className="switch-role__color-option">
                        <span
                          className={`switch-role__swatch${color ? '' : ' switch-role__swatch--none'}`}
                          style={color ? { backgroundColor: color } : undefined}
                          aria-hidden="true"
                        />
                        {item.option?.label}
                      </span>
                    )
                  }}
                />
              </FormField>
            </SpaceBetween>
            <Box float="right">
              <SpaceBetween direction="horizontal" size="xs">
                <Button onClick={cancel}>Cancel</Button>
                <Button variant="primary" disabled>
                  Switch Role
                </Button>
              </SpaceBetween>
            </Box>
          </SpaceBetween>
        </div>
      </main>
    </div>
  )
}
