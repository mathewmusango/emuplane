// The topbar search: every service when the box opens, narrowed live by name or API key.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import TopBar from '../../web/src/components/TopBar'

const renderBar = (overrides = {}) => {
  const onPickService = vi.fn()
  const props = {
    me: { user: 'root', account: '123456789012' },
    account: '123456789012',
    accountName: 'acme',
    accountAlias: 'acme',
    regions: ['us-east-1'],
    region: 'us-east-1',
    onRegion: () => {},
    serviceNames: ['s3', 'cloudformation', 'logs', 'dynamodb'],
    servicesOpen: false,
    onToggleServices: () => {},
    onPickService,
    onNavigate: () => {},
    dark: false,
    onToggleTheme: () => {},
    ...overrides,
  }
  render(<TopBar {...props} />)
  return { onPickService, ...props }
}

describe('topbar search', () => {
  it('lists every service when the field opens, before anything is typed', () => {
    renderBar()
    const input = screen.getByRole('combobox', { name: 'Search services' })
    fireEvent.focus(input)

    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'CloudFormationcloudformation',
      'CloudWatch Logslogs',
      'DynamoDBdynamodb',
      'S3s3',
    ])
  })

  it('filters by service name and by API key, and names the query', () => {
    renderBar()
    const input = screen.getByRole('combobox', { name: 'Search services' })
    fireEvent.change(input, { target: { value: 'clo' } })

    expect(screen.getByText('"clo"')).toBeTruthy()
    expect(screen.getAllByRole('option')).toHaveLength(2)

    fireEvent.change(input, { target: { value: 'dynamo' } })
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'DynamoDBdynamodb',
    ])

    fireEvent.change(input, { target: { value: 'kms' } })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
    expect(screen.getByText('No matching services')).toBeTruthy()
  })

  it('moves the active row with the arrow keys and opens it on submit', () => {
    const { onPickService } = renderBar()
    const input = screen.getByRole('combobox', { name: 'Search services' })
    fireEvent.change(input, { target: { value: 'clo' } })
    fireEvent.keyDown(input, { key: 'ArrowDown' })
    fireEvent.keyDown(input, { key: 'ArrowDown' })

    const options = screen.getAllByRole('option')
    expect(options[1].getAttribute('aria-selected')).toBe('true')

    fireEvent.submit(input.closest('form'))
    expect(onPickService).toHaveBeenCalledWith('logs')
    expect(input.value).toBe('')
  })

  it('picks a row on click and closes on Escape', () => {
    const { onPickService } = renderBar()
    const input = screen.getByRole('combobox', { name: 'Search services' })
    fireEvent.focus(input)
    fireEvent.click(screen.getByRole('option', { name: /CloudFormation/ }))
    expect(onPickService).toHaveBeenCalledWith('cloudformation')

    fireEvent.focus(input)
    expect(screen.getAllByRole('option').length).toBeGreaterThan(0)
    fireEvent.keyDown(input, { key: 'Escape' })
    expect(screen.queryAllByRole('option')).toHaveLength(0)
  })

  it('focuses the field on Alt+S', () => {
    renderBar()
    const input = screen.getByRole('combobox', { name: 'Search services' })
    fireEvent.keyDown(document, { key: 's', altKey: true })
    expect(document.activeElement).toBe(input)
    expect(screen.getAllByRole('option')).toHaveLength(4)
  })

  it('shows the Services name beside the topbar grid', () => {
    renderBar()
    const button = screen.getByRole('button', { name: 'Services' })
    expect(button.textContent).toContain('Services')
  })
})
