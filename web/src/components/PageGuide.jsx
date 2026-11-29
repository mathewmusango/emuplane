// The documentation line at the top of every resource page: one guide, the same shape everywhere.

import Alert from '@cloudscape-design/components/alert'
import { useLocation } from 'react-router-dom'
import { guideFor } from '../guides'

export default function PageGuide() {
  const { pathname } = useLocation()
  const guide = guideFor(pathname)
  if (!guide) return null

  return (
    <div style={{ marginBottom: '16px' }}>
      <Alert type="info" header={`${guide.name} documentation`}>
        These pages manage {guide.name} through the gateway. The{' '}
        <a href={guide.consoleHref} target="_blank" rel="noreferrer">
          console guide
        </a>{' '}
        covers the common actions
        {guide.extra && (
          <>
            {' '}
            and{' '}
            <a href={guide.extra.href} target="_blank" rel="noreferrer">
              {guide.extra.label}
            </a>
          </>
        )}
        ; <a href={guide.coverageHref} target="_blank" rel="noreferrer">{guide.coverageLabel}</a>{' '}
        lists the operations each page reaches.
      </Alert>
    </div>
  )
}
