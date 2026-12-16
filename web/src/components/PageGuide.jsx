// The documentation line at the top of every resource page: one guide, the same shape everywhere.

import Alert from '@cloudscape-design/components/alert'
import { useLocation } from 'react-router-dom'
import { guideFor } from '../guides'
import { useGlobalDocumentation, useResourceDocumentation } from '../prefs'

const serviceOf = (pathname) => String(pathname || '').split('/')[1] || ''

export default function PageGuide() {
  const { pathname } = useLocation()
  const guide = guideFor(pathname)
  // Named before the early return: the preferences are hooks, and every resource page has one.
  const { shown, setShown } = useResourceDocumentation(serviceOf(pathname))
  const { shown: globallyShown } = useGlobalDocumentation()
  if (!guide || !globallyShown || !shown) return null

  return (
    <div className="page-guide">
      <Alert
        type="info"
        header={`${guide.name} documentation`}
        dismissible
        dismissAriaLabel={`Hide ${guide.name} documentation`}
        onDismiss={() => setShown(false)}
      >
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
