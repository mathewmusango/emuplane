// Standalone instance connection page: opened in a new tab, without the console shell.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import Button from '@cloudscape-design/components/button'
import CopyToClipboard from '@cloudscape-design/components/copy-to-clipboard'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { api } from '../api'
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

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export function EC2Connect() {
  const { id: rawId } = useParams()
  const id = decodeURIComponent(rawId || '')
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { account, region: sessionRegion } = useSession()
  const region = params.get('region') || sessionRegion
  const [instance, setInstance] = useState(null)
  const [managed, setManaged] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [lines, setLines] = useState([])
  const [command, setCommand] = useState('')
  const [running, setRunning] = useState(false)
  const outputRef = useRef(null)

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
      const ssm = await api.exec(
        { account, region, service: 'ssm', operation: 'describe-instance-information', params: {} },
        { keepErrors: true },
      )
      if (ssm?.ok) {
        try {
          const data = JSON.parse(ssm.body || '{}')
          setManaged((data.InstanceInformationList || []).some((entry) => entry.InstanceId === id))
        } catch {
          setManaged(false)
        }
      } else {
        setManaged(false)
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

  useEffect(() => {
    if (outputRef.current) outputRef.current.scrollTop = outputRef.current.scrollHeight
  }, [lines])

  const run = async () => {
    const entry = command.trim()
    if (!entry || running) return
    setCommand('')
    setLines((all) => [...all, { kind: 'command', text: entry }])
    setRunning(true)
    try {
      const sent = await api.exec(
        {
          account,
          region,
          service: 'ssm',
          operation: 'send-command',
          params: { InstanceIds: id, Commands: entry },
        },
        { keepErrors: true },
      )
      if (!sent?.ok) throw new Error(sent?.error || 'SSM SendCommand failed')
      const commandId = JSON.parse(sent.body || '{}')?.Command?.CommandId
      if (!commandId) throw new Error('SSM returned no command ID')
      let invocation = null
      for (let attempt = 0; attempt < 80; attempt += 1) {
        await sleep(150)
        const polled = await api.exec(
          {
            account,
            region,
            service: 'ssm',
            operation: 'get-command-invocation',
            params: { CommandId: commandId, InstanceId: id },
          },
          { keepErrors: true },
        )
        if (!polled?.ok) continue
        const data = JSON.parse(polled.body || '{}')
        if (['Pending', 'InProgress', 'Delayed'].includes(data.Status)) continue
        invocation = data
        break
      }
      if (!invocation) throw new Error('The command did not finish in time.')
      const out = invocation.StandardOutputContent || ''
      const err = invocation.StandardErrorContent || ''
      if (out) setLines((all) => [...all, { kind: 'output', text: out.replace(/\n$/, '') }])
      if (err) setLines((all) => [...all, { kind: 'error', text: err.replace(/\n$/, '') }])
      if (!out && !err) {
        setLines((all) => [...all, { kind: 'output', text: '(no output)' }])
      }
      if (Number(invocation.ResponseCode) !== 0) {
        setLines((all) => [...all, { kind: 'error', text: `exit code ${invocation.ResponseCode}` }])
      }
    } catch (err) {
      setLines((all) => [...all, { kind: 'error', text: err.message }])
    } finally {
      setRunning(false)
    }
  }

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

                {managed ? (
                  <div style={{ borderTop: '1px solid #30363d', paddingTop: '12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                      <div style={{ color: '#8b949e', fontSize: '12px' }}>
                        Browser shell · SSM Run Command
                      </div>
                      <Button
                        onClick={() => setLines([])}
                        disabled={running || lines.length === 0}
                      >
                        Clear
                      </Button>
                    </div>
                    <div
                      ref={outputRef}
                      style={{
                        maxHeight: '340px',
                        overflowY: 'auto',
                        padding: '12px',
                        background: '#0d1117',
                        border: '1px solid #30363d',
                        borderRadius: '4px',
                        whiteSpace: 'pre-wrap',
                        fontSize: '13px',
                        lineHeight: 1.45,
                      }}
                    >
                      {lines.length === 0 && (
                        <div style={{ color: '#8b949e' }}>
                          Connected to the instance box with SSM Run Command. Each command runs in a fresh
                          non-interactive shell. Try <code>uname -a</code> or <code>ls /</code>.
                        </div>
                      )}
                      {lines.map((line, index) => (
                        <div
                          key={index}
                          style={{
                            color: line.kind === 'error' ? '#ff7b72' : line.kind === 'command' ? '#79c0ff' : '#e6edf3',
                            marginBottom: '4px',
                          }}
                        >
                          {line.kind === 'command' ? `$ ${line.text}` : line.text}
                        </div>
                      ))}
                      {running && <div style={{ color: '#8b949e' }}>Running…</div>}
                    </div>
                    <form
                      onSubmit={(event) => {
                        event.preventDefault()
                        run()
                      }}
                      style={{ display: 'flex', gap: '8px', marginTop: '8px' }}
                    >
                      <input
                        value={command}
                        onChange={(event) => setCommand(event.target.value)}
                        placeholder="Type a command and press Enter"
                        aria-label="Instance command"
                        disabled={running}
                        style={{
                          flex: 1,
                          padding: '8px 10px',
                          background: '#0d1117',
                          color: '#e6edf3',
                          border: '1px solid #30363d',
                          borderRadius: '4px',
                          fontFamily: 'inherit',
                        }}
                      />
                      <Button variant="primary" loading={running} disabled={!command.trim() || running}>
                        Run
                      </Button>
                    </form>
                  </div>
                ) : (
                  <div style={{ borderTop: '1px solid #30363d', paddingTop: '12px', color: '#8b949e', fontSize: '13px' }}>
                    No browser shell is available for this instance. The emulated instance is metadata-only:
                    MiniStack has no guest OS or SSH server behind it. A browser shell (SSM Run Command) is
                    available when an instance runs from an AMI registered with a container image reference.
                    <div style={{ marginTop: '8px' }}>
                      Public and private addresses on emulated instances are placeholders, not routed endpoints
                      reachable from outside this deployment.
                    </div>
                  </div>
                )}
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
