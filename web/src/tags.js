// Tags are edited as key/value rows: Add tag appends a row and one save sends every row.

export const emptyTagRows = () => [{ key: '', value: '' }]

export const tagRowsFromList = (list = []) =>
  list.length
    ? list.map((tag) => ({
        key: String(tag.key ?? tag.Key ?? ''),
        value: String(tag.value ?? tag.Value ?? ''),
      }))
    : emptyTagRows()

export const tagRowsFromObject = (object = {}) => {
  const rows = Object.entries(object || {}).map(([key, value]) => ({
    key: String(key),
    value: String(value ?? ''),
  }))
  return rows.length ? rows : emptyTagRows()
}

export const filledTagRows = (rows = []) =>
  rows
    .map((row) => ({ key: String(row.key || '').trim(), value: String(row.value ?? '') }))
    .filter((row) => row.key)

export const tagRowsToText = (rows) =>
  filledTagRows(rows)
    .map(({ key, value }) => `${key}=${value}`)
    .join(', ')

export const tagRowsToObject = (rows) =>
  Object.fromEntries(filledTagRows(rows).map(({ key, value }) => [key, value]))

export const tagRowsToAws = (rows) =>
  filledTagRows(rows).map(({ key, value }) => ({ Key: key, Value: value }))
