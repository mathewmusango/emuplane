// The terminal renderer: carriage return, backspace and control bytes behave as on screen.

import { describe, expect, it } from 'vitest'
import { renderTerminal } from '../../web/src/terminal'

describe('renderTerminal', () => {
  it('tracks the cursor and overwrites on a carriage return', () => {
    const { text, cursor } = renderTerminal('$ ls\r$ la')
    expect(text).toBe('$ la')
    expect(cursor).toEqual({ row: 0, col: 4 })
  })

  it('erases with a backspace, the way a tty echoes a delete', () => {
    // Bash echoes DEL as backspace-space-backspace.
    const { text, cursor } = renderTerminal('abc\b \b')
    expect(text).toBe('ab ')
    expect(cursor).toEqual({ row: 0, col: 2 })
  })

  it('erases to the end of the line on the tty erase echo (ESC[J)', () => {
    // The pty echoes a delete as backspace then erase-to-end-of-line.
    const { text, cursor } = renderTerminal('echo abc\b\u001b[J')
    expect(text).toBe('echo ab')
    expect(cursor).toEqual({ row: 0, col: 7 })
  })

  it('strips escape sequences and stray control bytes', () => {
    const { text } = renderTerminal('\u001b[31mred\u001b[0m\u0007\u007f ok')
    expect(text).toBe('red ok')
  })

  it('starts a new line on a newline and expands tabs', () => {
    const { text, cursor } = renderTerminal('a\n\tb')
    expect(text).toBe('a\n        b')
    expect(cursor).toEqual({ row: 1, col: 9 })
  })
})
