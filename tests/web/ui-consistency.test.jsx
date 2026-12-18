// Shared console UI elements: the policy module/editor/table, resource pickers and table layout wrapper.

import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import Resources from '../../web/src/pages/Resources'
import {
  PolicyEditor,
  PolicyStatements,
  PolicyView,
} from '../../web/src/components/PolicyEditor'
import {
  ResourceArnPicker,
  busOptions,
  functionOptions,
  queueOptions,
  streamOptions,
  topicOptions,
} from '../../web/src/components/ResourcePicker'
import TableScroll from '../../web/src/components/TableScroll'
import {
  policyCondition,
  policyProblem,
  policyStatements,
  policyValue,
  prettyDocument,
} from '../../web/src/policy'
import { installFetch, renderAt } from './fixtures'

const DOC = JSON.stringify({
  Version: '2012-10-17',
  Statement: [
    {
      Sid: 'allow-read',
      Effect: 'Allow',
      Principal: { Service: 'lambda.amazonaws.com' },
      Action: ['s3:GetObject'],
      Resource: '*',
      Condition: { StringEquals: { 'aws:SourceAccount': '111111111111' } },
    },
  ],
})

describe('shared policy helpers', () => {
  it('parses, formats and validates one policy document shape', () => {
    expect(policyStatements(DOC)).toHaveLength(1)
    expect(policyStatements('not json')).toEqual([])
    expect(policyValue({ AWS: ['a', 'b'] })).toBe('AWS: a, b')
    expect(policyCondition({ StringEquals: { Team: 'ops' } })).toBe('StringEquals Team: ops')
    expect(policyProblem('')).toBe('Enter a policy document.')
    expect(policyProblem('{bad')).toMatch(/^Invalid JSON/)
    expect(policyProblem('[]')).toBe('A policy document is a JSON object.')
    expect(policyProblem('{"Version":"2012-10-17"}')).toBe(
      'A policy document needs a Statement.',
    )
    expect(policyProblem(DOC)).toBe('')
    expect(prettyDocument('{"a":1}')).toBe('{\n  "a": 1\n}')
    expect(prettyDocument('not json')).toBe('not json')
  })
})

describe('PolicyEditor and PolicyStatements', () => {
  it('validates JSON and edits the document', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    const { rerender } = render(
      <PolicyEditor value="{bad" onChange={onChange} label="Policy document" />,
    )
    expect(screen.getByText(/Invalid JSON/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Form builder' }).disabled).toBe(true)

    rerender(<PolicyEditor value={DOC} onChange={onChange} label="Policy document" />)
    const editor = screen.getByRole('textbox', { name: 'Policy document' })
    fireEvent.change(editor, {
      target: { value: '{"Version":"2012-10-17","Statement":[]}' },
    })
    expect(onChange).toHaveBeenLastCalledWith('{"Version":"2012-10-17","Statement":[]}')

    await user.click(screen.getByRole('button', { name: 'Form builder' }))
    expect(await screen.findByText('Statement 1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add statement' }))
    expect(onChange).toHaveBeenCalled()
  })

  it('renders the shared statement table with an optional action', async () => {
    const onRemove = vi.fn()
    const user = userEvent.setup()
    render(
      <PolicyStatements
        statements={policyStatements(DOC)}
        actions={(row) => (
          <button type="button" onClick={() => onRemove(row.Sid)}>
            Remove
          </button>
        )}
      />,
    )
    expect(screen.getByText('allow-read')).toBeTruthy()
    expect(screen.getByText('Service: lambda.amazonaws.com')).toBeTruthy()
    expect(screen.getByText('s3:GetObject')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    expect(onRemove).toHaveBeenCalledWith('allow-read')
  })

  it('renders a read-only policy view', () => {
    render(<PolicyView value={DOC} label="Policy document" />)
    expect(screen.getByRole('textbox', { name: 'Policy document' }).readOnly).toBe(true)
  })
})

describe('resource pickers', () => {
  const rows = [
    { name: 'ops-queue', kind: 'queue', detail: { arn: 'arn:aws:sqs:us-east-1:111:ops-queue' } },
    { name: 'ops-topic', kind: 'topic', detail: { arn: 'arn:aws:sns:us-east-1:111:ops-topic' } },
    { name: 'metrics-writer', kind: 'function', detail: { arn: 'arn:aws:lambda:us-east-1:111:function:metrics-writer' } },
    { name: 'ops-stream', kind: 'stream', detail: { arn: 'arn:aws:kinesis:us-east-1:111:stream/ops-stream' } },
    { name: 'ops-bus', kind: 'event bus', detail: { arn: 'arn:aws:events:us-east-1:111:event-bus/ops-bus' } },
  ]

  it('builds ARN options from browse rows', () => {
    expect(queueOptions(rows)[0]).toMatchObject({
      label: 'ops-queue',
      value: 'arn:aws:sqs:us-east-1:111:ops-queue',
    })
    expect(topicOptions(rows)[0].value).toContain(':ops-topic')
    expect(functionOptions(rows)[0].value).toContain(':function:metrics-writer')
    expect(streamOptions(rows)[0].value).toContain(':stream/ops-stream')
    expect(busOptions(rows)[0].value).toContain(':event-bus/ops-bus')
    expect(queueOptions([{ name: 'legacy', kind: 'queue', detail: {} }])[0].value).toBe('legacy')
  })

  it('accepts a typed ARN and offers the account resources', async () => {
    const user = userEvent.setup()
    const seen = []
    function Picked() {
      const [value, setValue] = useState('')
      return (
        <ResourceArnPicker
          label="Event source ARN"
          value={value}
          onChange={(next) => {
            seen.push(next)
            setValue(next)
          }}
          options={queueOptions(rows)}
          placeholder="Choose an SQS queue"
        />
      )
    }
    render(<Picked />)
    const input = screen.getByRole('textbox', { name: 'Event source ARN' })
    await user.click(screen.getByRole('button', { name: /Event source ARN/ }))
    await user.click(await screen.findByRole('option', { name: /ops-queue/ }))
    expect(input.value).toBe('arn:aws:sqs:us-east-1:111:ops-queue')

    await user.clear(input)
    await user.type(input, 'arn:aws:sqs:us-east-1:111:typed')
    expect(input.value).toBe('arn:aws:sqs:us-east-1:111:typed')
    expect(seen.at(-1)).toBe('arn:aws:sqs:us-east-1:111:typed')
  })
})

describe('table layout', () => {
  it('wraps a table in a horizontal scroll region', () => {
    render(
      <TableScroll minWidth={900} label="Triggers">
        <div>table body</div>
      </TableScroll>,
    )
    const region = screen.getByRole('region', { name: 'Triggers' })
    expect(region.className).toContain('table-scroll')
    expect(region.style.getPropertyValue('--table-min-width')).toBe('900px')
  })

  it('labels the collection filter input', async () => {
    installFetch()
    renderAt(<Resources />)
    const filter = await screen.findByLabelText('Find buckets by name')
    expect(filter).toBeTruthy()
  })
})
