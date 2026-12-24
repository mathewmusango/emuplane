// The CloudFront pages: distributions, a distribution's tabs, policies, functions and origin access controls.

import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { CloudFrontPolicies } from '../../web/src/pages/CloudFront'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const tag = (name, value) => `<${name}>${esc(value)}</${name}>`
const xml = (root, inner) => `<?xml version="1.0" encoding="UTF-8"?><${root} xmlns="http://cloudfront.amazonaws.com/doc/2020-05-31/">${inner}</${root}>`
const distArn = (id) => `arn:aws:cloudfront::${ACCOUNT}:distribution/${id}`

const distributionConfig = (config) => [
  tag('CallerReference', config.CallerReference),
  tag('Comment', config.Comment),
  tag('Enabled', config.Enabled ? 'true' : 'false'),
  tag('DefaultRootObject', config.DefaultRootObject || ''),
  tag('PriceClass', 'PriceClass_100'),
  tag('HttpVersion', 'http2'),
  tag('IsIPV6Enabled', 'true'),
  tag('ConnectionMode', 'direct'),
  `<Aliases><Quantity>1</Quantity><Items>${tag('Alias', 'cdn.example.com')}</Items></Aliases>`,
  `<Origins><Quantity>1</Quantity><Items>
    <Origin>
      ${tag('Id', 'origin-1')}
      ${tag('DomainName', 'site.s3.amazonaws.com')}
      ${tag('OriginPath', '/static')}
      ${tag('OriginAccessControlId', 'OAC1')}
      <S3OriginConfig><OriginAccessIdentity></OriginAccessIdentity></S3OriginConfig>
    </Origin>
  </Items></Origins>`,
  `<DefaultCacheBehavior>
    ${tag('TargetOriginId', 'origin-1')}
    ${tag('ViewerProtocolPolicy', 'redirect-to-https')}
    ${tag('Compress', 'true')}
    ${tag('CachePolicyId', 'CACHE-POLICY')}
  </DefaultCacheBehavior>`,
  `<CacheBehaviors><Quantity>1</Quantity><Items>
    <CacheBehavior>
      ${tag('PathPattern', '/images/*')}
      ${tag('TargetOriginId', 'origin-1')}
      ${tag('ViewerProtocolPolicy', 'https-only')}
      ${tag('OriginRequestPolicyId', 'ORP-POLICY')}
    </CacheBehavior>
  </Items></CacheBehaviors>`,
  `<ViewerCertificate>
    <CloudFrontDefaultCertificate>true</CloudFrontDefaultCertificate>
    ${tag('MinimumProtocolVersion', 'TLSv1')}
    <CertificateSource>cloudfront</CertificateSource>
  </ViewerCertificate>`,
].join('')

const distributionSummary = (dist) => [
  tag('Id', dist.Id),
  tag('ARN', dist.ARN),
  tag('Status', 'Deployed'),
  tag('LastModifiedTime', '2026-12-16T17:00:00.000Z'),
  tag('DomainName', dist.DomainName),
  `<Aliases><Quantity>1</Quantity><Items>${tag('Alias', 'cdn.example.com')}</Items></Aliases>`,
  `<Origins><Quantity>1</Quantity><Items><Origin>${tag('Id', 'origin-1')}${tag('DomainName', 'site.s3.amazonaws.com')}</Origin></Items></Origins>`,
  tag('Comment', dist.Comment),
  tag('PriceClass', 'PriceClass_100'),
  tag('Enabled', dist.Enabled ? 'true' : 'false'),
  tag('HttpVersion', 'http2'),
  tag('IsIPV6Enabled', 'true'),
].join('')

const cloudfrontFetch = () => {
  const state = {
    distributions: [
      {
        Id: 'E1DISTRIBUTION',
        ARN: distArn('E1DISTRIBUTION'),
        DomainName: 'd111111abcdef8.cloudfront.net',
        Comment: 'site distribution',
        Enabled: true,
        CallerReference: 'console-ref-1',
      },
    ],
    invalidations: {
      E1DISTRIBUTION: [
        { Id: 'IDELIVERY1', Status: 'Completed', CreateTime: '2026-12-16T17:05:00.000Z' },
      ],
    },
    invalidationDetails: {
      IDELIVERY1: {
        Id: 'IDELIVERY1',
        Status: 'Completed',
        CreateTime: '2026-12-16T17:05:00.000Z',
        Paths: ['/index.html'],
        CallerReference: 'ref-1',
      },
    },
    tags: [{ Key: 'environment', Value: 'prod' }],
    oacs: [
      {
        Id: 'OAC1',
        Name: 'site-oac',
        Description: 'OAC for the site bucket',
        OriginAccessControlOriginType: 's3',
        SigningBehavior: 'always',
        SigningProtocol: 'sigv4',
      },
    ],
    orps: [
      {
        Id: 'ORP-CUSTOM',
        Type: 'custom',
        Name: 'site-origin-request',
        Comment: 'origin request policy',
        HeaderBehavior: 'allViewer',
        Headers: [],
        CookieBehavior: 'none',
        Cookies: [],
        QueryStringBehavior: 'all',
        QueryStrings: [],
      },
      {
        Id: 'ORP-MANAGED',
        Type: 'managed',
        Name: 'Managed-AllViewer',
        Comment: '',
        HeaderBehavior: 'allViewer',
        Headers: [],
        CookieBehavior: 'all',
        Cookies: [],
        QueryStringBehavior: 'all',
        QueryStrings: [],
      },
    ],
    caches: [
      {
        Id: 'CACHE-CUSTOM',
        Type: 'custom',
        Name: 'site-cache',
        Comment: 'cache policy',
        MinTTL: '60',
        DefaultTTL: '300',
        MaxTTL: '3600',
        EnableAcceptEncodingGzip: true,
        EnableAcceptEncodingBrotli: false,
        HeaderBehavior: 'none',
        Headers: [],
        CookieBehavior: 'none',
        Cookies: [],
        QueryStringBehavior: 'whitelist',
        QueryStrings: ['q'],
      },
      {
        Id: 'CACHE-MANAGED',
        Type: 'managed',
        Name: 'Managed-CachingOptimized',
        Comment: '',
        MinTTL: '1',
        DefaultTTL: '86400',
        MaxTTL: '31536000',
        EnableAcceptEncodingGzip: true,
        EnableAcceptEncodingBrotli: false,
        HeaderBehavior: 'none',
        Headers: [],
        CookieBehavior: 'none',
        Cookies: [],
        QueryStringBehavior: 'none',
        QueryStrings: [],
      },
    ],
    rhps: [
      {
        Id: 'RHP-CUSTOM',
        Type: 'custom',
        Name: 'site-headers',
        Comment: 'security headers',
        CustomHeaders: [],
        RemoveHeaders: [],
        ServerTiming: null,
        Security: {
          FrameOptions: { FrameOption: 'DENY', Override: true },
          ContentTypeOptions: { Override: true },
        },
        Cors: null,
      },
      {
        Id: 'RHP-MANAGED',
        Type: 'managed',
        Name: 'Managed-SecurityHeadersPolicy',
        Comment: '',
        CustomHeaders: [],
        RemoveHeaders: [],
        ServerTiming: null,
        Security: {},
        Cors: null,
      },
    ],
    functions: [
      {
        Name: 'site-origin-gate',
        Status: 'UNPUBLISHED',
        Stage: 'DEVELOPMENT',
        Runtime: 'cloudfront-js-2.0',
        Comment: 'origin gate',
        FunctionARN: `arn:aws:cloudfront::${ACCOUNT}:function/site-origin-gate`,
        LastModifiedTime: '2026-12-16T17:00:00.000Z',
        CreatedTime: '2026-12-16T16:00:00.000Z',
        Code: 'function handler(event) { return event.request; }\n',
      },
    ],
    deleted: [],
  }

  const calls = []
  const refused = (message, status = 400) => ({ ok: false, status, body: '', error: message, cli: '' })
  const answer = (body, status = 200) => ({ ok: true, status, body, error: '', cli: '' })
  const policyTags = {
    'origin-request': ['OriginRequestPolicy', 'OriginRequestPolicyConfig', 'OriginRequestPolicySummary'],
    'response-headers': ['ResponseHeadersPolicy', 'ResponseHeadersPolicyConfig', 'ResponseHeadersPolicySummary'],
    cache: ['CachePolicy', 'CachePolicyConfig', 'CachePolicySummary'],
  }
  const behaviorBlock = (block, behaviorTag, behavior, itemsTag, items) =>
    `<${block}>${tag(behaviorTag, behavior)}<${itemsTag}><Quantity>${(items || []).length}</Quantity>${(items || []).length ? `<Items>${items.map((name) => tag('Name', name)).join('')}</Items>` : ''}</${itemsTag}></${block}>`
  const policyConfigXml = (policy, kind) => {
    if (kind === 'response-headers') {
      return `${tag('Name', policy.Name)}${tag('Comment', policy.Comment || '')}`
    }
    const behaviors = [
      behaviorBlock('HeadersConfig', 'HeaderBehavior', policy.HeaderBehavior, 'Headers', policy.Headers),
      behaviorBlock('CookiesConfig', 'CookieBehavior', policy.CookieBehavior, 'Cookies', policy.Cookies),
      behaviorBlock('QueryStringsConfig', 'QueryStringBehavior', policy.QueryStringBehavior, 'QueryStrings', policy.QueryStrings),
    ].join('')
    if (kind === 'cache') {
      return `${tag('Name', policy.Name)}${tag('Comment', policy.Comment || '')}${tag('MinTTL', policy.MinTTL ?? '0')}${tag('DefaultTTL', policy.DefaultTTL ?? '')}${tag('MaxTTL', policy.MaxTTL ?? '')}<ParametersInCacheKeyAndForwardedToOrigin>${tag('EnableAcceptEncodingGzip', policy.EnableAcceptEncodingGzip ? 'true' : 'false')}${tag('EnableAcceptEncodingBrotli', policy.EnableAcceptEncodingBrotli ? 'true' : 'false')}${behaviors}</ParametersInCacheKeyAndForwardedToOrigin>`
    }
    return `${tag('Name', policy.Name)}${tag('Comment', policy.Comment || '')}${behaviors}`
  }
  const policySummary = (policy, kind) => {
    const [resource, config, summary] = policyTags[kind]
    return `<${summary}>${tag('Type', policy.Type)}<${resource}>${tag('Id', policy.Id)}<LastModifiedTime>2026-12-16T17:00:00.000Z</LastModifiedTime><${config}>${policyConfigXml(policy, kind)}</${config}></${resource}></${summary}>`
  }
  const policyRows = (kind) => {
    if (kind === 'response-headers') return state.rhps
    if (kind === 'cache') return state.caches
    return state.orps
  }
  const policyKindForOp = (operation) => {
    if (operation.includes('origin-request-polic')) return 'origin-request'
    if (operation.includes('response-headers-polic')) return 'response-headers'
    if (operation.includes('cache-polic')) return 'cache'
    return null
  }

  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      calls.push(sent)
      const params = sent.params || {}
      const op = sent.operation
      if (op === 'list-distributions') {
        return answer(xml('DistributionList', `<Items>${state.distributions.map((dist) => `<DistributionSummary>${distributionSummary(dist)}</DistributionSummary>`).join('')}</Items>`))
      }
      if (op === 'get-distribution') {
        const dist = state.distributions.find((item) => item.Id === params.Id)
        if (!dist) return refused('The specified distribution does not exist.', 404)
        return answer(xml('Distribution', `${distributionSummary(dist)}<DistributionConfig>${distributionConfig(dist)}</DistributionConfig>`))
      }
      if (op === 'get-distribution-config') {
        const dist = state.distributions.find((item) => item.Id === params.Id)
        if (!dist) return refused('The specified distribution does not exist.', 404)
        return answer(xml('DistributionConfig', distributionConfig(dist)))
      }
      if (op === 'update-distribution') {
        const dist = state.distributions.find((item) => item.Id === params.Id)
        if (!dist) return refused('The specified distribution does not exist.', 404)
        if (params.Enabled !== undefined) dist.Enabled = String(params.Enabled) === 'true'
        if (params.Comment !== undefined) dist.Comment = params.Comment
        return answer(xml('Distribution', `${distributionSummary(dist)}<DistributionConfig>${distributionConfig(dist)}</DistributionConfig>`))
      }
      if (op === 'delete-distribution') {
        const index = state.distributions.findIndex((item) => item.Id === params.Id)
        if (index < 0) return refused('The specified distribution does not exist.', 404)
        if (state.distributions[index].Enabled) {
          return refused('The distribution you are trying to delete has not been disabled.', 409)
        }
        state.deleted.push(params.Id)
        state.distributions.splice(index, 1)
        return answer('', 204)
      }
      if (op === 'list-invalidations') {
        return answer(xml('InvalidationList', `<Items>${(state.invalidations[params.DistributionId] || []).map((inv) => `<InvalidationSummary>${tag('Id', inv.Id)}${tag('Status', inv.Status)}${tag('CreateTime', inv.CreateTime)}</InvalidationSummary>`).join('')}</Items>`))
      }
      if (op === 'get-invalidation') {
        const inv = state.invalidationDetails[params.Id]
        if (!inv) return refused('The specified invalidation does not exist.', 404)
        return answer(xml('Invalidation', `${tag('Id', inv.Id)}${tag('Status', inv.Status)}${tag('CreateTime', inv.CreateTime)}<InvalidationBatch><Paths><Quantity>${inv.Paths.length}</Quantity><Items>${inv.Paths.map((path) => tag('Path', path)).join('')}</Items></Paths>${tag('CallerReference', inv.CallerReference)}</InvalidationBatch>`))
      }
      if (op === 'create-invalidation') {
        const id = `INEW${state.invalidations[params.DistributionId].length + 1}`
        const paths = String(params.Paths || '').split(/[\n,]+/).map((part) => part.trim()).filter(Boolean)
        const inv = {
          Id: id,
          Status: 'Completed',
          CreateTime: '2026-12-16T17:20:00.000Z',
          Paths: paths,
          CallerReference: params.CallerReference || 'console-ref',
        }
        state.invalidations[params.DistributionId].push(inv)
        state.invalidationDetails[id] = inv
        return answer(xml('Invalidation', `${tag('Id', inv.Id)}${tag('Status', inv.Status)}${tag('CreateTime', inv.CreateTime)}<InvalidationBatch><Paths><Quantity>${paths.length}</Quantity><Items>${paths.map((path) => tag('Path', path)).join('')}</Items></Paths>${tag('CallerReference', inv.CallerReference)}</InvalidationBatch>`), 201)
      }
      if (op === 'list-tags') {
        return answer(xml('Tags', `<Items>${state.tags.map((item) => `<Tag>${tag('Key', item.Key)}${tag('Value', item.Value)}</Tag>`).join('')}</Items>`))
      }
      if (op === 'tag-resource') {
        for (const pair of String(params.Tags || '').split(',')) {
          const [key, ...rest] = pair.split('=')
          if (key.trim()) {
            const value = rest.join('=').trim()
            const found = state.tags.find((item) => item.Key === key.trim())
            if (found) found.Value = value
            else state.tags.push({ Key: key.trim(), Value: value })
          }
        }
        return answer('', 204)
      }
      if (op === 'untag-resource') {
        const keys = String(params.Keys || '').split(',').map((key) => key.trim())
        state.tags = state.tags.filter((item) => !keys.includes(item.Key))
        return answer('', 204)
      }
      if (op === 'list-origin-access-controls') {
        return answer(xml('OriginAccessControlList', `<Items>${state.oacs.map((oac) => `<OriginAccessControlSummary>${tag('Id', oac.Id)}${tag('Name', oac.Name)}${tag('Description', oac.Description)}${tag('OriginAccessControlOriginType', oac.OriginAccessControlOriginType)}${tag('SigningBehavior', oac.SigningBehavior)}${tag('SigningProtocol', oac.SigningProtocol)}</OriginAccessControlSummary>`).join('')}</Items>`))
      }
      if (op === 'get-origin-access-control') {
        const oac = state.oacs.find((item) => item.Id === params.Id)
        if (!oac) return refused('The specified origin access control does not exist.', 404)
        return answer(xml('OriginAccessControl', `${tag('Id', oac.Id)}<OriginAccessControlConfig>${tag('Name', oac.Name)}${tag('Description', oac.Description)}${tag('OriginAccessControlOriginType', oac.OriginAccessControlOriginType)}${tag('SigningBehavior', oac.SigningBehavior)}${tag('SigningProtocol', oac.SigningProtocol)}</OriginAccessControlConfig>`))
      }
      if (op === 'get-origin-access-control-config') {
        const oac = state.oacs.find((item) => item.Id === params.Id)
        if (!oac) return refused('The specified origin access control does not exist.', 404)
        return answer(xml('OriginAccessControlConfig', `${tag('Name', oac.Name)}${tag('Description', oac.Description)}${tag('OriginAccessControlOriginType', oac.OriginAccessControlOriginType)}${tag('SigningBehavior', oac.SigningBehavior)}${tag('SigningProtocol', oac.SigningProtocol)}`))
      }
      if (op === 'create-origin-access-control') {
        const oac = {
          Id: 'OAC2',
          Name: params.Name,
          Description: params.Description || '',
          OriginAccessControlOriginType: params.OriginType || 's3',
          SigningBehavior: params.SigningBehavior || 'always',
          SigningProtocol: params.SigningProtocol || 'sigv4',
        }
        state.oacs.push(oac)
        return answer(xml('OriginAccessControl', `${tag('Id', oac.Id)}<OriginAccessControlConfig>${tag('Name', oac.Name)}</OriginAccessControlConfig>`), 201)
      }
      if (op === 'update-origin-access-control') {
        const oac = state.oacs.find((item) => item.Id === params.Id)
        if (!oac) return refused('The specified origin access control does not exist.', 404)
        oac.Name = params.Name ?? oac.Name
        oac.Description = params.Description ?? oac.Description
        oac.OriginAccessControlOriginType = params.OriginType ?? oac.OriginAccessControlOriginType
        oac.SigningBehavior = params.SigningBehavior ?? oac.SigningBehavior
        oac.SigningProtocol = params.SigningProtocol ?? oac.SigningProtocol
        return answer(xml('OriginAccessControl', `${tag('Id', oac.Id)}`))
      }
      if (op === 'delete-origin-access-control') {
        state.oacs = state.oacs.filter((item) => item.Id !== params.Id)
        return answer('', 204)
      }
      if (['list-origin-request-policies', 'list-response-headers-policies', 'list-cache-policies'].includes(op)) {
        const kind = policyKindForOp(op)
        const rows = policyRows(kind)
        const root = kind === 'response-headers' ? 'ResponseHeadersPolicyList' : kind === 'cache' ? 'CachePolicyList' : 'OriginRequestPolicyList'
        return answer(xml(root, `<Items>${rows.map((policy) => policySummary(policy, kind)).join('')}</Items>`))
      }
      if (op === 'get-cache-policy') {
        const policy = state.caches.find((item) => item.Id === params.Id)
        if (!policy) return refused('The policy does not exist.', 404)
        return answer(xml('CachePolicy', `${tag('Id', policy.Id)}<LastModifiedTime>2026-12-16T17:00:00.000Z</LastModifiedTime><CachePolicyConfig>${policyConfigXml(policy, 'cache')}</CachePolicyConfig>`))
      }
      if (op === 'get-cache-policy-config') {
        const policy = state.caches.find((item) => item.Id === params.Id)
        if (!policy) return refused('The policy does not exist.', 404)
        return answer(xml('CachePolicyConfig', policyConfigXml(policy, 'cache')))
      }
      if (['create-', 'update-', 'delete-'].some((prefix) => op.startsWith(prefix)) && policyKindForOp(op)) {
        const kind = policyKindForOp(op)
        const rows = policyRows(kind)
        const [resource, config] = policyTags[kind]
        if (op.startsWith('delete-')) {
          const index = rows.findIndex((item) => item.Id === params.Id)
          if (index < 0) return refused('The policy does not exist.', 404)
          if (rows[index].Type === 'managed') return refused('The specified CloudFront managed policy cannot be deleted.', 400)
          rows.splice(index, 1)
          return answer('', 204)
        }
        const list = (value) => String(value || '').split(',').map((item) => item.trim()).filter(Boolean)
        const fields = {
          Name: params.Name,
          Comment: params.Comment,
          HeaderBehavior: params.HeaderBehavior,
          Headers: params.Headers !== undefined ? list(params.Headers) : undefined,
          CookieBehavior: params.CookieBehavior,
          Cookies: params.Cookies !== undefined ? list(params.Cookies) : undefined,
          QueryStringBehavior: params.QueryStringBehavior,
          QueryStrings: params.QueryStrings !== undefined ? list(params.QueryStrings) : undefined,
          MinTTL: params.MinTTL,
          DefaultTTL: params.DefaultTTL,
          MaxTTL: params.MaxTTL,
          EnableAcceptEncodingGzip: params.EnableAcceptEncodingGzip !== undefined ? String(params.EnableAcceptEncodingGzip) === 'true' : undefined,
          EnableAcceptEncodingBrotli: params.EnableAcceptEncodingBrotli !== undefined ? String(params.EnableAcceptEncodingBrotli) === 'true' : undefined,
        }
        if (op.startsWith('create-')) {
          const policy = { Id: `${kind.toUpperCase()}-NEW`, Type: 'custom', Name: params.Name, Comment: params.Comment || '' }
          for (const [key, value] of Object.entries(fields)) {
            if (value !== undefined) policy[key] = value
          }
          rows.push(policy)
          return answer(xml(resource, `${tag('Id', policy.Id)}<${config}>${policyConfigXml(policy, kind)}</${config}>`), 201)
        }
        const policy = rows.find((item) => item.Id === params.Id)
        if (!policy) return refused('The policy does not exist.', 404)
        if (policy.Type === 'managed') return refused('The specified CloudFront managed policy cannot be updated.', 400)
        for (const [key, value] of Object.entries(fields)) {
          if (value !== undefined) policy[key] = value
        }
        return answer(xml(resource, `${tag('Id', policy.Id)}<${config}>${policyConfigXml(policy, kind)}</${config}>`))
      }
      if (op === 'get-origin-request-policy' || op === 'get-response-headers-policy') {
        const kind = op === 'get-response-headers-policy' ? 'response-headers' : 'origin-request'
        const rows = kind === 'response-headers' ? state.rhps : state.orps
        const policy = rows.find((item) => item.Id === params.Id)
        if (!policy) return refused('The policy does not exist.', 404)
        const resource = kind === 'response-headers' ? 'ResponseHeadersPolicy' : 'OriginRequestPolicy'
        return answer(xml(resource, `${tag('Id', policy.Id)}<LastModifiedTime>2026-12-16T17:00:00.000Z</LastModifiedTime><${kind === 'response-headers' ? 'ResponseHeadersPolicyConfig' : 'OriginRequestPolicyConfig'}>${tag('Name', policy.Name)}${tag('Comment', policy.Comment)}</${kind === 'response-headers' ? 'ResponseHeadersPolicyConfig' : 'OriginRequestPolicyConfig'}>`))
      }
      if (op === 'get-origin-request-policy-config' || op === 'get-response-headers-policy-config') {
        const kind = op === 'get-response-headers-policy-config' ? 'response-headers' : 'origin-request'
        const rows = kind === 'response-headers' ? state.rhps : state.orps
        const policy = rows.find((item) => item.Id === params.Id)
        if (!policy) return refused('The policy does not exist.', 404)
        if (kind === 'response-headers') {
          return answer(xml('ResponseHeadersPolicyConfig', `${tag('Name', policy.Name)}${tag('Comment', policy.Comment)}<CustomHeadersConfig><Quantity>0</Quantity></CustomHeadersConfig><RemoveHeadersConfig><Quantity>0</Quantity></RemoveHeadersConfig><SecurityHeadersConfig><FrameOptions>${tag('FrameOption', 'DENY')}${tag('Override', 'true')}</FrameOptions><ContentTypeOptions>${tag('Override', 'true')}</ContentTypeOptions></SecurityHeadersConfig>`))
        }
        return answer(xml('OriginRequestPolicyConfig', `${tag('Name', policy.Name)}${tag('Comment', policy.Comment)}<HeadersConfig><HeaderBehavior>${policy.HeaderBehavior}</HeaderBehavior><Headers><Quantity>0</Quantity></Headers></HeadersConfig><CookiesConfig><CookieBehavior>${policy.CookieBehavior}</CookieBehavior><Cookies><Quantity>0</Quantity></Cookies></CookiesConfig><QueryStringsConfig><QueryStringBehavior>${policy.QueryStringBehavior}</QueryStringBehavior><QueryStrings><Quantity>0</Quantity></QueryStrings></QueryStringsConfig>`))
      }
      if (op === 'list-functions') {
        return answer(xml('FunctionList', `<Items>${state.functions.map((fn) => `<FunctionSummary>${tag('Name', fn.Name)}${tag('Status', fn.Status)}<FunctionConfig>${tag('Comment', fn.Comment)}${tag('Runtime', fn.Runtime)}</FunctionConfig><FunctionMetadata>${tag('FunctionARN', fn.FunctionARN)}${tag('Stage', fn.Stage)}${tag('LastModifiedTime', fn.LastModifiedTime)}${tag('CreatedTime', fn.CreatedTime)}</FunctionMetadata></FunctionSummary>`).join('')}</Items>`))
      }
      if (op === 'describe-function') {
        const fn = state.functions.find((item) => item.Name === params.Name)
        if (!fn) return refused('The specified function does not exist.', 404)
        if (params.Stage === 'LIVE' && fn.Status === 'UNPUBLISHED') {
          return refused('The specified function does not exist.', 404)
        }
        return answer(xml('FunctionSummary', `${tag('Name', fn.Name)}${tag('Status', fn.Status)}<FunctionConfig>${tag('Comment', fn.Comment)}${tag('Runtime', fn.Runtime)}</FunctionConfig><FunctionMetadata>${tag('FunctionARN', fn.FunctionARN)}${tag('Stage', params.Stage || 'DEVELOPMENT')}${tag('LastModifiedTime', fn.LastModifiedTime)}${tag('CreatedTime', fn.CreatedTime)}</FunctionMetadata>`))
      }
      if (op === 'get-function') {
        const fn = state.functions.find((item) => item.Name === params.Name)
        if (!fn) return refused('The specified function does not exist.', 404)
        if (params.Stage === 'LIVE' && fn.Status === 'UNPUBLISHED') {
          return refused('The specified function does not exist.', 404)
        }
        return answer(fn.Code)
      }
      if (op === 'publish-function') {
        const fn = state.functions.find((item) => item.Name === params.Name)
        if (!fn) return refused('The specified function does not exist.', 404)
        fn.Status = 'UNASSOCIATED'
        return answer(xml('FunctionSummary', `${tag('Name', fn.Name)}${tag('Status', fn.Status)}<FunctionMetadata>${tag('Stage', 'LIVE')}</FunctionMetadata>`))
      }
      return refused(`unknown action ${op}`)
    },
  })
  return { state, calls }
}

beforeEach(() => {
  localStorage.clear()
})

describe('CloudFront distributions', () => {
  it('lists distributions and enables, disables and deletes a row', async () => {
    const user = userEvent.setup()
    const { calls, state } = cloudfrontFetch()
    renderAt(<App />, ['/cloudfront/home?region=us-east-1'])

    expect(await screen.findByText('E1DISTRIBUTION')).toBeTruthy()
    expect(screen.getByText('site distribution')).toBeTruthy()
    expect(screen.getByText('cdn.example.com')).toBeTruthy()
    expect(screen.getByText('d111111abcdef8.cloudfront.net')).toBeTruthy()

    const row = screen.getByText('E1DISTRIBUTION').closest('tr')
    await user.click(within(row).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'Disable' }))
    await waitFor(() => {
      expect(calls.some((call) => call.operation === 'update-distribution' && call.params.Enabled === 'false')).toBe(true)
    })
    expect(await screen.findByText('Disabled')).toBeTruthy()

    const disabledRow = screen.getByText('E1DISTRIBUTION').closest('tr')
    await user.click(within(disabledRow).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(calls.some((call) => call.operation === 'delete-distribution')).toBe(true)
    })
    expect(state.deleted).toContain('E1DISTRIBUTION')
  })

  it('opens a distribution and shows its general, origins and behaviors tabs', async () => {
    const user = userEvent.setup()
    cloudfrontFetch()
    renderAt(<App />, ['/cloudfront/distributions/E1DISTRIBUTION?region=us-east-1'])

    expect(await screen.findByRole('heading', { name: 'E1DISTRIBUTION' })).toBeTruthy()
    expect(await screen.findByText('site distribution')).toBeTruthy()
    expect(screen.getByText(/Viewer-certificate fields are read-only/)).toBeTruthy()
    expect(screen.getAllByText('d111111abcdef8.cloudfront.net').length).toBeGreaterThan(0)
    expect(
      screen.getByText('https://ministack.example.com/_emuplane/cloudfront/d111111abcdef8/'),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy viewer URL' })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: 'Copy distribution domain name' }).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('tab', { name: 'Origins' }))
    expect(await screen.findByText('site.s3.amazonaws.com')).toBeTruthy()
    expect(screen.getByText('OAC1')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Behaviors' }))
    expect(await screen.findByText('/images/*')).toBeTruthy()
    expect(screen.getByText('ORP-POLICY')).toBeTruthy()
  })

  it('lists invalidations, creates one and shows its details', async () => {
    const user = userEvent.setup()
    const { calls } = cloudfrontFetch()
    renderAt(<App />, ['/cloudfront/distributions/E1DISTRIBUTION?region=us-east-1'])
    await user.click(await screen.findByRole('tab', { name: 'Invalidations' }))

    expect(await screen.findByText('IDELIVERY1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create invalidation' }))
    const createDialog = await screen.findByRole('dialog')
    await user.type(within(createDialog).getByLabelText(/Object paths to invalidate/), '/index.html\n/assets/*')
    await user.click(within(createDialog).getByRole('button', { name: 'Create invalidation' }))
    await waitFor(() => {
      expect(calls.some((call) => call.operation === 'create-invalidation')).toBe(true)
    })

    const row = screen.getByText('IDELIVERY1').closest('tr')
    await user.click(within(row).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'View details' }))
    expect(await screen.findByText('/index.html')).toBeTruthy()
    expect(screen.getByText('ref-1')).toBeTruthy()
  })

  it('shows distribution tags and saves an edit', async () => {
    const user = userEvent.setup()
    const { calls } = cloudfrontFetch()
    renderAt(<App />, ['/cloudfront/distributions/E1DISTRIBUTION?region=us-east-1'])
    await user.click(await screen.findByRole('tab', { name: 'Tags' }))

    expect(await screen.findByText('environment')).toBeTruthy()
    expect(screen.getByText('prod')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Manage tags' }))
    await user.click(screen.getByRole('button', { name: 'Add tag' }))
    const inputs = screen.getAllByPlaceholderText('Key')
    await user.type(inputs[1], 'team')
    const values = screen.getAllByPlaceholderText('Value')
    await user.type(values[1], 'platform')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => {
      const sent = calls.find((call) => call.operation === 'tag-resource')
      expect(sent?.params.Tags).toContain('team=platform')
    })
  })
})

describe('CloudFront policies', () => {
  it('lists managed and custom policies and switches tabs', async () => {
    const user = userEvent.setup()
    cloudfrontFetch()
    renderAt(<CloudFrontPolicies />, ['/cloudfront/policies?region=us-east-1'])

    expect(await screen.findByText('site-origin-request')).toBeTruthy()
    expect(screen.getByText('Managed-AllViewer')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Response headers' }))
    expect(await screen.findByText('site-headers')).toBeTruthy()
    expect(screen.getByText('Managed-SecurityHeadersPolicy')).toBeTruthy()
  })

  it('opens a policy detail from the list', async () => {
    const user = userEvent.setup()
    cloudfrontFetch()
    renderAt(<CloudFrontPolicies />, ['/cloudfront/policies?region=us-east-1'])
    expect(await screen.findByText('site-origin-request')).toBeTruthy()

    const row = screen.getByText('site-origin-request').closest('tr')
    await user.click(within(row).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'View details' }))
    const policyDialog = await screen.findByRole('dialog')
    expect(await within(policyDialog).findByText(/Query string behavior/)).toBeTruthy()
    expect(within(policyDialog).getByText(/allViewer/)).toBeTruthy()
  })

  it('lists cache policies and creates, edits and deletes a custom policy', async () => {
    const user = userEvent.setup()
    const { calls, state } = cloudfrontFetch()
    renderAt(<CloudFrontPolicies />, ['/cloudfront/policies?region=us-east-1'])

    await user.click(await screen.findByRole('tab', { name: 'Cache' }))
    expect(await screen.findByText('site-cache')).toBeTruthy()
    expect(screen.getByText('Managed-CachingOptimized')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create policy' }))
    const createDialog = await screen.findByRole('dialog')
    await user.type(within(createDialog).getByLabelText('Name'), 'new-cache-policy')
    await user.clear(within(createDialog).getByLabelText('Minimum TTL (seconds)'))
    await user.type(within(createDialog).getByLabelText('Minimum TTL (seconds)'), '30')
    await user.click(within(createDialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const sent = calls.find((call) => call.operation === 'create-cache-policy')
      expect(sent?.params.Name).toBe('new-cache-policy')
      expect(sent?.params.MinTTL).toBe('30')
    })
    expect(await screen.findByText('new-cache-policy')).toBeTruthy()

    const managedRow = screen.getByText('Managed-CachingOptimized').closest('tr')
    await user.click(within(managedRow).getByRole('radio'))
    expect(screen.getByRole('button', { name: 'Edit' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Delete' }).disabled).toBe(true)

    const row = screen.getByText('site-cache').closest('tr')
    await user.click(within(row).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await waitFor(() => {
      expect(screen.getByDisplayValue('site-cache')).toBeTruthy()
    })
    const nameInput = screen.getByDisplayValue('site-cache')
    await user.clear(nameInput)
    await user.type(nameInput, 'renamed-cache-policy')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      const sent = calls.find((call) => call.operation === 'update-cache-policy')
      expect(sent?.params.Name).toBe('renamed-cache-policy')
    })
    expect(await screen.findByText('renamed-cache-policy')).toBeTruthy()

    const updatedRow = screen.getByText('renamed-cache-policy').closest('tr')
    await user.click(within(updatedRow).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(calls.some((call) => call.operation === 'delete-cache-policy')).toBe(true)
    })
    expect(state.caches.some((item) => item.Name === 'renamed-cache-policy')).toBe(false)
  })

  it('creates and deletes an origin request policy', async () => {
    const user = userEvent.setup()
    const { calls } = cloudfrontFetch()
    renderAt(<CloudFrontPolicies />, ['/cloudfront/policies?region=us-east-1'])

    await user.click(screen.getByRole('button', { name: 'Create policy' }))
    const dialog = await screen.findByRole('dialog')
    await user.type(within(dialog).getByLabelText('Name'), 'new-origin-policy')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const sent = calls.find((call) => call.operation === 'create-origin-request-policy')
      expect(sent?.params.Name).toBe('new-origin-policy')
      expect(sent?.params.HeaderBehavior).toBe('none')
    })
    expect(await screen.findByText('new-origin-policy')).toBeTruthy()
  })
})

describe('CloudFront functions', () => {
  it('lists functions, opens one and publishes it', async () => {
    const user = userEvent.setup()
    const { calls } = cloudfrontFetch()
    renderAt(<App />, ['/cloudfront/functions?region=us-east-1'])

    const link = await screen.findByRole('link', { name: 'site-origin-gate' })
    await user.click(link)
    expect(await screen.findByRole('heading', { name: 'site-origin-gate' })).toBeTruthy()
    expect(await screen.findByText(/function handler/)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Publish' }))
    await waitFor(() => {
      expect(calls.some((call) => call.operation === 'publish-function')).toBe(true)
    })
  })
})

describe('CloudFront origin access controls', () => {
  it('lists, creates, edits and deletes an origin access control', async () => {
    const user = userEvent.setup()
    const { calls, state } = cloudfrontFetch()
    renderAt(<App />, ['/cloudfront/origin-access?region=us-east-1'])

    expect(await screen.findByText('site-oac')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Create access control' }))
    const createDialog = await screen.findByRole('dialog')
    await user.type(within(createDialog).getByLabelText('Name'), 'new-oac')
    await user.click(within(createDialog).getByRole('button', { name: 'Create' }))
    await waitFor(() => {
      const sent = calls.find((call) => call.operation === 'create-origin-access-control')
      expect(sent?.params.Name).toBe('new-oac')
    })
    expect(await screen.findByText('new-oac')).toBeTruthy()

    const row = screen.getByText('site-oac').closest('tr')
    await user.click(within(row).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'Edit' }))
    await waitFor(() => {
      expect(screen.getByDisplayValue('site-oac')).toBeTruthy()
    })
    const nameInput = screen.getByDisplayValue('site-oac')
    await user.clear(nameInput)
    await user.type(nameInput, 'renamed-oac')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    await waitFor(() => {
      const sent = calls.find((call) => call.operation === 'update-origin-access-control')
      expect(sent?.params.Name).toBe('renamed-oac')
    })
    expect(await screen.findByText('renamed-oac')).toBeTruthy()

    const updatedRow = screen.getByText('renamed-oac').closest('tr')
    await user.click(within(updatedRow).getByRole('radio'))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    const deleteDialog = await screen.findByRole('dialog')
    await user.click(within(deleteDialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      expect(calls.some((call) => call.operation === 'delete-origin-access-control')).toBe(true)
    })
    expect(state.oacs.some((item) => item.Name === 'renamed-oac')).toBe(false)
  })
})
