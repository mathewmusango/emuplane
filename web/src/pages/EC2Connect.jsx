// Standalone instance connection page: opened in a new tab, without the console shell.
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Button from '@cloudscape-design/components/button'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { useSession } from '../context'
import { consoleUrl } from '../consoleUrl'
import { parseInstances } from './ec2Data'
import { ec2Call, text } from './ec2Shared'

const stateType = (state) => {
  const value = String(state || '').toLowerCase()
  if (['running', 'available', 'active'].includes(value)) return 'success'
  if (['stopped', 'pending', 'stopping', 'starting', 'rebooting', 'shutting-down'].includes(value)) return 'in-progress'
  if (['terminated', 'failed', 'error', 'deleted'].includes(value)) return 'error'
  return 'info'
}

export function EC2Connect() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { account, region: sessionRegion } = useSession()
  const region = params.get('region') || sessionRegion
  const [instance, setInstance] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    if (!account || !id) return
    setLoading(true)
    try {
      const answer = await ec2Call(account, region, 'describe-instances', { InstanceIds: id })
      if (!answer.ok) {
        setError(answer.error)
        setInstance(null)
      } else {
        const found = parseInstances(answer.result)[0] || null
        setInstance(found)
        setError(found ? '' : `Instance ${id} was not found.`)
      }
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [account, region, id])

  useEffect(() => {
    load()
  }, [load])

  const host = instance?.publicIp || instance?.privateIp || ''
  const user = /ubuntu/i.test(instance?.name || '') ? 'ubuntu' : 'ec2-user'
  const keyFile = instance?.keyName ? `${instance.keyName}.pem` : 'your-key.pem'
  const sshCommand = host ? `ssh -i ${keyFile} ${user}@${host}` : ''

  return (
    <div
      style={{
        minHeight: '100vh',
        margin: 0,
        padding: '24px',
        background: '#0f1419',
        color: '#e6edf3',
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
      }}
    >
      <div style={{ maxWidth: '960px', margin: '0 auto' }}>
        <SpaceBetween size="l">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '16px' }}>
            <div>
              <div style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#8b949e' }}>
                Instance connection
              </div>
              <h1 style={{ margin: '4px 0 0', fontSize: '24px' }}>
                {instance ? `${instance.name || instance.id} · ${instance.id}` : id}
              </h1>
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <Button iconName="refresh" ariaLabel="Refresh" loading={loading} onClick={load} />
              <Button
                onClick={() => navigate(`/ec2/instances/${encodeURIComponent(id)}?region=${region}`)}
              >
                Back to console
              </Button>
            </div>
          </div>

          {error && (
            <div style={{ border: '1px solid #f85149', borderRadius: '6px', padding: '12px', color: '#ffa198' }}>
              {error}
            </div>
          )}

          {instance && (
            <div
              style={{
                border: '1px solid #30363d',
                borderRadius: '6px',
                background: '#161b22',
                padding: '16px',
              }}
            >
              <SpaceBetween size="m">
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '24px' }}>
                  <div>
                    <div style={{ color: '#8b949e', fontSize: '12px' }}>State</div>
                    <StatusIndicator type={stateType(instance.state)}>{text(instance.state)}</StatusIndicator>
                  </div>
                  <div>
                    <div style={{ color: '#8b949e', fontSize: '12px' }}>Instance type</div>
                    <div>{text(instance.type)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#8b949e', fontSize: '12px' }}>Public IPv4</div>
                    <div>{text(instance.publicIp)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#8b949e', fontSize: '12px' }}>Private IPv4</div>
                    <div>{text(instance.privateIp)}</div>
                  </div>
                  <div>
                    <div style={{ color: '#8b949e', fontSize: '12px' }}>Key pair</div>
                    <div>{text(instance.keyName)}</div>
                  </div>
                </div>

                <div style={{ borderTop: '1px solid #30363d', paddingTop: '12px' }}>
                  <div style={{ color: '#8b949e', fontSize: '12px', marginBottom: '6px' }}>SSH connection</div>
                  {sshCommand ? (
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '12px' }}>
                      <code
                        style={{
                          padding: '8px 10px',
                          background: '#0d1117',
                          border: '1px solid #30363d',
                          borderRadius: '4px',
                        }}
                      >
                        {sshCommand}
                      </code>
                      <CopyToClipboard copyButtonAriaLabel="Copy SSH command" textToCopy={sshCommand} />
                    </div>
                  ) : (
                    <div style={{ color: '#8b949e' }}>The instance has no address to connect to.</div>
                  )}
                </div>

                <div style={{ color: '#8b949e', fontSize: '13px', lineHeight: 1.5 }}>
                  The emulator keeps the instance record and its launch metadata; it does not run an SSH
                  daemon or a serial console for emulated instances. Use the details above as you would
                  with a real instance, or attach your own client integration.
                </div>
              </SpaceBetween>
            </div>
          )}

          {!instance && !error && (
            <div style={{ color: '#8b949e' }}>{loading ? 'Reading the instance…' : 'The instance could not be read.'}</div>
          )}

          <div style={{ color: '#8b949e', fontSize: '12px' }}>
            Region {region} · <a style={{ color: '#58a6ff' }} href={consoleUrl(`/ec2/instances?region=${region}`)}>Instances</a>
          </div>
        </SpaceBetween>
      </div>
    </div>
  )
}
