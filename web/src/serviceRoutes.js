// Where a service's rows open: S3 Tables and S3 Files are children of S3, so they map to its pages, not `/s3tables/home`.
// IAM has its own console section, so the service opens on its dashboard rather than the generic resource page.

export const SERVICE_ROUTES = {
  // A console tool rather than an emulator service, but it opens as a page like the rest.
  cloudshell: '/shell',
  s3tables: '/s3/table-buckets',
  s3files: '/s3/files',
  iam: '/iam/dashboard',
  ecr: '/ecr/home',
  dynamodb: '/dynamodb/home',
  lambda: '/lambda/home',
  logs: '/cloudwatch/log-groups',
  account: '/organizations/account',
  // The Organizations entry is the landing page for an account with none, and AWS accounts once it has one.
  organizations: '/organizations/home',
  monitoring: '/cloudwatch/metrics',
  cloudwatch: '/cloudwatch/home',
  elasticache: '/elasticache/home',
  acm: '/acm/home',
  apigateway: '/apigateway/home',
  route53: '/route53/home',
  cloudfront: '/cloudfront/home',
  cloudformation: '/cloudformation/home',
  secretsmanager: '/secretsmanager/home',
  kms: '/kms/keys',
  ec2: '/ec2/home',
  vpc: '/vpc/home',
}

export function serviceHref(name) {
  return SERVICE_ROUTES[name] || `/${name}/home`
}
