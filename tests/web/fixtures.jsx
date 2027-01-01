// Shared fixtures for the console suite: one API picture, one fetch stub, for both smoke and s3 tests.

import { vi } from 'vitest'
import { render } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { I18nProvider } from '@cloudscape-design/components/i18n'
import enMessages from '@cloudscape-design/components/i18n/messages/all.en'
import { SessionProvider } from '../../web/src/context'
import { TOUR_STORAGE_KEY } from '../../web/src/tours'

export const META = {
  product: 'Emuplane',
  version: '0.7.0',
  backend: 'MiniStack',
  backend_id: 'ministack',
  backend_logo: '/backends/ministack.png',
  api_version: 'v1',
  emulator_version: '1.5.37',
  me: {
    user: 'mathewmusango',
    account: '111111111111',
    alias: 'mathewmusango',
    role: 'root',
    name: 'MiniStack Local Account',
    color: '#d13212',
    status: 'active',
  },
  accounts: [
    {
      account_id: '111111111111',
      alias: 'mathewmusango',
      name: 'MiniStack Local Account',
      color: '#d13212',
      users: 1,
    },
    {
      account_id: '161418427515',
      alias: 'musangomathew',
      name: 'MiniStack Local Account',
      color: '#d13212',
      users: 1,
    },
  ],
  platform_admin: true,
  regions: ['us-east-1', 'us-west-2'],
  all_regions: ['us-east-1', 'us-west-2'],
  gateway: 'https://ministack.example.com',
  console: 'https://emuplane.example.com',
  uptime_seconds: 60,
}

export const ACTIONS = {
  services: {
    s3: {
      description: 'Buckets and objects.',
      operations: [
        {
          id: 'create-bucket',
          label: 'Create bucket',
          cli: 'aws s3 mb s3://<bucket>',
          params: [{ name: 'Bucket', label: 'Bucket name', required: true, type: 'text' }],
        },
      ],
    },
    iam: {
      description: 'Users, access keys and attached policies.',
      operations: [
        {
          id: 'list-users',
          label: 'List users',
          cli: 'aws iam list-users',
          params: [],
        },
      ],
    },
  },
  // The emulator's own grouping: most of these have no console page, and the menu leaves them out.
  groups: [
    { label: 'Core', services: ['athena', 'iam', 's3', 'states', 'sts'] },
  ],
}

export const RESPONSES = {
  '/api/meta': META,
  '/api/auth/login': {
    ok: true,
    token: 'login-token',
    mfa_required: false,
    user: 'root@example.com',
    account: '111111111111',
    alias: 'mathewmusango',
    role: 'root',
  },
  '/api/auth/mfa': { ok: true },
  '/api/auth/remember': {
    ok: true,
    token: 'test-token',
    user: 'mathewmusango',
    account: '111111111111',
    alias: 'mathewmusango',
    role: 'root',
  },
  '/api/services': { s3: { emuplane: true } },
  '/api/actions': ACTIONS,
  '/api/users': [
    {
      account_id: '111111111111',
      alias: 'mathewmusango',
      name: 'Mathew Musango',
      regions: ['us-east-1'],
      global_admin: true,
      default_admin: false,
      disabled: false,
      users: [{ username: 'mathewmusango', role: 'root' }],
    },
  ],
  '/api/nodes': [],
  '/api/settings': { signup_enabled: true },
  '/api/accounts/me': {
    user: 'mathewmusango',
    account: '111111111111',
    alias: 'mathewmusango',
    role: 'root',
    name: 'MiniStack Local Account',
    color: '#d13212',
    status: 'active',
    contact: {
      full_name: 'MiniStack Local',
      company: '',
      address: '1 Localhost Lane',
      city: 'Local',
      postal: '00000',
      country: 'US',
      phone: '+10000000000',
      website: '',
    },
    email: 'mathew@example.com',
  },
  '/api/account': {
    account_id: '111111111111',
    alias: 'mathewmusango',
    name: 'MiniStack Local Account',
    contact: {
      full_name: 'MiniStack Local',
      company: '',
      address: '1 Localhost Lane',
      city: 'Local',
      postal: '00000',
      country: 'US',
      phone: '+10000000000',
      website: '',
    },
    color: '#d13212',
    status: 'active',
    created_at: '2025-01-01 00:00:00Z',
    suspended_at: null,
    delete_after: null,
    close_days: 60,
    disabled: false,
    regions: ['us-east-1', 'us-west-2'],
    can_edit: true,
    can_close: true,
  },
  '/api/credentials': {
    account: '111111111111',
    user: 'mathewmusango',
    max_keys: 2,
    keys: [
      {
        name: 'laptop-cli',
        access_key_id: 'AKIDEXAMPLE00000001',
        masked: 'AKIA••••••••MPLE',
        masked_secret: '••••••••••••',
        created_at: '2026-11-05 09:00:00Z',
      },
      {
        name: 'ci-pipeline',
        access_key_id: 'AKIDEXAMPLE00000002',
        masked: 'AKIA••••••••MPLE',
        masked_secret: '••••••••••••',
        created_at: '2026-11-05 10:00:00Z',
      },
    ],
  },
  '/api/browse': {
    account: '111111111111',
    region: 'us-east-1',
    regions: ['us-east-1', 'us-west-2'],
    service: 's3',
    resources: [
      {
        name: 'logs-bucket',
        kind: 'bucket',
        region: 'us-east-1',
        owner: { account: '111111111111', user: 'mathewmusango' },
        detail: {},
      },
    ],
  },
  '/api/s3/objects': {
    bucket: 'logs-bucket',
    objects: [
      { key: 'reports/2026.csv', size: '12', modified: '2026-11-04T00:00:00Z' },
    ],
  },
  '/api/s3/object': {
    ok: true,
    key: 'reports/2026.csv',
    body: 'date,total\n2026-01-01,10',
    binary: false,
    size: 24,
    content_type: 'text/csv',
    etag: 'd41d8cd98f00b204e9800998ecf8427e',
    last_modified: 'Mon, 16 Nov 2026 13:06:12 GMT',
    truncated: false,
    region: 'us-east-1',
  },
  // HeadBucket: the bucket's own region, which may not be the one asked with.
  '/api/s3/bucket-head': (url) => {
    const bucket = new URL(url, 'http://console').searchParams.get('bucket') || ''
    return {
      ok: true,
      exists: true,
      status: 200,
      region: bucket.startsWith('west') ? 'us-west-2' : 'us-east-1',
    }
  },
  '/api/s3/bucket-documents': {
    ok: true,
    bucket: 'logs-bucket',
    documents: {
      lifecycle: null,
      cors: null,
      policy: '<Policy><Statement><Effect>Allow</Effect></Statement></Policy>',
      acl: null,
      logging: null,
      notifications: null,
      website: null,
      replication: null,
      versions: '<ListVersionsResult><Name>logs-bucket</Name></ListVersionsResult>',
    },
    // What S3 lets the page write, as the control reports it.
    editable: {
      lifecycle: { delete: true, kind: 'xml', root: 'LifecycleConfiguration' },
      cors: { delete: true, kind: 'xml', root: 'CORSConfiguration' },
      policy: { delete: true, kind: 'json', root: '' },
      acl: { delete: false, kind: 'xml', root: 'AccessControlPolicy' },
      logging: { delete: true, kind: 'xml', root: 'BucketLoggingStatus' },
      notifications: { delete: true, kind: 'xml', root: 'NotificationConfiguration' },
      website: { delete: true, kind: 'xml', root: 'WebsiteConfiguration' },
      replication: { delete: true, kind: 'xml', root: 'ReplicationConfiguration' },
    },
  },
  '/api/s3/table-buckets': {
    ok: true,
    status: 200,
    items: [
      {
        arn: 'arn:aws:s3tables:us-east-1:111111111111:bucket/analytics-tables',
        name: 'analytics-tables',
        createdAt: '2026-11-16T09:00:00Z',
      },
    ],
  },
  '/api/s3/object-meta': {
    ok: true,
    status: 200,
    bucket: 'logs-bucket',
    key: 'reports/2026.csv',
    tags: [{ Key: 'stage', Value: 'prod' }],
    annotations: [
      { name: 'note', size: '8', modified: '2026-11-16T13:06:12Z', etag: 'abc123' },
    ],
    retention: null,
    legal_hold: null,
    errors: {},
  },
  '/api/s3/object-annotation': {
    ok: true,
    status: 200,
    name: 'note',
    body: 'the note',
  },
  '/api/s3/file-systems': {
    ok: true,
    status: 200,
    items: [
      {
        fileSystemId: 'fs-0123456789abcdef',
        name: '',
        bucket: 'logs-bucket',
        status: 'available',
        creationTime: 1794822084,
      },
    ],
  },
  // Three sections from one path, so the fixture answers per query section.
  '/api/s3/access-points': (url) => {
    const section = new URL(url, 'http://console').searchParams.get('section') || 'general'
    if (section === 'multi-region') {
      return {
        ok: true,
        status: 200,
        section,
        region: 'us-west-2',
        access_points: [
          {
            name: 'world-point',
            alias: 'world-point.mrap',
            arn: 'arn:aws:s3::111111111111:accesspoint/world-point.mrap',
            network_origin: 'Internet',
            vpc_id: '',
            created: '2026-11-16T09:00:00Z',
            status: 'READY',
            bucket: '',
            buckets: [
              { bucket: 'logs-bucket', region: 'us-east-1' },
              { bucket: 'west-bucket', region: 'us-west-2' },
            ],
            region: 'us-west-2',
          },
        ],
      }
    }
    if (section === 'object-lambda') {
      return {
        ok: true,
        status: 200,
        section,
        region: 'us-east-1',
        access_points: [
          {
            name: 'lambda-point',
            alias: 'lambda-point-7hkw2mx4alias',
            arn: 'arn:aws:s3-object-lambda:us-east-1:111111111111:accesspoint/lambda-point',
            network_origin: 'Internet',
            vpc_id: '',
            created: '2026-11-16T09:00:00Z',
            status: 'READY',
            bucket: '',
            buckets: [],
            region: 'us-east-1',
          },
        ],
      }
    }
    return {
      ok: true,
      status: 200,
      section,
      region: 'us-east-1',
      access_points: [
        {
          name: 'reports-point',
          alias: 'reports-point-4ud6rlwts3alias',
          arn: 'arn:aws:s3:us-east-1:111111111111:accesspoint/reports-point',
          network_origin: 'Internet',
          vpc_id: '',
          created: '2026-11-16T09:00:00Z',
          status: 'READY',
          bucket: 'logs-bucket',
          buckets: [],
          region: 'us-east-1',
        },
      ],
    }
  },
  // A listing is not a detail, so the row view has its own answer per section.
  '/api/s3/access-point-detail': (url) => {
    const params = new URL(url, 'http://console').searchParams
    if (params.get('section') === 'multi-region') {
      return {
        ok: true,
        section: 'multi-region',
        name: params.get('name') || 'world-point',
        alias: 'world-point.mrap',
        arn: 'arn:aws:s3::111111111111:accesspoint/world-point.mrap',
        state: 'READY',
        created: '2026-11-16T09:00:00Z',
        region: 'us-west-2',
        buckets: [
          { bucket: 'logs-bucket', region: 'us-east-1' },
          { bucket: 'west-bucket', region: 'us-west-2' },
        ],
        routes: [
          { bucket: 'logs-bucket', region: 'us-east-1', traffic: '100' },
          { bucket: 'west-bucket', region: 'us-west-2', traffic: '100' },
        ],
        policy: '{"Version":"2012-10-17","Statement":[]}',
        errors: {},
      }
    }
    return {
      ok: true,
      section: 'object-lambda',
      name: 'lambda-point',
      alias: 'lambda-point-7hkw2mx4alias',
      state: 'READY',
      created: '2026-11-16T09:00:00Z',
      region: 'us-east-1',
      configuration:
        '<Configuration><SupportingAccessPoint>arn:aws:s3:us-east-1:111111111111:accesspoint/reports-point</SupportingAccessPoint></Configuration>',
      policy: null,
      errors: {},
    }
  },
  '/api/s3/access-point-policy': (url) => {
    const section = new URL(url, 'http://console').searchParams.get('section')
    // A Multi-Region access point's policy is its own resource, read from the Multi-Region region.
    if (section === 'multi-region') {
      return {
        ok: true,
        status: 200,
        name: 'world-point',
        policy: '{"Version":"2012-10-17","Statement":[]}',
      }
    }
    if (section === 'object-lambda') {
      return {
        ok: true,
        status: 200,
        name: 'lambda-point',
        policy: '{"Version":"2012-10-17","Statement":[]}',
      }
    }
    return { ok: true, status: 200, name: 'reports-point', policy: null }
  },
  '/api/s3/mrap-delete': {
    ok: true,
    status: 200,
    name: 'world-point',
    created: true,
    operation: {
      token: 'arn:aws:s3:us-west-2:111111111111:async-request/mrap/delete/7c1d2e',
      operation: 'DeleteMultiRegionAccessPoint',
      status: 'SUCCEEDED',
      created: '2026-11-16T13:05:00Z',
      name: 'world-point',
      buckets: [],
      results: [
        { region: 'us-east-1', status: 'SUCCEEDED' },
        { region: 'us-west-2', status: 'SUCCEEDED' },
      ],
      error: null,
    },
  },
  '/api/s3/mrap-policy': {
    ok: true,
    status: 200,
    name: 'world-point',
    created: true,
    operation: {
      token: 'arn:aws:s3:us-west-2:111111111111:async-request/mrap/put-policy/9a4b1f',
      operation: 'PutMultiRegionAccessPointPolicy',
      status: 'SUCCEEDED',
      created: '2026-11-16T13:06:00Z',
      name: 'world-point',
      buckets: [],
      results: [{ region: 'us-east-1', status: 'SUCCEEDED' }],
      error: null,
    },
  },
  '/api/s3/mrap-routes': {
    ok: true,
    status: 200,
    arn: 'arn:aws:s3::111111111111:accesspoint/world-point.mrap',
  },
  '/api/s3/access-point-delete': { ok: true, status: 204, name: 'reports-point' },
  '/api/s3/access-point-policy-edit': {
    ok: true,
    status: 200,
    name: 'reports-point',
    policy: null,
  },
  // A Multi-Region create answers with the operation its token names, never with a persisted status.
  '/api/s3/mrap': {
    ok: true,
    status: 200,
    name: 'new-world-point',
    created: true,
    operation: {
      token: 'arn:aws:s3:us-west-2:111111111111:async-request/mrap/create/2f8a1c',
      operation: 'CreateMultiRegionAccessPoint',
      status: 'SUCCEEDED',
      created: '2026-11-16T13:00:00Z',
      name: 'new-world-point',
      buckets: ['logs-bucket', 'west-bucket'],
      results: [
        { region: 'us-east-1', status: 'SUCCEEDED' },
        { region: 'us-west-2', status: 'SUCCEEDED' },
      ],
      error: null,
    },
  },
  '/api/s3/bucket-settings': {
    ok: true,
    bucket: 'logs-bucket',
    settings: {
      ownership: 'BucketOwnerPreferred',
      block_public_access: {
        BlockPublicAcls: false,
        IgnorePublicAcls: true,
        BlockPublicPolicy: true,
        RestrictPublicBuckets: true,
      },
      public_access_block_configured: true,
      versioning: true,
      versioning_status: 'Enabled',
      mfa_delete: 'Disabled',
      mfa_delete_source: 'control',
      created: '2026-11-16T09:00:00.000Z',
      tags: [{ Key: 'team', Value: 'platform' }],
      encryption: 'aws:kms',
      bucket_key: true,
      object_lock: false,
    },
  },
}

const BROWSE_BY_SERVICE = {
  ec2: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'ec2',
    resources: [
      {
        name: 'vpc-0123456789abcdef0',
        kind: 'vpc',
        detail: { cidr: '10.0.0.0/16', default: 'false' },
      },
      {
        name: 'subnet-0123456789abcdef0',
        kind: 'subnet',
        detail: {
          vpc: 'vpc-0123456789abcdef0',
          cidr: '10.0.1.0/24',
          az: 'us-east-1a',
        },
      },
      {
        name: 'subnet-0123456789abcdef1',
        kind: 'subnet',
        detail: {
          vpc: 'vpc-0123456789abcdef0',
          cidr: '10.0.2.0/24',
          az: 'us-east-1b',
        },
      },
      {
        name: 'default',
        kind: 'security group',
        detail: { id: 'sg-0123456789abcdef0' },
      },
    ],
  },
  iam: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'iam',
    resources: [
      {
        name: 's3files',
        kind: 'role',
        detail: { arn: 'arn:aws:iam::111111111111:role/s3files' },
      },
      {
        name: 'lambda-role',
        kind: 'role',
        detail: { arn: 'arn:aws:iam::111111111111:role/lambda-role' },
      },
    ],
  },
  sqs: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'sqs',
    resources: [
      {
        name: 'ops-queue',
        kind: 'queue',
        detail: {
          arn: 'arn:aws:sqs:us-east-1:111111111111:ops-queue',
          url: 'https://sqs.us-east-1.amazonaws.com/111111111111/ops-queue',
        },
      },
    ],
  },
  sns: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'sns',
    resources: [
      {
        name: 'ops-topic',
        kind: 'topic',
        detail: { arn: 'arn:aws:sns:us-east-1:111111111111:ops-topic' },
      },
    ],
  },
  lambda: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'lambda',
    resources: [
      {
        name: 'metrics-writer',
        kind: 'function',
        detail: { arn: 'arn:aws:lambda:us-east-1:111111111111:function:metrics-writer' },
      },
    ],
  },
  kinesis: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'kinesis',
    resources: [
      {
        name: 'ops-stream',
        kind: 'stream',
        detail: { arn: 'arn:aws:kinesis:us-east-1:111111111111:stream/ops-stream' },
      },
    ],
  },
  events: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'events',
    resources: [
      {
        name: 'ops-bus',
        kind: 'event bus',
        detail: { arn: 'arn:aws:events:us-east-1:111111111111:event-bus/ops-bus' },
      },
    ],
  },
  logs: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'logs',
    resources: [
      {
        name: '/aws/lambda/metrics-writer',
        kind: 'log group',
        detail: {},
      },
    ],
  },
  secretsmanager: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'secretsmanager',
    resources: [
      {
        name: 'dockerhub-credential',
        kind: 'secret',
        detail: {
          arn: 'arn:aws:secretsmanager:us-east-1:111111111111:secret:dockerhub-credential-AbCdEf',
        },
      },
    ],
  },
  cloudformation: {
    account: '111111111111',
    region: 'us-east-1',
    service: 'cloudformation',
    resources: [
      {
        name: 'console-demo',
        kind: 'stack',
        detail: { state: 'CREATE_COMPLETE' },
      },
      {
        name: 'console-demo-set',
        kind: 'stack set',
        detail: {},
      },
    ],
  },
}

/** Install the fetch stub: a fixture is the answer, or a function of the request URL. */
export const installFetch = (overrides = {}) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url, init) => {
      const path = String(url).split('?')[0]
      let answer = overrides[path] ?? RESPONSES[path] ?? {}
      if (path === '/api/browse' && !overrides[path]) {
        const service = new URL(String(url), 'http://console').searchParams.get('service') || 's3'
        if (service !== 's3') {
          answer = BROWSE_BY_SERVICE[service] || {
            account: '111111111111',
            region: 'us-east-1',
            service,
            resources: [],
          }
        }
      }
      // An override may answer asynchronously (a promise) to model a request still on the wire.
      const resolved = await (typeof answer === 'function' ? answer(String(url), init) : answer)
      return {
        ok: true,
        status: 200,
        text: async () => JSON.stringify(resolved),
      }
    }),
  )

export const renderAt = (element, entries = ['/'], { tour = false } = {}) => {
  if (!tour) {
    try {
      // Unrelated tests opt out of the guided tour so its spotlight never sits over the page they drive.
      localStorage.setItem(
        TOUR_STORAGE_KEY,
        JSON.stringify({ lastSeen: META.version, seen: [], optedOut: true }),
      )
    } catch {
      // storage denied: nothing to seed
    }
  }
  return render(
    <MemoryRouter initialEntries={entries}>
      <I18nProvider messages={[enMessages]}>
        <SessionProvider>{element}</SessionProvider>
      </I18nProvider>
    </MemoryRouter>,
  )
}
