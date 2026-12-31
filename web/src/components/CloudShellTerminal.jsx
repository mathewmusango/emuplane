import { useEffect, useRef, useState } from 'react'
import Alert from '@cloudscape-design/components/alert'
import Box from '@cloudscape-design/components/box'
import Button from '@cloudscape-design/components/button'
import FormField from '@cloudscape-design/components/form-field'
import Input from '@cloudscape-design/components/input'
import Modal from '@cloudscape-design/components/modal'
import SpaceBetween from '@cloudscape-design/components/space-between'
import { api } from '../api'
import { useCloudShell } from './CloudShellProvider'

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

export default function CloudShellTerminal() {
  const shell = useCloudShell()
  const { session, output, cursor, status, send } = shell || {}
  const [notice, setNotice] = useState('')
  const [uploading, setUploading] = useState(false)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [downloadName, setDownloadName] = useState('')
  const terminalRef = useRef(null)
  const fileRef = useRef(null)

  useEffect(() => {
    if (status === 'ready') terminalRef.current?.focus({ preventScroll: true })
  }, [status])

  useEffect(() => {
    const node = terminalRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [output])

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

  const lines = String(output || '').split('\n')
  const cursorRow = Math.max(0, Math.min(cursor?.row ?? lines.length - 1, lines.length - 1))
  const cursorLine = lines[cursorRow] || ''
  const cursorCol = Math.max(0, Math.min(cursor?.col ?? cursorLine.length, cursorLine.length))
  const before = lines.slice(0, cursorRow).join('\n')
  const left = cursorLine.slice(0, cursorCol)
  const right = cursorLine.slice(cursorCol)

  return (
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
        <Button
          iconName="copy"
          ariaLabel="Copy"
          disabled={!output}
          onClick={copyOutput}
        />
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
      >
        <pre className="cloudshell-terminal__output">
          {before ? `${before}\n` : ''}
          {left}
          <span className="cloudshell-cursor" aria-hidden="true">
            {right ? right[0] : ' '}
          </span>
          {right ? right.slice(1) : ''}
        </pre>
      </div>
      <Box margin={{ top: 'xs' }} color="text-status-inactive" fontSize="body-s">
        Ctrl+Shift+C copies, Ctrl+V pastes, Ctrl+C interrupts. The session keeps running while you visit other pages.
      </Box>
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
    </>
  )
}
