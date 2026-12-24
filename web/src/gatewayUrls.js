// The gateway address the deployment reports, and the public URL forms it serves.
// Gateway paths are `/_emuplane/<service>/...`; AWS resource paths stay as AWS shapes them.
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
  const url = `${base}/_emuplane/execute-api/${apiId}`
  return stage && stage !== '$default' ? `${url}/${stage}` : url
}

export const lambdaFunctionUrl = (meta, value) => {
  const base = gatewayBase(meta)
  const match = /^https?:\/\/([a-z0-9-]+)\.lambda-url\./i.exec(String(value || ''))
  if (!base || !match) return value
  return `${base}/_emuplane/lambda-url/${match[1]}/`
}

export const cloudFrontViewerUrl = (meta, domainName) => {
  const base = gatewayBase(meta)
  const match = /^([a-z0-9]+)\.cloudfront\./i.exec(String(domainName || ''))
  if (!base || !match) return ''
  return `${base}/_emuplane/cloudfront/${match[1]}/`
}

export const appSyncGraphqlUrl = (meta, value) => {
  const base = gatewayBase(meta)
  const match = /^https?:\/\/([a-z0-9]+)\.appsync-api\./i.exec(String(value || ''))
  if (!base || !match) return value
  return `${base}/_emuplane/appsync/${match[1]}/graphql`
}

export const albUrl = (meta, name) => {
  const base = gatewayBase(meta)
  if (!base || !name) return ''
  return `${base}/_emuplane/alb/${name}`
}

export const aossCollectionUrl = (meta, collection, region, suffix = '') => {
  const base = gatewayBase(meta)
  if (!base || !collection || !region) return ''
  return `${base}/_emuplane/aoss/${collection}/${region}${suffix}`
}
