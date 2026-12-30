// The shared text field: a plain Input unless the field's label names a resource kind,
// then an autosuggest of the account's values that still accepts free text.

import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import FormField from '@cloudscape-design/components/form-field'
import Input from '../../web/src/components/SuggestionInput'
import { optionsFor, resolveSource } from '../../web/src/suggestions'
import { installFetch, renderAt } from './fixtures'

function Probe({ label }) {
  const [value, setValue] = useState('')
  return (
    <FormField label={label}>
      <Input value={value} onChange={({ detail }) => setValue(detail.value)} />
    </FormField>
  )
}

describe('suggestions', () => {
  it('resolves a label to the resource kind it names', () => {
    expect(resolveSource('vpc', 'VPC ID')?.id).toBe('vpc')
    expect(resolveSource('vpc', 'Security group IDs')?.id).toBe('security-group')
    expect(resolveSource('lambda', 'Role ARN')?.id).toBe('iam-role-arn')
    expect(resolveSource('ec2', 'Instance type')).toBeNull()
    expect(resolveSource('ec2', 'CidrBlock')).toBeNull()
  })

  it('suggests the declared stack sets in a CloudFormation stack set field', () => {
    const source = resolveSource('cloudformation', 'Stack set name')
    expect(source?.id).toBe('cloudformation-stack-set')
    const options = optionsFor(
      [
        { name: 'ops-set', kind: 'stack set', detail: {} },
        { name: 'ops-stack', kind: 'stack', detail: {} },
      ],
      source,
    )
    expect(options).toEqual([{ value: 'ops-set', label: 'ops-set' }])
    expect(resolveSource('ec2', 'Stack set name')).toBeNull()
    expect(resolveSource('cloudformation', 'Stack name')).toBeNull()
  })

  it('filters browse rows by kind and picks the field value', () => {
    const source = resolveSource('ec2', 'VPC ID')
    const options = optionsFor(
      [
        { name: 'vpc-1', kind: 'vpc', detail: { cidr: '10.0.0.0/16' } },
        { name: 'web', kind: 'security group', detail: { id: 'sg-1' } },
      ],
      source,
    )
    expect(options).toEqual([{ value: 'vpc-1', label: 'vpc-1', description: '10.0.0.0/16' }])
  })

  it('offers the account values for a VPC field while keeping free text', async () => {
    installFetch()
    renderAt(<Probe label="VPC ID" />, ['/vpc/vpcs?region=us-east-1'])
    const input = await screen.findByLabelText('VPC ID')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'vpc-0' } })
    expect(await screen.findByTitle('vpc-0123456789abcdef0')).toBeTruthy()
  })

  it('leaves a field with no resource kind as a plain textbox', async () => {
    installFetch()
    renderAt(<Probe label="CidrBlock" />, ['/vpc/vpcs?region=us-east-1'])
    const input = await screen.findByLabelText('CidrBlock')
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: '10.0.0.0/16' } })
    expect(screen.queryByText('vpc-0123456789abcdef0')).toBeNull()
  })
})
