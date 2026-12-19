import { useEffect, useRef, useState } from 'react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import Container from '@cloudscape-design/components/container'
import ContentLayout from '@cloudscape-design/components/content-layout'
import FormField from '@cloudscape-design/components/form-field'
import Header from '@cloudscape-design/components/header'
import Input from '@cloudscape-design/components/input'
import KeyValuePairs from '@cloudscape-design/components/key-value-pairs'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import StatusIndicator from '@cloudscape-design/components/status-indicator'
import { api } from '../api'
import { Shell } from '../components/Shell'
import { useCloudShell } from '../components/CloudShellProvider'
import { useSession } from '../context'

const keyData = (event) => {
  if (event.ctrlKey && event.key.length === 1) {
    const control = {
      c: '\u0003',
      d: '\u0004',
      l: '\u000c',
      u: '\u0015',
      z: '\u001a',
    }[event.key.toLowerCase()]
    return control || ''
  }
  if (event.metaKey || event.altKey) return ''
  if (event.key.length === 1) return event.key
  if (event.key === 'Enter') return '\r'
  if (event.key === 'Backspace') return '\u007f'
  if (event.key === 'Tab') return '\t'
  if (event.key === 'Escape') return '\u001b'
  if (event.key === 'ArrowUp') return '\u001b[A'
  if (event.key === 'ArrowDown') return '\u001b[B'
  if (event.key === 'ArrowRight') return '\u001b[C'
  if (event.key === 'ArrowLeft') return '\u001b[D'
  if (event.key === 'Delete') return '\u001b[3~'
  return ''
}

// A pasted newline has to reach the shell as Enter.
const sentText = (text) => String(text || '').replace(/\r?\n/g, '\r')

const copyText = async (text) => {
  const value = String(text || '')
  if (!value) return false
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value)
      return true
    }
  } catch {
    // fall through to the selection copy
  }
  try {
    const area = document.createElement('textarea')
    area.value = value
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    return ok
  } catch {
    return false
  }
}

export default function CloudShell() {
  const { account, region } = useSession()
  const shell = useCloudShell()
  const {
    session,
    output,
    status,
    error,
    minimized,
    setMinimized,
    open,
    startNew,
    end,
    send,
  } = shell || {}
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [downloadName, setDownloadName] = useState('')
  const terminalRef = useRef(null)
  const fileRef = useRef(null)

  useEffect(() => {
    if (!account) return
    open?.(account, region)
  }, [account, region, open])

  useEffect(() => {
    if (status === 'ready') terminalRef.current?.focus()
  }, [status])

  const selectedText = () => {
    const selection = window.getSelection?.()
    const text = selection ? String(selection.toString() || '') : ''
    return text || output || ''
  }

  const copyOutput = async () => {
    const ok = await copyText(selectedText())
    setNotice(ok ? 'Copied to the clipboard.' : 'Could not copy to the clipboard.')
  }

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard?.readText?.()
      if (text) send(sentText(text))
    } catch {
      setNotice('The browser did not allow reading the clipboard.')
    }
  }

  const onKeyDown = (event) => {
    if (status !== 'ready') return
    const key = String(event.key || '').toLowerCase()
    if ((event.ctrlKey && event.shiftKey && key === 'c') || (event.metaKey && !event.shiftKey && key === 'c')) {
      event.preventDefault()
      copyOutput()
      return
    }
    if ((event.ctrlKey || event.metaKey) && key === 'v') {
      event.preventDefault()
      pasteFromClipboard()
      return
    }
    if (event.shiftKey && event.key === 'Insert') {
      event.preventDefault()
      pasteFromClipboard()
      return
    }
    const data = keyData(event)
    if (!data) return
    event.preventDefault()
    send(data)
  }

  const onPaste = (event) => {
    if (status !== 'ready') return
    const text = event.clipboardData?.getData('text') || ''
    if (!text) return
    event.preventDefault()
    send(sentText(text))
  }

  const downloadTranscript = () => {
    if (!output) return
    if (typeof URL.createObjectURL !== 'function') {
      setNotice('This browser cannot download the transcript.')
      return
    }
    const blob = new Blob([output], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `cloudshell-${session?.id || 'session'}.txt`
    document.body.appendChild(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    setNotice('Transcript downloaded.')
  }

  const uploadFile = async (file) => {
    if (!file || !session) return
    setUploading(true)
    setNotice('')
    try {
      const answer = await api.cloudShellUpload({
        account: session.account,
        region: session.region,
        id: session.id,
        name: file.name,
        file,
      })
      setNotice(`Uploaded ${answer.name} (${answer.size} bytes) to ~.`)
    } catch (err) {
      setNotice(err.message)
    } finally {
      setUploading(false)
    }
  }

  const onFileChosen = (event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (file) uploadFile(file)
  }

  const downloadFile = () => {
    const name = downloadName.trim()
    if (!name || !session) return
    const link = document.createElement('a')
    link.href = api.cloudShellDownloadUrl({
      account: session.account,
      region: session.region,
      id: session.id,
      name,
    })
    link.download = name
    document.body.appendChild(link)
    link.click()
    link.remove()
    setDownloadOpen(false)
    setDownloadName('')
  }

  const indicator = {
    idle: { type: 'loading', text: 'Starting a session' },
    connecting: { type: 'loading', text: 'Starting a session' },
    ready: { type: 'success', text: 'Connected' },
    ended: { type: 'stopped', text: 'Session ended' },
    error: { type: 'error', text: 'Could not start' },
  }[status || 'idle']

  const terminal = (
    <>
      <SpaceBetween direction="horizontal" size="xs">
        <Button iconName="upload" loading={uploading} disabled={!session} onClick={() => fileRef.current?.click()}>
          Upload file
        </Button>
        <Button iconName="download" disabled={!session} onClick={() => setDownloadOpen(true)}>
          Download file
        </Button>
        <Button disabled={!output} onClick={downloadTranscript}>
          Download transcript
        </Button>
        <Button disabled={!output} onClick={copyOutput}>
          Copy
        </Button>
        <Button disabled={status !== 'ready'} onClick={pasteFromClipboard}>
          Paste
        </Button>
        <input
          ref={fileRef}
          type="file"
          aria-hidden="true"
          tabIndex={-1}
          style={{ display: 'none' }}
          onChange={onFileChosen}
        />
      </SpaceBetween>
      {notice && <Alert type="info" dismissible onDismiss={() => setNotice('')}>{notice}</Alert>}
      <div
        ref={terminalRef}
        className="cloudshell-terminal"
        role="textbox"
        aria-label="CloudShell terminal"
        aria-multiline="true"
        tabIndex={0}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onMouseDown={() => terminalRef.current?.focus()}
      >
        <pre className="cloudshell-terminal__output">{output || ' '}</pre>
      </div>
      <Box margin={{ top: 'xs' }} color="text-status-inactive" fontSize="body-s">
        Ctrl+Shift+C copies, Ctrl+V pastes, Ctrl+C interrupts. The session keeps running while you visit other pages.
      </Box>
    </>
  )

  return (
    <Shell
      activeHref="/shell"
      breadcrumbs={[{ text: 'CloudShell', href: '/shell' }]}
    >
      <ContentLayout
        header={
          <Header
            variant="h1"
            description="A terminal signed as the current account. Its AWS calls go through the gateway, so they appear in the Request inspector."
            actions={
              <SpaceBetween direction="horizontal" size="xs">
                <Button
                  iconName="refresh"
                  disabled={status === 'connecting'}
                  onClick={() => startNew?.(account, region)}
                >
                  New session
                </Button>
                <Button disabled={!session} onClick={() => setMinimized?.(true)}>
                  Minimize
                </Button>
                <Button disabled={!session} onClick={end}>
                  End session
                </Button>
              </SpaceBetween>
            }
          >
            CloudShell
          </Header>
        }
      >
        <SpaceBetween size="l">
          {error && <Alert type="error">{error}</Alert>}
          {session && (
            <KeyValuePairs
              columns={3}
              items={[
                { label: 'Account', value: session.account },
                { label: 'Region', value: session.region },
                { label: 'Gateway', value: session.endpoint },
              ]}
            />
          )}
          {session && minimized ? (
            <Container
              header={
                <Header variant="h2">CloudShell is minimized</Header>
              }
            >
              <SpaceBetween size="m">
                <Box>
                  The session stays connected while you browse other pages; use the bar at the bottom of the
                  console, or restore it here.
                </Box>
                <Button onClick={() => setMinimized?.(false)}>Restore</Button>
                <Box color="text-status-inactive" fontSize="body-s">
                  {session.account} · {session.region}
                </Box>
              </SpaceBetween>
            </Container>
          ) : (
            <Container
              header={
                <Header
                  variant="h2"
                  description="Credentials are short-lived (one hour) and live only inside this session. Click the terminal, then type."
                >
                  <SpaceBetween direction="horizontal" size="xs" alignItems="center">
                    <span>Terminal</span>
                    <StatusIndicator type={indicator.type}>{indicator.text}</StatusIndicator>
                  </SpaceBetween>
                </Header>
              }
            >
              {terminal}
            </Container>
          )}
          <Modal
            visible={downloadOpen}
            onDismiss={() => setDownloadOpen(false)}
            header="Download a file from CloudShell"
            footer={
              <Box float="right">
                <SpaceBetween direction="horizontal" size="xs">
                  <Button variant="link" onClick={() => setDownloadOpen(false)}>Cancel</Button>
                  <Button variant="primary" disabled={!downloadName.trim()} onClick={downloadFile}>Download</Button>
                </SpaceBetween>
              </Box>
            }
          >
            <FormField label="File name in the session home">
              <Input
                value={downloadName}
                placeholder="report.txt"
                onChange={({ detail }) => setDownloadName(detail.value)}
              />
            </FormField>
          </Modal>
        </SpaceBetween>
      </ContentLayout>
    </Shell>
  )
}
