// The gateway address the deployment reports, and the public URL forms it serves.
export const gatewayBase = (meta) => {
  try {
    const url = new URL(meta?.gateway || '')
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`
  } catch {
    return ''
  }
}

export const executeApiUrl = (meta, apiId, stage) => {
  const base = gatewayBase(meta)
  if (!base || !apiId) return ''
  const url = `${base}/_aws/execute-api/${apiId}`
  return stage && stage !== '$default' ? `${url}/${stage}` : url
}

export const lambdaFunctionUrl = (meta, value) => {
  const base = gatewayBase(meta)
  const match = /^https?:\/\/([a-z0-9-]+)\.lambda-url\./i.exec(String(value || ''))
  if (!base || !match) return value
  return `${base}/_aws/lambda-url/${match[1]}/`
}

export const cloudFrontViewerUrl = (meta, domainName) => {
  const base = gatewayBase(meta)
  const match = /^([a-z0-9]+)\.cloudfront\./i.exec(String(domainName || ''))
  if (!base || !match) return ''
  return `${base}/_emuplane/cloudfront/${match[1]}/`
}
