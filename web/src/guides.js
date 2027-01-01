// The guide line every resource page shows: where its pages are documented.

import { docUrl } from './docs'
import { hasServiceIcon } from './serviceIcons'
import { serviceLabel } from './serviceLabels'

// The coverage page a service's operations are counted on; the rest land on the map itself.
const COVERAGE = {
  account: 'account-coverage',
  acm: 'acm-coverage',
  apigateway: 'apigateway-v2-coverage',
  dynamodb: 'dynamodb-coverage',
  ec2: 'ec2-coverage',
  ecr: 'ecr-coverage',
  elasticache: 'elasticache-coverage',
  cloudfront: 'cloudfront-coverage',
  cloudformation: 'stack-operations-coverage',
  cloudwatch: 'logs-coverage',
  iam: 'iam-coverage',
  kinesis: 'kinesis-coverage',
  kms: 'kms-coverage',
  lambda: 'lambda-coverage',
  logs: 'logs-coverage',
  monitoring: 'cloudwatch-metrics-coverage',
  organizations: 'organizations-coverage',
  route53: 'route53-coverage',
  s3: 's3-coverage',
  s3files: 's3-files-coverage',
  secretsmanager: 'secretsmanager-coverage',
  sns: 'sns-coverage',
  sqs: 'sqs-coverage',
  ssm: 'ssm-coverage',
  states: 'stepfunctions-coverage',
  sts: 'sts-coverage',
  vpc: 'ec2-coverage',
}

// A page that documents this service beyond the console guide.
const EXTRA = {
  ecr: 'guides/registry',
  iam: 'next/guides/iam',
  route53: 'next/guides/route53',
  s3: 'guides/s3',
}

const EXTRA_LABEL = {
  ecr: 'pushing to the registry',
  iam: 'the IAM guide',
  route53: 'the Route 53 guide',
  s3: 'the S3 guide',
}

// The console guide is one page per area; ECR has its own section there.
const ANCHOR = {
  acm: '#acm',
  apigateway: '#api-gateway',
  ec2: '#ec2',
  ecr: '#ecr',
  elasticache: '#elasticache',
  cloudfront: '#cloudfront',
  cloudformation: '#cloudformation',
  cloudwatch: '#cloudwatch',
  iam: '#iam',
  kms: '#kms',
  monitoring: '#cloudwatch',
  lambda: '#lambda',
  organizations: '#aws-organizations',
  route53: '#route-53',
  secretsmanager: '#secrets-manager',
  vpc: '#vpc',
}

/** A service's guide, or `null` when the path is not a resource page. */
export function guideFor(pathname) {
  const service = String(pathname || '').split('/')[1]
  if (!service || !hasServiceIcon(service)) return null
  const coverage = COVERAGE[service]
  const extra = EXTRA[service]
  return {
    service,
    name: serviceLabel(service),
    consoleHref: `${docUrl('getting-started/console')}${ANCHOR[service] || ''}`,
    extra: extra ? { label: EXTRA_LABEL[service], href: docUrl(extra) } : null,
    coverageHref: docUrl(coverage ? `reference/${coverage}` : 'coverage'),
    coverageLabel: coverage ? `${serviceLabel(service)} coverage` : 'the coverage map',
  }
}
