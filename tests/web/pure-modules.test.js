import { beforeEach, describe, expect, it } from 'vitest'
import {
  enableMultiSession,
  forget,
  forgetIdentity,
  multiSessionEnabled,
  readIdentities,
  remember,
} from '../../web/src/identityStore'
import { mergePreferences } from '../../web/src/prefs'
import { SERVICE_ROUTES, serviceHref } from '../../web/src/serviceRoutes'
import { UNSUPPORTED, supports } from '../../web/src/emulatorSupport'

const identity = (name) => ({
  token: `token-${name}`,
  user: name,
  alias: name,
  account: '111111111111',
  role: 'root',
})

beforeEach(() => localStorage.clear())

describe('identityStore', () => {
  it('keeps identities only while multi-session is enabled', () => {
    expect(multiSessionEnabled()).toBe(false)
    remember(identity('root'))
    expect(readIdentities()).toEqual([])

    enableMultiSession(true)
    expect(multiSessionEnabled()).toBe(true)
    remember(identity('root'))
    expect(readIdentities()).toHaveLength(1)

    enableMultiSession(false)
    expect(multiSessionEnabled()).toBe(false)
    expect(readIdentities()).toEqual([])
  })

  it('replaces an existing user, caps the list at eight, and forgets by token or identity', () => {
    enableMultiSession(true)
    for (let index = 0; index < 9; index += 1) remember(identity(`user${index}`))
    expect(readIdentities()).toHaveLength(8)
    expect(readIdentities()[0].user).toBe('user8')

    remember({ ...identity('user8'), token: 'fresh' })
    expect(readIdentities()).toHaveLength(8)
    expect(readIdentities()[0].token).toBe('fresh')

    forget('fresh')
    expect(readIdentities()).toHaveLength(7)
    forgetIdentity('user7', '111111111111')
    expect(readIdentities().map((item) => item.user)).not.toContain('user7')
  })

  it('ignores a corrupt stored list', () => {
    enableMultiSession(true)
    localStorage.setItem('emuplane:identities', '{"not":"a list"}')
    expect(readIdentities()).toEqual([])
    localStorage.setItem('emuplane:identities', 'not json')
    expect(readIdentities()).toEqual([])
    localStorage.setItem('emuplane:identities', JSON.stringify([{ user: 'no-token' }]))
    expect(readIdentities()).toEqual([])
  })
})

describe('mergePreferences', () => {
  const defaults = { pageSize: 25, density: 'comfortable' }

  it('returns the defaults when nothing usable is stored', () => {
    expect(mergePreferences(null, defaults)).toBe(defaults)
    expect(mergePreferences('nope', defaults)).toBe(defaults)
  })

  it('keeps stored settings over the defaults and fills the missing ones', () => {
    const merged = mergePreferences({ pageSize: 50 }, defaults)
    expect(merged.pageSize).toBe(50)
    expect(merged.density).toBe('comfortable')
  })

  it('keeps known columns in stored order, drops unknown ones, defaults visible and appends new ones', () => {
    const merged = mergePreferences(
      {
        contentDisplay: [
          { id: 'removed', visible: true },
          { id: 'arn' },
          { id: 'id', visible: false },
        ],
      },
      {
        contentDisplay: [
          { id: 'id', visible: true },
          { id: 'arn', visible: true },
          { id: 'created', visible: false },
        ],
      },
    )
    expect(merged.contentDisplay).toEqual([
      { id: 'arn', visible: true },
      { id: 'id', visible: false },
      { id: 'created', visible: false },
    ])
  })

  it('treats a non-array stored contentDisplay as empty', () => {
    const merged = mergePreferences(
      { contentDisplay: 'broken' },
      { contentDisplay: [{ id: 'id', visible: true }] },
    )
    expect(merged.contentDisplay).toEqual([{ id: 'id', visible: true }])
  })
})

describe('serviceRoutes', () => {
  it('maps catalogued services to their pages and falls back to /<service>/home', () => {
    expect(SERVICE_ROUTES.iam).toBe('/iam/dashboard')
    expect(serviceHref('s3tables')).toBe('/s3/table-buckets')
    expect(serviceHref('s3files')).toBe('/s3/files')
    expect(serviceHref('iam')).toBe('/iam/dashboard')
    expect(serviceHref('ecr')).toBe('/ecr/home')
    expect(serviceHref('s3')).toBe('/s3/home')
    expect(serviceHref('sqs')).toBe('/sqs/home')
  })
})

describe('emulatorSupport', () => {
  it('hides a surface the emulator cannot back and shows every other one', () => {
    expect(supports('cloudwatch:query-studio')).toBe(false)
    expect(supports('cloudwatch:log-analytics')).toBe(true)
    expect(supports(undefined)).toBe(true)
    for (const surface of UNSUPPORTED) expect(supports(surface)).toBe(false)
  })
})
