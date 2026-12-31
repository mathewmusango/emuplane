// Terminal rendering: apply the escape sequences and control bytes a terminal screen honours
// (carriage return, backspace, tab, erase), so text reads as it did on screen and the cursor has
// a position.
export function renderTerminal(raw) {
  const source = String(raw || '')
  const lines = [[]]
  let row = 0
  let col = 0

  for (let index = 0; index < source.length; index += 1) {
    const ch = source[index]
    if (ch === '\u001b') {
      const next = source[index + 1]
      if (next === '[') {
        let end = index + 2
        while (end < source.length) {
          const code = source.charCodeAt(end)
          if (code >= 0x40 && code <= 0x7e) break
          end += 1
        }
        const params = source.slice(index + 2, end)
        const final = source[end]
        applyCsi(final, params, lines, row, col)
        if (final === 'J' && /^(2|3)$/.test(params)) {
          row = 0
          col = 0
        }
        if (final === 'K' || final === 'J') {
          // erase keeps the cursor where it is
        }
        index = end
        continue
      }
      if (next === ']') {
        let end = index + 2
        while (end < source.length) {
          if (source[end] === '\u0007') break
          if (source[end] === '\u001b' && source[end + 1] === '\\') {
            end += 1
            break
          }
          end += 1
        }
        index = end
        continue
      }
      index += 1
      continue
    }
    if (ch === '\r') {
      col = 0
      continue
    }
    if (ch === '\n') {
      row += 1
      if (!lines[row]) lines[row] = []
      col = 0
      continue
    }
    if (ch === '\b') {
      col = Math.max(0, col - 1)
      continue
    }
    if (ch === '\t') {
      const stop = col + (8 - (col % 8))
      while (lines[row].length < stop) lines[row].push(' ')
      col = stop
      continue
    }
    const code = ch.codePointAt(0)
    if (code < 0x20 || code === 0x7f) continue
    const line = lines[row]
    while (line.length < col) line.push(' ')
    line[col] = ch
    col += 1
  }

  const text = lines
    .map((line, at) => {
      const joined = Array.from({ length: line.length }, (_, slot) => line[slot] ?? ' ').join('')
      return at === row ? joined : joined.replace(/\s+$/, '')
    })
    .join('\n')
  return { text, cursor: { row, col } }
}

// CSI sequences that change the screen; colour and cursor positioning do not alter plain text.
function applyCsi(final, params, lines, row, col) {
  const mode = Number(params || 0)
  if (final === 'K') {
    const line = lines[row]
    if (mode === 0) line.length = Math.min(line.length, col)
    else if (mode === 1) {
      while (line.length < col) line.push(' ')
      for (let slot = 0; slot <= col && slot < line.length; slot += 1) line[slot] = ' '
    } else if (mode === 2) line.length = 0
    return
  }
  if (final === 'J') {
    if (mode === 0) {
      lines[row].length = Math.min(lines[row].length, col)
      lines.length = row + 1
    } else if (mode === 1) {
      for (let before = 0; before < row; before += 1) lines[before] = []
      while (lines[row].length < col) lines[row].push(' ')
      for (let slot = 0; slot <= col && slot < lines[row].length; slot += 1) lines[row][slot] = ' '
    } else if (mode === 2 || mode === 3) {
      lines.length = 0
      lines.push([])
    }
  }
}
