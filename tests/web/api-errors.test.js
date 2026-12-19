// The two failures a reader must be able to tell apart: the control is gone, or the emulator behind it is.

import { describe, expect, it, vi } from 'vitest'
import { api } from '../../web/src/api'

describe('api errors', () => {
  it('says the control plane is unreachable when the request never lands', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    await expect(api.meta()).rejects.toThrow(/cannot reach its control plane/)
  })

  it("keeps the control's own sentence when the emulator is the one missing", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 503,
        text: async () =>
          JSON.stringify({
            error: 'the emulator is not answering, so there is nothing to read from it',
            code: 'emulator_unreachable',
          }),
      })),
    )
    await expect(api.browse('111111111111', 'us-east-1', 's3')).rejects.toMatchObject({
      message: expect.stringMatching(/emulator is not answering/),
      code: 'emulator_unreachable',
      status: 503,
    })
  })

  it('includes the request id from the response in the error message', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 503,
        headers: new Headers({ 'x-amzn-requestid': 'req-12345' }),
        text: async () => JSON.stringify({ error: 'upstream unavailable' }),
      })),
    )
    await expect(api.browse('111111111111', 'us-east-1', 's3')).rejects.toThrow(
      /request ID: req-12345/,
    )
  })
})
