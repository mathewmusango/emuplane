// The guide line: every resource page shows where its documentation lives.

import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import PageGuide from '../../web/src/components/PageGuide'
import { guideFor } from '../../web/src/guides'

describe('the guide on a resource page', () => {
  beforeEach(() => localStorage.clear())
  it('renders above the page for a resource path', () => {
    render(
      <MemoryRouter initialEntries={['/ecr/home']}>
        <Routes>
          <Route path="/ecr/home" element={<PageGuide />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.getByText('ECR documentation')).toBeTruthy()
    expect(screen.getByText('pushing to the registry')).toBeTruthy()
    expect(screen.getByText('ECR coverage')).toBeTruthy()
  })
  it('can be dismissed, and the choice is kept for that service', () => {
    render(
      <MemoryRouter initialEntries={['/ecr/home']}>
        <Routes>
          <Route path="/ecr/home" element={<PageGuide />} />
        </Routes>
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Hide ECR documentation' }))
    expect(screen.queryByText('ECR documentation')).toBeNull()
    expect(localStorage.getItem('emuplane:documentation:ecr')).toBe('off')
  })
  it('hides every guide when service documentation is disabled globally', () => {
    localStorage.setItem('emuplane:documentation:global', 'off')
    render(
      <MemoryRouter initialEntries={['/ecr/home']}>
        <Routes>
          <Route path="/ecr/home" element={<PageGuide />} />
        </Routes>
      </MemoryRouter>,
    )
    expect(screen.queryByText('ECR documentation')).toBeNull()
  })

  it('names the service and both documents', () => {
    const guide = guideFor('/ecr/home')
    expect(guide.name).toBe('ECR')
    expect(guide.consoleHref).toContain('/getting-started/console/')
    expect(guide.consoleHref).toContain('#ecr')
    expect(guide.extra.label).toBe('pushing to the registry')
    expect(guide.coverageHref).toContain('/reference/ecr-coverage/')
  })

  it('follows the path into a child page', () => {
    const guide = guideFor('/s3/buckets/team-bucket')
    expect(guide.name).toBe('S3')
    expect(guide.extra.label).toBe('the S3 guide')
    expect(guide.coverageHref).toContain('/reference/s3-coverage/')
  })

  it('links the IAM pages to the IAM guide', () => {
    const guide = guideFor('/iam/users/mpeter')
    expect(guide.name).toBe('IAM')
    expect(guide.consoleHref).toContain('#iam')
    expect(guide.extra.label).toBe('the IAM guide')
    expect(guide.extra.href).toContain('/guides/iam')
    expect(guide.coverageHref).toContain('/reference/iam-coverage/')
  })

  it('falls back to the coverage map where a service has no page of its own', () => {
    const guide = guideFor('/dynamodb/home')
    expect(guide.name).toBe('DynamoDB')
    expect(guide.coverageHref).toContain('/reference/dynamodb-coverage/')
  })

  it('links the CloudWatch pages to their guide and coverage page', () => {
    const guide = guideFor('/cloudwatch/log-groups')
    expect(guide.name).toBe('CloudWatch')
    expect(guide.consoleHref).toContain('#cloudwatch')
    expect(guide.coverageHref).toContain('/reference/logs-coverage/')
  })

  it('links the CloudWatch Metrics pages to their guide and coverage page', () => {
    const guide = guideFor('/monitoring/home')
    expect(guide.name).toBe('CloudWatch Metrics')
    expect(guide.consoleHref).toContain('#cloudwatch')
    expect(guide.coverageHref).toContain('/reference/cloudwatch-metrics-coverage/')
  })

  it('answers nothing outside a resource page', () => {
    expect(guideFor('/')).toBe(null)
    expect(guideFor('/about')).toBe(null)
    expect(guideFor('/services')).toBe(null)
  })
})
