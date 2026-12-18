// Route 53 answers Rest-XML. `/api/exec` hands the document back verbatim, so the
// pages parse it once here into the shapes the tables and the record editor use.

function elementValue(element) {
  const children = Array.from(element.children || [])
  if (children.length === 0) return (element.textContent || '').trim()
  const out = {}
  for (const child of children) {
    const key = child.localName || String(child.nodeName).replace(/^.*:/, '')
    const value = elementValue(child)
    if (Object.prototype.hasOwnProperty.call(out, key)) {
      if (!Array.isArray(out[key])) out[key] = [out[key]]
      out[key].push(value)
    } else {
      out[key] = value
    }
  }
  return out
}

function rootValue(xml) {
  const text = String(xml || '').trim()
  if (!text) return {}
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const failure = doc.querySelector('parsererror')
  if (failure) throw new Error(failure.textContent.trim() || 'Invalid XML')
  if (!doc.documentElement) return {}
  return elementValue(doc.documentElement)
}

/** One `/api/exec` answer as `{ ok, status, result, error }`. */
export function execResult(answer) {
  if (!answer?.ok) {
    return {
      ok: false,
      status: answer?.status ?? 0,
      error: answer?.error || `HTTP ${answer?.status ?? 0}`,
      result: {},
    }
  }
  try {
    const root = rootValue(answer.body)
    if (root.ErrorResponse || root.Error) {
      const error = root.ErrorResponse?.Error || root.Error || {}
      return {
        ok: false,
        status: answer?.status ?? 0,
        error: error.Message || error.message || answer?.error || 'request failed',
        result: {},
      }
    }
    return { ok: true, status: answer?.status ?? 200, result: root }
  } catch (err) {
    return {
      ok: false,
      status: 0,
      error: `Could not read the Route 53 response: ${err.message}`,
      result: {},
    }
  }
}

export function asList(value) {
  if (value === undefined || value === null || value === '') return []
  return Array.isArray(value) ? value : [value]
}

function cleanId(value) {
  return String(value || '').replace(/^\/hostedzone\//, '')
}

export function hostedZoneOf(raw, fallback = {}) {
  const config = raw?.Config && typeof raw.Config === 'object' ? raw.Config : {}
  const source = raw && typeof raw === 'object' ? raw : {}
  return {
    id: cleanId(source.Id || fallback.id || fallback.Id),
    name: String(source.Name || fallback.name || fallback.Name || ''),
    callerReference: String(source.CallerReference || fallback.callerReference || ''),
    comment: String(config.Comment ?? source.Comment ?? fallback.comment ?? ''),
    private:
      String(config.PrivateZone ?? source.PrivateZone ?? fallback.private ?? 'false') === 'true',
    recordCount: Number(source.ResourceRecordSetCount ?? fallback.recordCount ?? 0),
    nameServers: asList(
      source.DelegationSet?.NameServers?.NameServer ??
        source.DelegationSet?.NameServers ??
        fallback.nameServers,
    ).map(String),
    vpcs: asList(source.VPCs?.VPC ?? fallback.vpcs)
      .filter((vpc) => vpc && typeof vpc === 'object')
      .map((vpc) => ({
        id: String(vpc.VPCId || vpc.id || ''),
        region: String(vpc.VPCRegion || vpc.region || ''),
      })),
  }
}

export function hostedZonesOf(result) {
  const container = result?.HostedZones?.HostedZone ?? result?.HostedZones ?? result?.HostedZone
  return asList(container)
    .filter((zone) => zone && typeof zone === 'object')
    .map((zone) => hostedZoneOf(zone))
}

export function recordOf(raw) {
  const source = raw && typeof raw === 'object' ? raw : {}
  const values = asList(source.ResourceRecords?.ResourceRecord ?? source.ResourceRecords)
    .map((entry) => (typeof entry === 'string' ? entry : entry?.Value || ''))
    .filter((value) => value !== '')
  const alias = source.AliasTarget && typeof source.AliasTarget === 'object' ? source.AliasTarget : null
  return {
    Name: String(source.Name || ''),
    Type: String(source.Type || ''),
    TTL: source.TTL === undefined || source.TTL === null ? '' : String(source.TTL),
    SetIdentifier: source.SetIdentifier ? String(source.SetIdentifier) : '',
    Weight: source.Weight === undefined || source.Weight === null ? '' : String(source.Weight),
    Region: source.Region ? String(source.Region) : '',
    Failover: source.Failover ? String(source.Failover) : '',
    MultiValueAnswer:
      source.MultiValueAnswer === undefined || source.MultiValueAnswer === null || source.MultiValueAnswer === ''
        ? null
        : String(source.MultiValueAnswer) === 'true',
    AliasTarget: alias
      ? {
          HostedZoneId: String(alias.HostedZoneId || ''),
          DNSName: String(alias.DNSName || ''),
          EvaluateTargetHealth: String(alias.EvaluateTargetHealth ?? 'false') === 'true',
        }
      : null,
    ResourceRecords: values,
    HealthCheckId: source.HealthCheckId ? String(source.HealthCheckId) : '',
    GeoLocation:
      source.GeoLocation && typeof source.GeoLocation === 'object' ? { ...source.GeoLocation } : null,
    CidrRoutingConfig:
      source.CidrRoutingConfig && typeof source.CidrRoutingConfig === 'object'
        ? { ...source.CidrRoutingConfig }
        : null,
    GeoProximityLocation:
      source.GeoProximityLocation && typeof source.GeoProximityLocation === 'object'
        ? { ...source.GeoProximityLocation }
        : null,
  }
}

export function recordsOf(result) {
  const container = result?.ResourceRecordSets?.ResourceRecordSet ?? result?.ResourceRecordSets
  return asList(container)
    .filter((record) => record && typeof record === 'object')
    .map(recordOf)
}

/** The record as the change action's `RecordSetJson` expects it, preserving every field a DELETE must match. */
export function recordSetJson(record) {
  const out = { Name: record.Name, Type: record.Type }
  if (record.SetIdentifier) out.SetIdentifier = record.SetIdentifier
  if (record.Weight !== '' && record.Weight !== null && record.Weight !== undefined) {
    out.Weight = Number(record.Weight)
  }
  if (record.Region) out.Region = record.Region
  if (record.Failover) out.Failover = record.Failover
  if (record.MultiValueAnswer !== null && record.MultiValueAnswer !== undefined) {
    out.MultiValueAnswer = Boolean(record.MultiValueAnswer)
  }
  if (record.TTL !== '' && record.TTL !== null && record.TTL !== undefined) out.TTL = String(record.TTL)
  if (record.AliasTarget) out.AliasTarget = { ...record.AliasTarget }
  if (record.ResourceRecords?.length) out.ResourceRecords = [...record.ResourceRecords]
  if (record.HealthCheckId) out.HealthCheckId = record.HealthCheckId
  if (record.GeoLocation) out.GeoLocation = { ...record.GeoLocation }
  if (record.CidrRoutingConfig) out.CidrRoutingConfig = { ...record.CidrRoutingConfig }
  if (record.GeoProximityLocation) out.GeoProximityLocation = { ...record.GeoProximityLocation }
  return out
}

export function tagsOf(result) {
  const container = result?.ResourceTagSet?.Tags ?? result?.Tags
  return asList(container?.Tag ?? container)
    .filter((tag) => tag && typeof tag === 'object')
    .map((tag) => ({ Key: String(tag.Key || ''), Value: String(tag.Value ?? '') }))
    .filter((tag) => tag.Key)
}

export function changeOf(result) {
  const info = result?.ChangeInfo
  if (!info || typeof info !== 'object') return null
  const rawId = String(info.Id || '')
  return {
    id: rawId.replace(/^\/change\//, ''),
    rawId,
    status: String(info.Status || ''),
    submittedAt: String(info.SubmittedAt || ''),
    comment: String(info.Comment || ''),
  }
}
