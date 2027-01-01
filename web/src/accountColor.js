// The account colour palette, shared by the Account page and the top bar.

// The AWS console's account colours, in its order and with its names.
export const ACCOUNT_COLORS = [
  ['#d13212', 'Red'],
  ['#ff9900', 'Orange'],
  ['#f2cd54', 'Yellow'],
  ['#67a353', 'Green'],
  ['#00a1c9', 'Teal'],
  ['#4fc3f7', 'Light blue'],
  ['#1b4fd8', 'Dark blue'],
  ['#7d3ac1', 'Purple'],
  ['#e7157b', 'Pink'],
]

export const DEFAULT_ACCOUNT_COLOR = ACCOUNT_COLORS[0][0]

export const colorName = (hex) => {
  const found = ACCOUNT_COLORS.find(([value]) => value === hex)
  return found ? found[1] : hex || 'Red'
}
