// The console theme is applied through Cloudscape's token API; this keeps a typo in a token name
// from shipping silently (the runtime rejects unknown tokens) and checks both modes are generated.

import { describe, expect, it } from 'vitest'

describe('console theme', () => {
  it('applies the token override for light and dark', async () => {
    await import('../../web/src/theme')
    const css = Array.from(document.querySelectorAll('style'))
      .map((style) => style.textContent)
      .join('\n')
    expect(css).toContain('.awsui-dark-mode')
    expect(css.toLowerCase()).toContain('#ff8a1f')
  })
})
