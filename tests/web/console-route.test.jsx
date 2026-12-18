import { beforeEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from '../../web/src/App'
import { SessionProvider } from '../../web/src/context'
import { consoleBase } from '../../web/src/consoleUrl'
import { installFetch } from './fixtures'

beforeEach(installFetch)

const renderAtBase = (entry) =>
  render(
    <MemoryRouter initialEntries={[entry]} basename={consoleBase('/console/')}>
      <SessionProvider>
        <App />
      </SessionProvider>
    </MemoryRouter>,
  )

describe('the console prefix', () => {
  it('is the base without its trailing slash', () => {
    expect(consoleBase('/console/')).toBe('/console')
    expect(consoleBase('/')).toBe('')
  })

  it.each(['/console', '/console/'])('renders the dashboard at %s', async (entry) => {
    renderAtBase(entry)
    expect(await screen.findByText(/Emuplane is the control plane/)).toBeTruthy()
  })

  it('renders a page one level down', async () => {
    renderAtBase('/console/about')
    expect(await screen.findByText(/private, prod-shaped emulator/)).toBeTruthy()
  })

  it('keeps the footer request inspector entry under the console prefix', async () => {
    installFetch({ '/api/traffic': { entries: [], latest: 0, capacity: 500, buffered: 0 } })
    const user = userEvent.setup()
    renderAtBase('/console/')
    const link = await screen.findByRole('link', { name: 'Request inspector' })
    expect(link.getAttribute('href')).toBe('/console/traffic')
    await user.click(link)
    expect(await screen.findByRole('heading', { name: 'Request inspector' })).toBeTruthy()
  })
})
