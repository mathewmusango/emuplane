import { describe, expect, it } from 'vitest'
import {
  albUrl,
  aossCollectionUrl,
  appSyncGraphqlUrl,
  cloudFrontViewerUrl,
  executeApiUrl,
  lambdaFunctionUrl,
} from '../../web/src/gatewayUrls'

const META = { gateway: 'https://emuplane.example.com/' }
const BASE = 'https://emuplane.example.com'

describe('gateway URL patterns', () => {
  it('puts every gateway-minted URL under /_emuplane/<service>/', () => {
    expect(executeApiUrl(META, 'abc123')).toBe(`${BASE}/_emuplane/execute-api/abc123`)
    expect(executeApiUrl(META, 'abc123', '$default')).toBe(`${BASE}/_emuplane/execute-api/abc123`)
    expect(executeApiUrl(META, 'abc123', 'prod')).toBe(`${BASE}/_emuplane/execute-api/abc123/prod`)
    expect(lambdaFunctionUrl(META, 'https://xyz.lambda-url.us-east-1.on.aws/')).toBe(
      `${BASE}/_emuplane/lambda-url/xyz/`,
    )
    expect(cloudFrontViewerUrl(META, 'd123.cloudfront.net')).toBe(
      `${BASE}/_emuplane/cloudfront/d123/`,
    )
    expect(appSyncGraphqlUrl(META, 'https://abc.appsync-api.us-east-1.amazonaws.com/graphql')).toBe(
      `${BASE}/_emuplane/appsync/abc/graphql`,
    )
    expect(albUrl(META, 'app-lb')).toBe(`${BASE}/_emuplane/alb/app-lb`)
    expect(aossCollectionUrl(META, 'coll1', 'us-east-1')).toBe(
      `${BASE}/_emuplane/aoss/coll1/us-east-1`,
    )
  })

  it('leaves a value alone when the gateway address is missing', () => {
    expect(executeApiUrl({}, 'abc123')).toBe('')
    expect(lambdaFunctionUrl({}, 'https://xyz.lambda-url.us-east-1.on.aws/')).toBe(
      'https://xyz.lambda-url.us-east-1.on.aws/',
    )
    expect(cloudFrontViewerUrl({}, 'd123.cloudfront.net')).toBe('')
  })
})
