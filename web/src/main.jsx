import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import '@cloudscape-design/global-styles/index.css'
import { I18nProvider } from '@cloudscape-design/components/i18n'
import enMessages from '@cloudscape-design/components/i18n/messages/all.en'
import App from './App'
import { SessionProvider } from './context'
import { CONSOLE_BASE } from './consoleUrl'
import { applyIconSize, applyTheme } from './prefs'
import { adoptTabHandoff } from './identityStore'
import './theme'
import './styles.css'

// A new tab (including right-click Open in new tab) must speak as this session from its first request.
adoptTabHandoff()

const storedTheme = localStorage.getItem('emuplane:theme') || 'system'
applyTheme(storedTheme)
applyIconSize(localStorage.getItem('emuplane:iconSize') || 'medium')
window
  .matchMedia?.('(prefers-color-scheme: dark)')
  .addEventListener?.('change', () => {
    const current = localStorage.getItem('emuplane:theme') || 'system'
    if (current === 'system') applyTheme('system')
  })

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <I18nProvider messages={[enMessages]}>
      <BrowserRouter basename={CONSOLE_BASE}>
        <SessionProvider>
          <App />
        </SessionProvider>
      </BrowserRouter>
    </I18nProvider>
  </React.StrictMode>,
)
