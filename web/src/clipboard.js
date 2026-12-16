export async function copyText(text) {
  if (!text) throw new Error('Nothing to copy')
  if (!navigator.clipboard) throw new Error('Clipboard is not available')
  await navigator.clipboard.writeText(text)
}
