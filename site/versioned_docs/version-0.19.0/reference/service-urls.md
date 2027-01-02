---
sidebar_position: 5
title: Service URLs
---

Every public URL Emuplane hands back starts at the gateway. Gateway paths live
under `/_emuplane/<service>/…`; the two AWS-shaped forms stay as AWS shapes
because SDKs and Docker build them: its resource paths and its host-name fields.

| Service | Canonical pattern | Returned in |
| --- | --- | --- |
| API Gateway | `<gateway>/_emuplane/execute-api/<apiId>[/<stage>][/<path>]` | v2 `apiEndpoint`, the console's Invoke URL (`$default` omits the stage) |
| Lambda Function URL | `<gateway>/_emuplane/lambda-url/<urlId>/[<path>]` | `FunctionUrlConfig.FunctionUrl`, the console's Function URL |
| Lambda Web | `<gateway>/_emuplane/lambda-web/<urlId>/[<path>]` | web function targets |
| AppSync | `<gateway>/_emuplane/appsync/<apiId>/graphql` | `uris.GRAPHQL` |
| ALB | `<gateway>/_emuplane/alb/<name>/[<path>]` | `DNSName` |
| CloudFront | `<gateway>/_emuplane/cloudfront/<label>/[<path>]` | the console's Viewer URL; the returned `DomainName` stays the distribution's identity |
| OpenSearch Serverless | `<gateway>/_emuplane/aoss/<collection>/<region>/[<path>]` | `collectionEndpoint`, `dashboardEndpoint` (`/_dashboards`) |
| SQS | `<gateway>/<account>/<region>/<name>` | `QueueUrl`, `QueueUrls` |
| ECR | `<gateway>/<account>/<region>/<repository>` | `repositoryUri`, `proxyEndpoint` (registry `/v2/<account>/<region>/<repository>`, `downloadUrl`) |
| S3 | `<gateway>/<bucket>/<key>` | path-style addressing |

The emulator's own path forms stay accepted as aliases: `/_aws/execute-api/…`,
`/_aws/lambda-url/…`, `/_aws/lambda-web/…`, `/v1/apis/<apiId>/graphql`,
`/_alb/<name>/…` and the legacy `/restapis/<apiId>/<stage>/_user_request_/…`.
The AWS host shapes (`<id>.execute-api.<region>.<host>`, `<id>.lambda-url.<region>.<host>`,
`<id>.appsync-api.<region>.<host>`, `<label>.cloudfront.<host>`, `<collection>.<region>.aoss.<host>`,
`<name>.<region>.elb.amazonaws.com`) stay accepted too.

The gateway maps each canonical path to the emulator route it names; the console
computes the same strings from `meta.gateway` and shows every URL with a copy icon.
The gateway's own internal routes (`/_emuplane/traffic`) are not public URLs and are
never handed out.
