// S3 Tables and S3 Files pages: listings, create/delete, and the detail windows.

import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const BUCKET_ARN = `arn:aws:s3tables:us-east-1:${ACCOUNT}:bucket/analytics-tables`
const FS_ID = 'fs-0123456789abcdef'

const answer = (body) => ({ ok: true, status: 200, body: JSON.stringify(body), cli: '' })

function childFetch() {
  const state = {
    namespaces: ['ops_ns'],
    tables: [
      {
        name: 'events',
        tableARN: `${BUCKET_ARN}/table/ops_ns/events`,
        namespace: ['ops_ns'],
        createdAt: '2026-11-16T09:00:00Z',
      },
    ],
    mounts: [],
    points: [],
    policy: null,
    sync: null,
    tags: [],
  }
  const posts = []
  const handler = (_url, init) => {
    const sent = JSON.parse(init.body)
    posts.push(sent)
    const params = sent.params || {}
    if (sent.service === 's3tables') {
      switch (sent.operation) {
        case 'create-table-bucket':
          return answer({ arn: `arn:aws:s3tables:us-east-1:${ACCOUNT}:bucket/${params.name}` })
        case 'get-table-bucket':
          return answer({
            name: 'analytics-tables',
            arn: BUCKET_ARN,
            createdAt: '2026-11-16T09:00:00Z',
            type: 'customer',
          })
        case 'get-table-bucket-encryption':
          return answer({ encryptionConfiguration: { sseAlgorithm: 'AES256' } })
        case 'get-table-bucket-storage-class':
          return answer({ storageClassConfiguration: { storageClass: 'STANDARD' } })
        case 'get-table-bucket-maintenance-configuration':
          return answer({ configuration: { icebergUnreferencedFileRemoval: { status: 'enabled' } } })
        case 'get-table-bucket-metrics-configuration':
          return answer({ tableBucketARN: BUCKET_ARN, id: 'metrics-1' })
        case 'get-table-bucket-policy':
          return state.policy
            ? answer({ resourcePolicy: state.policy })
            : { ok: false, status: 400, body: '{}', error: 'NotFound' }
        case 'list-tags-for-resource':
          return answer({ tags: Object.fromEntries(state.tags) })
        case 'list-namespaces':
          return answer({ namespaces: state.namespaces.map((value) => ({ namespace: [value] })) })
        case 'create-namespace':
          state.namespaces = [...state.namespaces, params.namespace]
          return answer({ namespace: [params.namespace], tableBucketARN: BUCKET_ARN })
        case 'list-tables':
          return answer({ tables: state.tables.filter((row) => row.namespace[0] === params.namespace) })
        case 'create-table':
          state.tables = [
            ...state.tables,
            {
              name: params.name,
              tableARN: `${BUCKET_ARN}/table/${params.namespace}/${params.name}`,
              namespace: [params.namespace],
              createdAt: '2026-11-16T10:00:00Z',
            },
          ]
          return answer({ tableARN: `${BUCKET_ARN}/table/${params.namespace}/${params.name}` })
        case 'put-table-bucket-policy':
          state.policy = params.resourcePolicy
          return answer({})
        default:
          return answer({})
      }
    }
    if (sent.service === 's3files') {
      switch (sent.operation) {
        case 'create-file-system':
          return answer({ fileSystemId: 'fs-new', bucket: params.bucket, status: 'available' })
        case 'get-file-system':
          return answer({
            fileSystemId: FS_ID,
            fileSystemArn: `arn:aws:s3files:us-east-1:${ACCOUNT}:file-system/${FS_ID}`,
            bucket: 'logs-bucket',
            roleArn: `arn:aws:iam::${ACCOUNT}:role/s3files`,
            status: 'available',
            creationTime: 1794822084,
            ownerId: ACCOUNT,
          })
        case 'get-file-system-policy':
          return state.policy
            ? answer({ policy: state.policy })
            : { ok: false, status: 400, body: '{}', error: 'No policy' }
        case 'put-file-system-policy':
          state.policy = params.policy
          return answer({})
        case 'get-synchronization-configuration':
          return state.sync
            ? answer(state.sync)
            : { ok: false, status: 400, body: '{}', error: 'No configuration' }
        case 'list-mount-targets':
          return answer({ mountTargets: state.mounts })
        case 'create-mount-target':
          state.mounts = [
            ...state.mounts,
            {
              mountTargetId: 'fsmt-1',
              fileSystemId: FS_ID,
              subnetId: params.subnetId,
              vpcId: 'vpc-1',
              ipv4Address: '10.0.0.10',
              status: 'available',
              securityGroups: [],
            },
          ]
          return answer(state.mounts.at(-1))
        case 'list-access-points':
          return answer({ accessPoints: state.points })
        case 'create-access-point':
          state.points = [
            ...state.points,
            {
              accessPointId: 'fsap-1',
              accessPointArn: `arn:aws:s3files:us-east-1:${ACCOUNT}:file-system/${FS_ID}/access-point/fsap-1`,
              fileSystemId: FS_ID,
              name: params.name,
              status: 'available',
            },
          ]
          return answer(state.points.at(-1))
        case 'list-tags-for-resource':
          return answer({ tags: state.tags })
        default:
          return answer({})
      }
    }
    return answer({})
  }
  return { posts, handler }
}

const install = () => {
  const { posts, handler } = childFetch()
  installFetch({ '/api/exec': handler })
  return posts
}

beforeEach(() => localStorage.clear())

// A closed Cloudscape Modal stays in the DOM, so a page action and its modal footer can share a name.
const pageButton = (name) => screen.getAllByRole('button', { name })[0]

const pick = async (user, container, placeholder, option) => {
  const trigger = within(container)
    .getAllByRole('button')
    .find((button) => button.textContent.trim() === placeholder)
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: option }))
}

describe('S3 Tables', () => {
  it('creates a table bucket from the list', async () => {
    const posts = install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/table-buckets?region=us-east-1'])
    expect(await screen.findByText('analytics-tables')).toBeTruthy()
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(0)

    await user.click(pageButton('Create table bucket'))
    const dialog = await screen.findByRole('dialog', { name: 'Create table bucket' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Name' }), 'ops-tables')
    await user.click(within(dialog).getByRole('button', { name: 'Create table bucket' }))

    await waitFor(() =>
      expect(
        posts.some(
          (post) => post.operation === 'create-table-bucket' && post.params.name === 'ops-tables',
        ),
      ).toBe(true),
    )
  })

  it('opens a table bucket, creates a namespace and a table, and edits the policy', async () => {
    const posts = install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/table-buckets/analytics-tables?region=us-east-1'])
    expect(await screen.findByText(BUCKET_ARN)).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Edit policy' }))
    const policyDialog = await screen.findByRole('dialog', { name: 'Table bucket policy' })
    fireEvent.change(within(policyDialog).getByRole('textbox', { name: /Resource policy/ }), {
      target: { value: '{"Version":"2012-10-17","Statement":[]}' },
    })
    await user.click(within(policyDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-table-bucket-policy')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Namespaces' }))
    expect(await screen.findByRole('button', { name: 'ops_ns' })).toBeTruthy()
    await user.click(
      within(screen.getByRole('button', { name: 'ops_ns' }).closest('tr')).getByRole('button', {
        name: 'Details',
      }),
    )
    const namespaceDialog = await screen.findByRole('dialog', { name: 'Namespace ops_ns' })
    await user.click(within(namespaceDialog).getByRole('button', { name: 'Close' }))
    await user.click(pageButton('Create namespace'))
    const dialog = await screen.findByRole('dialog', { name: 'Create namespace' })
    await user.type(within(dialog).getByRole('textbox', { name: 'Namespace' }), 'ops_two')
    await user.click(within(dialog).getByRole('button', { name: 'Create namespace' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-namespace')).toBe(true),
    )

    await user.click(await screen.findByRole('button', { name: 'ops_ns' }))
    expect(await screen.findByText('events')).toBeTruthy()
    await user.click(pageButton('Create table'))
    const tableDialog = await screen.findByRole('dialog', { name: 'Create table' })
    await user.type(within(tableDialog).getByRole('textbox', { name: 'Table name' }), 'metrics')
    await user.click(within(tableDialog).getByRole('button', { name: 'Create table' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-table')).toBe(true))
    await user.click(
      within(screen.getByText('events').closest('tr')).getByRole('button', { name: 'Details' }),
    )
    const detailsDialog = await screen.findByRole('dialog', { name: 'Table events' })
    await user.click(within(detailsDialog).getByRole('button', { name: 'Edit policy' }))
    expect(await screen.findByText('Table policy')).toBeTruthy()
  }, 45000)
})

describe('S3 Files', () => {
  it('creates a file system with a bucket chosen from the account', async () => {
    const posts = install()
    const user = userEvent.setup()
    renderAt(<App />, ['/s3/files?region=us-east-1'])
    expect((await screen.findAllByText(FS_ID)).length).toBeGreaterThan(0)

    await user.click(pageButton('Create file system'))
    const dialog = await screen.findByRole('dialog', { name: 'Create file system' })
    const trigger = within(dialog)
      .getAllByRole('button')
      .find((button) => button.textContent.trim() === 'Choose a bucket (e.g. logs-bucket)')
    await user.click(trigger)
    await user.click(await screen.findByRole('option', { name: 'logs-bucket' }))
    await pick(user, dialog, 'Choose an IAM role', /s3files/)
    await user.click(within(dialog).getByRole('button', { name: 'Create file system' }))
    await waitFor(() =>
      expect(
        posts.some(
          (post) =>
            post.operation === 'create-file-system' && post.params.bucket === 'logs-bucket',
        ),
      ).toBe(true),
    )
  })

  it('opens a file system, manages mount targets, access points and the policy', async () => {
    const posts = install()
    const user = userEvent.setup()
    renderAt(<App />, [`/s3/files/${FS_ID}?region=us-east-1`])
    expect(await screen.findByText('File system details')).toBeTruthy()
    expect(screen.getAllByText(FS_ID).length).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Edit policy' }))
    const policyDialog = await screen.findByRole('dialog', { name: 'File system policy' })
    fireEvent.change(within(policyDialog).getByRole('textbox', { name: /Policy/ }), {
      target: { value: '{"Version":"2012-10-17","Statement":[]}' },
    })
    await user.click(within(policyDialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'put-file-system-policy')).toBe(true),
    )

    await user.click(screen.getByRole('tab', { name: 'Mount targets' }))
    await user.click(pageButton('Create mount target'))
    const mountDialog = await screen.findByRole('dialog', { name: 'Create mount target' })
    await pick(user, mountDialog, 'Choose a subnet', /subnet-0123456789abcdef0/)
    await user.click(within(mountDialog).getByRole('button', { name: 'Create mount target' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-mount-target')).toBe(true),
    )
    expect(await screen.findByText('fsmt-1')).toBeTruthy()
    await user.click(
      within(screen.getByText('fsmt-1').closest('tr')).getByRole('button', { name: 'Details' }),
    )
    const mountDialogDetails = await screen.findByRole('dialog', {
      name: 'Mount target fsmt-1',
    })
    await user.click(within(mountDialogDetails).getByRole('button', { name: 'Close' }))

    await user.click(screen.getByRole('tab', { name: 'Access points' }))
    await user.click(pageButton('Create access point'))
    const pointDialog = await screen.findByRole('dialog', { name: 'Create access point' })
    await user.type(within(pointDialog).getByRole('textbox', { name: 'Name' }), 'ops-point')
    await user.click(within(pointDialog).getByRole('button', { name: 'Create access point' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-access-point')).toBe(true),
    )
    expect(await screen.findByText('fsap-1')).toBeTruthy()
    await user.click(
      within(screen.getByText('fsap-1').closest('tr')).getByRole('button', { name: 'Details' }),
    )
    const pointDetails = await screen.findByRole('dialog', { name: 'Access point fsap-1' })
    expect(within(pointDetails).getByText('Access point fsap-1')).toBeTruthy()
    await user.click(within(pointDetails).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('link', { name: 'fsap-1' }))
    expect(await screen.findByText('Access point details')).toBeTruthy()
  })
})
