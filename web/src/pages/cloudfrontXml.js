// CloudFront answers REST/XML under /2020-05-31/. The console's `/api/exec` hands the
// XML back verbatim, so the pages parse it once here into plain objects.

const localName = (node) => node.localName || String(node.nodeName || '').replace(/^.*:/, '')

const childrenOf = (node) => (node ? Array.from(node.children || []) : [])

function childNamed(node, name) {
  return childrenOf(node).find((item) => localName(item) === name) || null
}

function childrenNamed(node, name) {
  return childrenOf(node).filter((item) => localName(item) === name)
}

function textOf(node, name, fallback = '') {
  const child = childNamed(node, name)
  if (!child) return fallback
  return (child.textContent || '').trim()
}

const textContent = (node) => (node ? (node.textContent || '').trim() : '')

function parseDocument(xml) {
  const text = String(xml || '').trim()
  if (!text) return null
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const failure = doc.querySelector('parsererror')
  if (failure) throw new Error(failure.textContent.trim() || 'Invalid XML')
  return doc.documentElement || null
}

function parseXml(xml) {
  return parseDocument(xml)
}

function listItems(node, containerName, itemName) {
  const container = childNamed(node, containerName)
  const items = childNamed(container, 'Items')
  if (!items) return []
  return childrenNamed(items, itemName)
}

function rootItems(node, itemName) {
  const items = childNamed(node, 'Items')
  if (!items) return []
  return childrenNamed(items, itemName)
}

function itemTexts(node, itemName) {
  const items = childNamed(node, 'Items')
  if (!items) return []
  return childrenNamed(items, itemName)
    .map((item) => (item.textContent || '').trim())
    .filter(Boolean)
}

function stringItems(node, containerName, itemName) {
  const container = childNamed(node, containerName)
  return itemTexts(container, itemName)
}

function parseAliases(node) {
  return stringItems(node, 'Aliases', 'Alias')
}

function parseOrigin(node) {
  const s3 = childNamed(node, 'S3OriginConfig')
  const custom = childNamed(node, 'CustomOriginConfig')
  return {
    Id: textOf(node, 'Id'),
    DomainName: textOf(node, 'DomainName'),
    OriginPath: textOf(node, 'OriginPath'),
    OriginAccessControlId: textOf(node, 'OriginAccessControlId'),
    ConnectionAttempts: textOf(node, 'ConnectionAttempts'),
    ConnectionTimeout: textOf(node, 'ConnectionTimeout'),
    OriginShield: childNamed(node, 'OriginShield')
      ? {
          Enabled: textOf(childNamed(node, 'OriginShield'), 'Enabled') === 'true',
          OriginShieldRegion: textOf(childNamed(node, 'OriginShield'), 'OriginShieldRegion'),
        }
      : null,
    S3OriginConfig: s3 ? { OriginAccessIdentity: textOf(s3, 'OriginAccessIdentity') } : null,
    CustomOriginConfig: custom
      ? {
          HTTPPort: textOf(custom, 'HTTPPort'),
          HTTPSPort: textOf(custom, 'HTTPSPort'),
          OriginProtocolPolicy: textOf(custom, 'OriginProtocolPolicy'),
          OriginSslProtocols: stringItems(custom, 'OriginSslProtocols', 'SslProtocol'),
          OriginReadTimeout: textOf(custom, 'OriginReadTimeout'),
          OriginKeepaliveTimeout: textOf(custom, 'OriginKeepaliveTimeout'),
        }
      : null,
    CustomHeaders: listItems(node, 'OriginCustomHeaders', 'OriginCustomHeader').map((item) => ({
      HeaderName: textOf(item, 'HeaderName'),
      HeaderValue: textOf(item, 'HeaderValue'),
    })),
  }
}

function parseOrigins(node) {
  return listItems(node, 'Origins', 'Origin').map(parseOrigin)
}

function parseBehavior(node) {
  if (!node) return null
  const allowed = childNamed(node, 'AllowedMethods')
  const cached = childNamed(node, 'CachedMethods')
  const forwarded = childNamed(node, 'ForwardedValues')
  return {
    PathPattern: textOf(node, 'PathPattern') || '(default)',
    TargetOriginId: textOf(node, 'TargetOriginId'),
    ViewerProtocolPolicy: textOf(node, 'ViewerProtocolPolicy'),
    Compress: textOf(node, 'Compress') === 'true',
    SmoothStreaming: textOf(node, 'SmoothStreaming') === 'true',
    CachePolicyId: textOf(node, 'CachePolicyId'),
    OriginRequestPolicyId: textOf(node, 'OriginRequestPolicyId'),
    ResponseHeadersPolicyId: textOf(node, 'ResponseHeadersPolicyId'),
    AllowedMethods: allowed ? stringItems(allowed, 'Items', 'Method') : [],
    CachedMethods: cached ? stringItems(cached, 'Items', 'Method') : [],
    DefaultTTL: forwarded ? textOf(forwarded, 'DefaultTTL') : '',
  }
}

function parseBehaviors(node) {
  return listItems(node, 'CacheBehaviors', 'CacheBehavior').map(parseBehavior)
}

function parseErrorResponses(node) {
  return listItems(node, 'CustomErrorResponses', 'CustomErrorResponse').map((item) => ({
    ErrorCode: textOf(item, 'ErrorCode'),
    ResponsePagePath: textOf(item, 'ResponsePagePath'),
    ResponseCode: textOf(item, 'ResponseCode'),
    ErrorCachingMinTTL: textOf(item, 'ErrorCachingMinTTL'),
  }))
}

function parseViewerCertificate(node) {
  if (!node) return null
  return {
    CloudFrontDefaultCertificate: textOf(node, 'CloudFrontDefaultCertificate') === 'true',
    MinimumProtocolVersion: textOf(node, 'MinimumProtocolVersion'),
    CertificateSource: textOf(node, 'CertificateSource'),
    ACMCertificateArn: textOf(node, 'ACMCertificateArn'),
    IAMCertificateId: textOf(node, 'IAMCertificateId'),
    SSLSupportMethod: textOf(node, 'SSLSupportMethod'),
  }
}

function parseGeoRestriction(node) {
  const restriction = childNamed(node, 'GeoRestriction')
  if (!restriction) return { RestrictionType: '', Locations: [] }
  return {
    RestrictionType: textOf(restriction, 'RestrictionType'),
    Locations: stringItems(restriction, 'Items', 'Location'),
  }
}

function parseConfigElement(node) {
  if (!node) return {}
  return {
    CallerReference: textOf(node, 'CallerReference'),
    Comment: textOf(node, 'Comment'),
    Enabled: textOf(node, 'Enabled') !== 'false',
    DefaultRootObject: textOf(node, 'DefaultRootObject'),
    PriceClass: textOf(node, 'PriceClass'),
    HttpVersion: textOf(node, 'HttpVersion'),
    IsIPV6Enabled: textOf(node, 'IsIPV6Enabled') !== 'false',
    ConnectionMode: textOf(node, 'ConnectionMode'),
    WebACLId: textOf(node, 'WebACLId'),
    Aliases: parseAliases(node),
    Origins: parseOrigins(node),
    DefaultCacheBehavior: parseBehavior(childNamed(node, 'DefaultCacheBehavior')),
    CacheBehaviors: parseBehaviors(node),
    CustomErrorResponses: parseErrorResponses(node),
    ViewerCertificate: parseViewerCertificate(childNamed(node, 'ViewerCertificate')),
    GeoRestriction: parseGeoRestriction(childNamed(node, 'Restrictions')),
  }
}

function parseSummary(node) {
  if (!node) return {}
  return {
    Id: textOf(node, 'Id'),
    ARN: textOf(node, 'ARN'),
    Status: textOf(node, 'Status'),
    LastModifiedTime: textOf(node, 'LastModifiedTime'),
    DomainName: textOf(node, 'DomainName'),
    Comment: textOf(node, 'Comment'),
    Enabled: textOf(node, 'Enabled') === 'true',
    PriceClass: textOf(node, 'PriceClass'),
    HttpVersion: textOf(node, 'HttpVersion'),
    IsIPV6Enabled: textOf(node, 'IsIPV6Enabled') !== 'false',
    ConnectionMode: textOf(node, 'ConnectionMode'),
    Staging: textOf(node, 'Staging') === 'true',
    WebACLId: textOf(node, 'WebACLId'),
    Aliases: parseAliases(node),
    Origins: parseOrigins(node),
  }
}

export function parseDistributionList(xml) {
  const root = parseXml(xml)
  if (!root) return []
  return rootItems(root, 'DistributionSummary').map(parseSummary)
}

export function parseDistribution(xml) {
  const root = parseXml(xml)
  if (!root) return { summary: {}, config: {} }
  return {
    summary: parseSummary(root),
    config: parseConfigElement(childNamed(root, 'DistributionConfig')),
  }
}

export function parseDistributionConfig(xml) {
  const root = parseXml(xml)
  if (!root) return {}
  return parseConfigElement(root)
}

export function parseInvalidationList(xml) {
  const root = parseXml(xml)
  if (!root) return []
  return rootItems(root, 'InvalidationSummary').map((item) => ({
    Id: textOf(item, 'Id'),
    Status: textOf(item, 'Status'),
    CreateTime: textOf(item, 'CreateTime'),
  }))
}

export function parseInvalidation(xml) {
  const root = parseXml(xml)
  if (!root) return {}
  const batch = childNamed(root, 'InvalidationBatch')
  const paths = batch ? childNamed(batch, 'Paths') : null
  return {
    Id: textOf(root, 'Id'),
    Status: textOf(root, 'Status'),
    CreateTime: textOf(root, 'CreateTime'),
    Paths: paths ? itemTexts(paths, 'Path') : [],
    CallerReference: batch ? textOf(batch, 'CallerReference') : '',
  }
}

function parseOacNode(node) {
  if (!node) return {}
  const config = childNamed(node, 'OriginAccessControlConfig') || node
  return {
    Id: textOf(node, 'Id'),
    Name: textOf(config, 'Name'),
    Description: textOf(config, 'Description'),
    OriginAccessControlOriginType: textOf(config, 'OriginAccessControlOriginType'),
    SigningBehavior: textOf(config, 'SigningBehavior'),
    SigningProtocol: textOf(config, 'SigningProtocol'),
  }
}

export function parseOriginAccessControlList(xml) {
  const root = parseXml(xml)
  if (!root) return []
  return rootItems(root, 'OriginAccessControlSummary').map(parseOacNode)
}

export function parseOriginAccessControl(xml) {
  return parseOacNode(parseXml(xml))
}

export function parseOriginAccessControlConfig(xml) {
  return parseOacNode(parseXml(xml))
}

function parseOrpConfig(node) {
  if (!node) return {}
  const headers = childNamed(node, 'HeadersConfig')
  const cookies = childNamed(node, 'CookiesConfig')
  const query = childNamed(node, 'QueryStringsConfig')
  return {
    Name: textOf(node, 'Name'),
    Comment: textOf(node, 'Comment'),
    HeaderBehavior: headers ? textOf(headers, 'HeaderBehavior', 'none') : 'none',
    Headers: headers ? stringItems(headers, 'Headers', 'Name') : [],
    CookieBehavior: cookies ? textOf(cookies, 'CookieBehavior', 'none') : 'none',
    Cookies: cookies ? stringItems(cookies, 'Cookies', 'Name') : [],
    QueryStringBehavior: query ? textOf(query, 'QueryStringBehavior', 'none') : 'none',
    QueryStrings: query ? stringItems(query, 'QueryStrings', 'Name') : [],
  }
}

function parseRhpConfig(node) {
  if (!node) return {}
  const cors = childNamed(node, 'CorsConfig')
  const security = childNamed(node, 'SecurityHeadersConfig')
  const serverTiming = childNamed(node, 'ServerTimingHeadersConfig')
  const custom = childNamed(node, 'CustomHeadersConfig')
  const remove = childNamed(node, 'RemoveHeadersConfig')
  return {
    Name: textOf(node, 'Name'),
    Comment: textOf(node, 'Comment'),
    Cors: cors
      ? {
          AllowOrigins: stringItems(cors, 'AccessControlAllowOrigins', 'Origin'),
          AllowHeaders: stringItems(cors, 'AccessControlAllowHeaders', 'Header'),
          AllowMethods: stringItems(cors, 'AccessControlAllowMethods', 'Method'),
          AllowCredentials: textOf(cors, 'AccessControlAllowCredentials') === 'true',
          OriginOverride: textOf(cors, 'OriginOverride') === 'true',
          ExposeHeaders: stringItems(cors, 'AccessControlExposeHeaders', 'Header'),
          MaxAgeSec: textOf(cors, 'AccessControlMaxAgeSec'),
        }
      : null,
    Security: security
      ? {
          FrameOptions: childNamed(security, 'FrameOptions')
            ? {
                FrameOption: textOf(childNamed(security, 'FrameOptions'), 'FrameOption'),
                Override: textOf(childNamed(security, 'FrameOptions'), 'Override') === 'true',
              }
            : null,
          ReferrerPolicy: childNamed(security, 'ReferrerPolicy')
            ? {
                ReferrerPolicy: textOf(
                  childNamed(security, 'ReferrerPolicy'),
                  'ReferrerPolicy',
                ),
                Override:
                  textOf(childNamed(security, 'ReferrerPolicy'), 'Override') === 'true',
              }
            : null,
          ContentSecurityPolicy: childNamed(security, 'ContentSecurityPolicy')
            ? {
                ContentSecurityPolicy: textOf(
                  childNamed(security, 'ContentSecurityPolicy'),
                  'ContentSecurityPolicy',
                ),
                Override:
                  textOf(childNamed(security, 'ContentSecurityPolicy'), 'Override') === 'true',
              }
            : null,
          ContentTypeOptions: childNamed(security, 'ContentTypeOptions')
            ? {
                Override:
                  textOf(childNamed(security, 'ContentTypeOptions'), 'Override') === 'true',
              }
            : null,
          StrictTransportSecurity: childNamed(security, 'StrictTransportSecurity')
            ? {
                AccessControlMaxAgeSec: textOf(
                  childNamed(security, 'StrictTransportSecurity'),
                  'AccessControlMaxAgeSec',
                ),
                IncludeSubdomains:
                  textOf(
                    childNamed(security, 'StrictTransportSecurity'),
                    'IncludeSubdomains',
                  ) === 'true',
                Preload:
                  textOf(childNamed(security, 'StrictTransportSecurity'), 'Preload') === 'true',
                Override:
                  textOf(childNamed(security, 'StrictTransportSecurity'), 'Override') === 'true',
              }
            : null,
          XSSProtection: childNamed(security, 'XSSProtection')
            ? {
                Override:
                  textOf(childNamed(security, 'XSSProtection'), 'Override') === 'true',
                Protection:
                  textOf(childNamed(security, 'XSSProtection'), 'Protection') === 'true',
              }
            : null,
        }
      : null,
    CustomHeaders: custom
      ? rootItems(custom, 'ResponseHeadersPolicyCustomHeader').map((item) => ({
          Header: textOf(item, 'Header'),
          Value: textOf(item, 'Value'),
          Override: textOf(item, 'Override') === 'true',
        }))
      : [],
    RemoveHeaders: remove
      ? rootItems(remove, 'ResponseHeadersPolicyRemoveHeader').map((item) => ({
          Header: textOf(item, 'Header'),
        }))
      : [],
    ServerTiming: serverTiming
      ? {
          Enabled: textOf(serverTiming, 'Enabled') === 'true',
          SamplingRate: textOf(serverTiming, 'SamplingRate'),
        }
      : null,
  }
}

function parseCacheConfig(node) {
  if (!node) return {}
  const params = childNamed(node, 'ParametersInCacheKeyAndForwardedToOrigin')
  const headers = params ? childNamed(params, 'HeadersConfig') : null
  const cookies = params ? childNamed(params, 'CookiesConfig') : null
  const query = params ? childNamed(params, 'QueryStringsConfig') : null
  return {
    Name: textOf(node, 'Name'),
    Comment: textOf(node, 'Comment'),
    MinTTL: textOf(node, 'MinTTL'),
    DefaultTTL: textOf(node, 'DefaultTTL'),
    MaxTTL: textOf(node, 'MaxTTL'),
    EnableAcceptEncodingGzip: params
      ? textOf(params, 'EnableAcceptEncodingGzip') === 'true'
      : false,
    EnableAcceptEncodingBrotli: params
      ? textOf(params, 'EnableAcceptEncodingBrotli') === 'true'
      : false,
    HeaderBehavior: headers ? textOf(headers, 'HeaderBehavior', 'none') : 'none',
    Headers: headers ? stringItems(headers, 'Headers', 'Name') : [],
    CookieBehavior: cookies ? textOf(cookies, 'CookieBehavior', 'none') : 'none',
    Cookies: cookies ? stringItems(cookies, 'Cookies', 'Name') : [],
    QueryStringBehavior: query ? textOf(query, 'QueryStringBehavior', 'none') : 'none',
    QueryStrings: query ? stringItems(query, 'QueryStrings', 'Name') : [],
  }
}

const POLICY_TAGS = {
  'origin-request': {
    resource: 'OriginRequestPolicy',
    config: 'OriginRequestPolicyConfig',
    summary: 'OriginRequestPolicySummary',
    parse: parseOrpConfig,
  },
  'response-headers': {
    resource: 'ResponseHeadersPolicy',
    config: 'ResponseHeadersPolicyConfig',
    summary: 'ResponseHeadersPolicySummary',
    parse: parseRhpConfig,
  },
  cache: {
    resource: 'CachePolicy',
    config: 'CachePolicyConfig',
    summary: 'CachePolicySummary',
    parse: parseCacheConfig,
  },
}

function policyResource(node, kind) {
  return childNamed(node, POLICY_TAGS[kind].resource) || node
}

export function parsePolicyList(xml, kind) {
  const root = parseXml(xml)
  if (!root) return []
  const tags = POLICY_TAGS[kind]
  return rootItems(root, tags.summary).map((summary) => {
    const resource = policyResource(summary, kind)
    const config = childNamed(resource, tags.config)
    const parsed = tags.parse(config)
    return {
      Type: textOf(summary, 'Type') || 'custom',
      Id: textOf(resource, 'Id'),
      LastModifiedTime: textOf(resource, 'LastModifiedTime'),
      ...parsed,
    }
  })
}

export function parsePolicy(xml, kind) {
  const root = parseXml(xml)
  if (!root) return {}
  const tags = POLICY_TAGS[kind]
  const resource = policyResource(root, kind)
  const config = childNamed(resource, tags.config) || root
  const parsed = tags.parse(config)
  return {
    Id: textOf(resource, 'Id') || textOf(root, 'Id'),
    LastModifiedTime: textOf(resource, 'LastModifiedTime') || textOf(root, 'LastModifiedTime'),
    ...parsed,
  }
}

export function parsePolicyConfig(xml, kind) {
  const root = parseXml(xml)
  if (!root) return {}
  return POLICY_TAGS[kind].parse(root)
}

function parseFunctionSummary(node) {
  if (!node) return {}
  const config = childNamed(node, 'FunctionConfig')
  const metadata = childNamed(node, 'FunctionMetadata')
  return {
    Name: textOf(node, 'Name'),
    Status: textOf(node, 'Status'),
    Runtime: textOf(config, 'Runtime'),
    Comment: textOf(config, 'Comment'),
    Stage: textOf(metadata, 'Stage'),
    FunctionARN: textOf(metadata, 'FunctionARN'),
    LastModifiedTime: textOf(metadata, 'LastModifiedTime'),
    CreatedTime: textOf(metadata, 'CreatedTime'),
  }
}

export function parseFunctionList(xml) {
  const root = parseXml(xml)
  if (!root) return []
  return rootItems(root, 'FunctionSummary').map(parseFunctionSummary)
}

export function parseFunctionSummaryXml(xml) {
  return parseFunctionSummary(parseXml(xml))
}

export function parseTags(xml) {
  const root = parseXml(xml)
  if (!root) return []
  return rootItems(root, 'Tag').map((item) => ({
    Key: textOf(item, 'Key'),
    Value: textOf(item, 'Value'),
  }))
}
