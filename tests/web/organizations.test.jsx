// The AWS Organizations pages: the landing page and Create an organization, This AWS account,
// AWS accounts, Add an AWS account, Policies and Settings. Every action runs through /api/exec,
// so one fake organization feeds the whole suite.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { OrganizationsAccount, OrganizationsInvitations } from '../../web/src/pages/Organizations'
import { OrganizationsAccounts, OrganizationsAddAccount } from '../../web/src/pages/OrganizationsAccounts'
import { OrganizationsPolicies } from '../../web/src/pages/OrganizationsPolicies'
import { installFetch, META, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const ORG_ID = 'o-1234567890'
const ROOT_ID = 'r-abcd'
const OU_ID = 'ou-abcd-1111111111'
const OU_NAME = 'Workloads'
const POLICY_ID = 'p-console1234'
const POLICY_CONTENT = JSON.stringify(
  {
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Action: 's3:*', Resource: '*' }],
  },
  null,
  2,
)

const ORGANIZATION = {
  id: ORG_ID,
  arn: `arn:aws:organizations::${ACCOUNT}:organization/${ORG_ID}`,
  created_at: '2027-01-01 12:00:00Z',
  email: 'master@example.com',
  closed: [],
}

const refused = (type, message) => ({
  ok: false,
  status: 400,
  body: JSON.stringify({ __type: type, message }),
  error: message,
})

// `withOrganization: false` models a fresh account that has not created one yet.
const orgFetch = ({ withOrganization = true, extra = {}, role = 'root' } = {}) => {
  const organization = {
    Id: ORG_ID,
    Arn: `arn:aws:organizations::${ACCOUNT}:organization/${ORG_ID}`,
    FeatureSet: 'ALL',
    MasterAccountId: ACCOUNT,
    MasterAccountEmail: 'master@example.com',
  }
  const root = {
    Id: ROOT_ID,
    Arn: `arn:aws:organizations::${ACCOUNT}:root/${ORG_ID}/${ROOT_ID}`,
    Name: 'Root',
    PolicyTypes: [{ Type: 'SERVICE_CONTROL_POLICY', Status: 'ENABLED' }],
  }
  const units = [
    {
      Id: OU_ID,
      Arn: `arn:aws:organizations::${ACCOUNT}:ou/${ORG_ID}/${OU_ID}`,
      Name: OU_NAME,
      Path: `/${OU_NAME}/`,
    },
  ]
  const accounts = [
    {
      Id: ACCOUNT,
      Arn: `arn:aws:organizations::${ACCOUNT}:account/${ORG_ID}/${ACCOUNT}`,
      Name: 'Management Account',
      Email: 'master@example.com',
      Status: 'ACTIVE',
      JoinedMethod: 'INVITED',
      JoinedTimestamp: 1767225600,
    },
    {
      Id: '222222222222',
      Arn: `arn:aws:organizations::${ACCOUNT}:account/${ORG_ID}/222222222222`,
      Name: 'Dev',
      Email: 'dev@example.com',
      Status: 'ACTIVE',
      JoinedMethod: 'CREATED',
      JoinedTimestamp: 1767225600,
    },
  ]
  const policies = [
    {
      Id: 'p-FullAWSAccess',
      Arn: 'arn:aws:organizations::aws:policy/service_control_policy/p-FullAWSAccess',
      Name: 'FullAWSAccess',
      Description: 'Allows access to every operation',
      Type: 'SERVICE_CONTROL_POLICY',
      AwsManaged: true,
    },
    {
      Id: POLICY_ID,
      Arn: `arn:aws:organizations::${ACCOUNT}:policy/${ORG_ID}/service_control_policy/${POLICY_ID}`,
      Name: 'Deny S3',
      Description: 'Denies S3 in member accounts',
      Type: 'SERVICE_CONTROL_POLICY',
      AwsManaged: false,
    },
  ]
  const targets = [{ TargetId: ROOT_ID, Arn: root.Arn, Name: 'Root', Type: 'ROOT' }]
  const tags = {}
  const posts = []
  let organizationRecord = withOrganization ? { ...ORGANIZATION } : null

  installFetch({
    '/api/meta': {
      ...META,
      me: { ...META.me, role, organization: organizationRecord },
    },
    '/api/organizations': (_url, init) => {
      posts.push(JSON.parse(init.body || '{}'))
      organizationRecord = { ...ORGANIZATION }
      return { ...META, organization: organizationRecord }
    },
    '/api/organizations/leave': (_url, init) => {
      posts.push(JSON.parse(init.body || '{}'))
      organizationRecord = null
      return { organization: null }
    },
    '/api/organizations/accounts/close': (_url, init) => {
      const sent = JSON.parse(init.body || '{}')
      posts.push(sent)
      const closed = sent.accounts || []
      organizationRecord = {
        ...ORGANIZATION,
        closed: [...(organizationRecord?.closed || []), ...closed],
      }
      return {
        account: ACCOUNT,
        deleted: closed.includes(ACCOUNT),
        closed,
        problems: [],
        organization: organizationRecord,
      }
    },
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const params = sent.params || {}
      const ok = (body = {}) => ({ ok: true, status: 200, body: JSON.stringify(body) })
      switch (sent.operation) {
        case 'describe-organization':
          return ok({ Organization: organization })
        case 'list-roots':
          return ok({ Roots: [root] })
        case 'list-accounts':
          return ok({ Accounts: accounts })
        case 'list-organizational-units-for-parent':
          return ok({ OrganizationalUnits: params.ParentId === ROOT_ID ? units : [] })
        case 'list-accounts-for-parent':
          return ok({
            Accounts:
              params.ParentId === ROOT_ID
                ? accounts.filter(
                    (entry) => !(organizationRecord?.closed || []).includes(entry.Id),
                  )
                : [],
          })
        case 'list-parents':
          return ok({ Parents: [{ Id: ROOT_ID, Type: 'ROOT' }] })
        case 'describe-account': {
          const found = accounts.find((entry) => entry.Id === params.AccountId)
          return found ? ok({ Account: found }) : refused('AccountNotFoundException', 'no account')
        }
        case 'describe-organizational-unit': {
          const found = units.find((entry) => entry.Id === params.OrganizationalUnitId)
          return found
            ? ok({ OrganizationalUnit: found })
            : refused('OrganizationalUnitNotFoundException', 'no unit')
        }
        case 'create-organizational-unit': {
          const unit = {
            Id: 'ou-abcd-2222222222',
            Arn: `arn:aws:organizations::${ACCOUNT}:ou/${ORG_ID}/ou-abcd-2222222222`,
            Name: params.Name,
            Path: `/${params.Name}/`,
          }
          units.push(unit)
          return ok({ OrganizationalUnit: unit })
        }
        case 'delete-organizational-unit': {
          const index = units.findIndex((entry) => entry.Id === params.OrganizationalUnitId)
          if (index >= 0) units.splice(index, 1)
          return ok({})
        }
        case 'create-account': {
          const created = {
            Id: 'car-1',
            AccountName: params.AccountName,
            State: 'SUCCEEDED',
            AccountId: '333333333333',
          }
          accounts.push({
            Id: '333333333333',
            Arn: `arn:aws:organizations::${ACCOUNT}:account/${ORG_ID}/333333333333`,
            Name: params.AccountName,
            Email: params.Email,
            Status: 'ACTIVE',
            JoinedMethod: 'CREATED',
            JoinedTimestamp: 1767225600,
          })
          return ok({ CreateAccountStatus: created })
        }
        case 'describe-create-account-status':
          return ok({
            CreateAccountStatus: {
              Id: params.CreateAccountRequestId,
              AccountName: 'Sandbox',
              State: 'SUCCEEDED',
              AccountId: '333333333333',
            },
          })
        case 'close-account':
          return ok({})
        case 'move-account':
          return ok({})
        case 'list-policies':
          return ok({ Policies: policies.filter((entry) => entry.Type === params.Filter) })
        case 'describe-policy': {
          const found = policies.find((entry) => entry.Id === params.PolicyId)
          return found
            ? ok({ Policy: { PolicySummary: found, Content: POLICY_CONTENT } })
            : refused('PolicyNotFoundException', 'no policy')
        }
        case 'create-policy': {
          const policy = {
            Id: 'p-created1111',
            Arn: `arn:aws:organizations::${ACCOUNT}:policy/${ORG_ID}/service_control_policy/p-created1111`,
            Name: params.Name,
            Description: params.Description,
            Type: params.Type,
            AwsManaged: false,
          }
          policies.push(policy)
          return ok({ Policy: { PolicySummary: policy, Content: params.Content } })
        }
        case 'update-policy':
          return ok({ Policy: { PolicySummary: policies[1], Content: params.Content } })
        case 'delete-policy': {
          const index = policies.findIndex((entry) => entry.Id === params.PolicyId)
          if (index >= 0) policies.splice(index, 1)
          return ok({})
        }
        case 'list-policies-for-target':
          return ok({
            Policies: targets.some((entry) => entry.TargetId === params.TargetId)
              ? [policies[0]]
              : [],
          })
        case 'list-targets-for-policy':
          return ok({ Targets: params.PolicyId === 'p-FullAWSAccess' ? targets : [] })
        case 'attach-policy':
          targets.push({
            TargetId: params.TargetId,
            Arn: '',
            Name: params.TargetId,
            Type: 'ORGANIZATIONAL_UNIT',
          })
          return ok({})
        case 'detach-policy': {
          const index = targets.findIndex((entry) => entry.TargetId === params.TargetId)
          if (index >= 0) targets.splice(index, 1)
          return ok({})
        }
        case 'enable-policy-type':
          root.PolicyTypes.push({ Type: params.PolicyType, Status: 'ENABLED' })
          return ok({ Root: root })
        case 'disable-policy-type':
          root.PolicyTypes = root.PolicyTypes.filter((entry) => entry.Type !== params.PolicyType)
          return ok({ Root: root })
        case 'list-tags-for-resource':
          return ok({
            Tags: Object.entries(tags[params.ResourceId] || {}).map(([Key, Value]) => ({
              Key,
              Value,
            })),
          })
        case 'tag-resource':
          tags[params.ResourceId] = {
            ...(tags[params.ResourceId] || {}),
            ...Object.fromEntries(
              String(params.Tags || '')
                .split(',')
                .map((pair) => pair.trim())
                .filter(Boolean)
                .map((pair) => {
                  const [key, ...rest] = pair.split('=')
                  return [key.trim(), rest.join('=').trim()]
                }),
            ),
          }
          return ok({})
        default:
          return refused('InvalidAction', `unexpected action ${sent.operation}`)
      }
    },
    ...extra,
  })
  return { posts, organization, root, units, accounts, policies, targets }
}

describe('the Organizations console', () => {
  it('opens an account with no organization on the landing page and its Create a organization page', async () => {
    orgFetch({ withOrganization: false })
    renderAt(<App />, ['/organizations/home'])

    expect(await screen.findByRole('heading', { name: 'AWS Organizations', level: 1 })).toBeTruthy()
    const nav = screen.getAllByRole('navigation').map((element) => element.textContent).join(' ')
    expect(nav).toContain('This AWS account')
    expect(nav).toContain('Invitations')
    expect(nav).not.toContain('AWS accounts')

    const user = userEvent.setup()
    await user.click(screen.getAllByRole('button', { name: 'Create an organization' })[0])
    expect(
      await screen.findByRole('heading', { name: 'Creating an organization', level: 1 }),
    ).toBeTruthy()
    expect(screen.getByText(/management account of your organization/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create an organization' }))
    await waitFor(() => expect(screen.findByText('All features')).toBeTruthy())
  })

  it('sits in the sidebar with the pages the emulator can back, and leaves Invitations out once in an organization', async () => {
    orgFetch()
    renderAt(<App />, ['/organizations/accounts'])

    expect(await screen.findByRole('heading', { name: 'AWS accounts', level: 1 })).toBeTruthy()
    const nav = screen.getAllByRole('navigation').map((element) => element.textContent).join(' ')
    expect(nav).toContain('This AWS account')
    expect(nav).toContain('AWS accounts')
    expect(nav).toContain('Policies')
    expect(nav).toContain('Settings')
    expect(nav).not.toContain('Invitations')
    // Account moved out of the sidebar: the account menu owns it now.
    expect(screen.queryByRole('link', { name: 'Account' })).toBeNull()
    // Organizations is a global service: the top bar says Global.
    expect(screen.getByText('Global')).toBeTruthy()
  })

  it('links the account menu to This AWS account and opens the organization on AWS accounts', async () => {
    orgFetch()
    renderAt(<App />, ['/organizations/account'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /MiniStack Local Account \(111111111111\)/ }))
    expect(screen.getByRole('menuitem', { name: 'Account' })).toBeTruthy()
    await user.click(screen.getByRole('menuitem', { name: 'AWS organization' }))
    expect(await screen.findByRole('heading', { name: 'AWS accounts', level: 1 })).toBeTruthy()
  })

  it('opens the Organizations entry on the landing page while the account has no organization', async () => {
    orgFetch({ withOrganization: false })
    renderAt(<App />, ['/services'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Organizations' }))
    expect(await screen.findByRole('heading', { name: 'AWS Organizations', level: 1 })).toBeTruthy()
  })

  it('opens a new account on the landing page from the account menu, and in the sidebar', async () => {
    orgFetch({ withOrganization: false })
    renderAt(<App />, ['/'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: /MiniStack Local Account \(111111111111\)/ }))
    await user.click(screen.getByRole('menuitem', { name: 'AWS organization' }))
    expect(await screen.findByRole('heading', { name: 'AWS Organizations', level: 1 })).toBeTruthy()
  })

  it('opens the Organizations entry on AWS accounts once the account has an organization', async () => {
    orgFetch()
    renderAt(<App />, ['/services'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('link', { name: 'Organizations' }))
    expect(await screen.findByRole('heading', { name: 'AWS accounts', level: 1 })).toBeTruthy()
  })

  it('moves an old /Account link onto This AWS account', async () => {
    orgFetch()
    renderAt(<App />, ['/Account'])

    expect(
      await screen.findByRole('heading', { name: /MiniStack Local Account \(#111111111111\)/, level: 1 }),
    ).toBeTruthy()
  })

  it('shows the organization the emulator holds on This AWS account', async () => {
    orgFetch()
    renderAt(<OrganizationsAccount />, ['/organizations/account'])

    expect(
      await screen.findByRole('heading', { name: /MiniStack Local Account \(#111111111111\)/, level: 1 }),
    ).toBeTruthy()
    expect(await screen.findByRole('heading', { name: 'Organization', level: 2 })).toBeTruthy()
    expect(await screen.findByText(ORG_ID)).toBeTruthy()
    expect(screen.getByText(`arn:aws:organizations::${ACCOUNT}:organization/${ORG_ID}`)).toBeTruthy()
    expect(screen.getByText('All features')).toBeTruthy()
    expect(screen.getByText('master@example.com')).toBeTruthy()
    expect(screen.getByText('Primary contact')).toBeTruthy()
  })

  it('hides Update root user email from an IAM user', async () => {
    orgFetch({ role: 'iam' })
    renderAt(<OrganizationsAccount />, ['/organizations/account'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Actions' }))
    expect(await screen.findByText('Update account name')).toBeTruthy()
    expect(screen.queryByText('Update root user email')).toBeNull()
  })

  it('offers Create an Organization on This AWS account while the account has none', async () => {
    orgFetch({ withOrganization: false })
    renderAt(<OrganizationsAccount />, ['/organizations/account'])

    expect(
      await screen.findByText(/This account is not part of an organization/),
    ).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Create an Organization' })).toBeTruthy()
  })

  it('keeps Regions collapsed until the reader expands it', async () => {
    orgFetch({ withOrganization: false })
    renderAt(<OrganizationsAccount />, ['/organizations/account'])

    const label = await screen.findByText(/^Regions \(1\)$/)
    const header = label.closest('[aria-expanded]')
    expect(header.getAttribute('aria-expanded')).toBe('false')
    const user = userEvent.setup()
    await user.click(header)
    expect(await screen.findByText(/us-west-2/)).toBeTruthy()
  })

  it('lists the root, its organizational units and its accounts in the tree', async () => {
    orgFetch()
    renderAt(<OrganizationsAccounts />, ['/organizations/accounts'])

    expect(await screen.findByText('Root')).toBeTruthy()
    expect(await screen.findByText(OU_NAME)).toBeTruthy()
    expect(await screen.findByText('Management Account')).toBeTruthy()
    expect(await screen.findByText('Dev')).toBeTruthy()
    expect(screen.getByText('management account')).toBeTruthy()
    expect(screen.getByText('222222222222 | dev@example.com')).toBeTruthy()
  })

  it('switches between the Hierarchy and List views', async () => {
    orgFetch()
    renderAt(<OrganizationsAccounts />, ['/organizations/accounts'])

    const user = userEvent.setup()
    await screen.findByText('Root')
    await user.click(screen.getByRole('button', { name: 'List' }))
    expect(await screen.findByRole('columnheader', { name: /Account ID/ })).toBeTruthy()
    expect(screen.getByText('dev@example.com')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Hierarchy' }))
    expect(await screen.findByText(OU_NAME)).toBeTruthy()
  })

  it('creates an organizational unit from the Actions menu', async () => {
    const { posts } = orgFetch()
    renderAt(<OrganizationsAccounts />, ['/organizations/accounts'])

    const user = userEvent.setup()
    await screen.findByText('Root')
    await user.click(await screen.findByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByText('Create new'))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Organizational unit name'), {
      target: { value: 'Sandbox' },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create organizational unit' }))

    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({
          service: 'organizations',
          operation: 'create-organizational-unit',
          params: expect.objectContaining({ ParentId: ROOT_ID, Name: 'Sandbox' }),
        }),
      ),
    )
    expect(await screen.findByText(/Successfully created organizational unit 'Sandbox'/)).toBeTruthy()
  })

  it('shows a selected account its details from DescribeAccount', async () => {
    const { posts } = orgFetch()
    renderAt(<OrganizationsAccounts />, ['/organizations/accounts'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Dev' }))

    expect(await screen.findByRole('heading', { name: 'Dev', level: 2 })).toBeTruthy()
    expect(await screen.findByText('dev@example.com')).toBeTruthy()
    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({
          operation: 'describe-account',
          params: { AccountId: '222222222222' },
        }),
      ),
    )
    await waitFor(() =>
      expect(posts).toContainEqual(expect.objectContaining({ operation: 'list-policies-for-target' })),
    )
  })

  it('sets a member account root password as Emuplane-added functionality', async () => {
    const sent = []
    orgFetch({
      extra: {
        '/api/organizations/accounts/password': (_url, init) => {
          sent.push(JSON.parse(init.body || '{}'))
          return {
            account: '222222222222',
            user: 'root',
            email: 'dev@example.com',
            created: true,
            password: 'GENERATED-pass-1234',
            password_reset_required: true,
          }
        },
      },
    })
    renderAt(<OrganizationsAccounts />, ['/organizations/accounts'])

    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Dev' }))
    await user.click(await screen.findByRole('button', { name: /Reset root password/ }))

    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText('EM')).toBeTruthy()
    await user.click(within(dialog).getByRole('button', { name: 'Set password' }))

    expect(await within(dialog).findByText('GENERATED-pass-1234')).toBeTruthy()
    expect(sent[0]).toEqual({
      account: ACCOUNT,
      target: '222222222222',
      generate: true,
      reset_required: true,
    })
  })

  it('closes the selected accounts from the Actions menu and removes them from the organization', async () => {
    const { posts } = orgFetch()
    renderAt(<OrganizationsAccounts />, ['/organizations/accounts'])

    const user = userEvent.setup()
    await screen.findByText('Dev')
    await user.click(screen.getByRole('button', { name: 'Dev' }))
    await user.click(await screen.findByRole('button', { name: 'Actions' }))
    await user.click(await screen.findByText('Close account'))
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByText(/Closing is Emuplane's own action/)).toBeTruthy()
    const confirm = within(dialog).getByRole('button', { name: 'Close account' })
    expect(confirm.disabled).toBe(true)
    await user.click(within(dialog).getByRole('checkbox'))
    await user.click(confirm)

    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({ accounts: ['222222222222'] }),
      ),
    )
    expect(await screen.findByText(/removed from the organization/)).toBeTruthy()
  })

  it('adds an AWS account and reads the creation status back', async () => {
    const { posts } = orgFetch()
    renderAt(<OrganizationsAddAccount />, ['/organizations/accounts/add'])

    expect(
      await screen.findByRole('heading', { name: 'Add an AWS account', level: 1 }),
    ).toBeTruthy()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('AWS account name'), 'Sandbox')
    await user.type(
      screen.getByLabelText("Email address of the account's owner"),
      'sandbox@example.com',
    )
    await user.click(screen.getByRole('button', { name: 'Create AWS account' }))

    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({
          operation: 'create-account',
          params: expect.objectContaining({ AccountName: 'Sandbox', Email: 'sandbox@example.com' }),
        }),
      ),
    )
    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({ operation: 'describe-create-account-status' }),
      ),
    )
    expect(await screen.findByText(/Created account 'Sandbox' \(#333333333333\)/)).toBeTruthy()
  })

  it('lists the policy types with their status on the Policies page', async () => {
    orgFetch()
    renderAt(<OrganizationsPolicies />, ['/organizations/policies'])

    expect(await screen.findByRole('heading', { name: 'Policies', level: 1 })).toBeTruthy()
    expect(await screen.findByText('Service control policies')).toBeTruthy()
    expect(await screen.findByText('Tag policies')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('Enabled')).toBeTruthy())
    expect(screen.getAllByText('Disabled').length).toBeGreaterThan(0)
  })

  it('lists a policy type’s policies and creates one', async () => {
    const { posts } = orgFetch()
    renderAt(<App />, ['/organizations/policies/service_control_policy'])

    expect(
      await screen.findByRole('heading', { name: 'Service control policies', level: 1 }),
    ).toBeTruthy()
    expect(await screen.findByText('FullAWSAccess')).toBeTruthy()

    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Create policy' }))
    const dialog = await screen.findByRole('dialog')
    fireEvent.change(within(dialog).getByLabelText('Policy name'), { target: { value: 'Deny EC2' } })
    fireEvent.change(within(dialog).getByRole('textbox', { name: 'Policy content (JSON)' }), {
      target: { value: POLICY_CONTENT },
    })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create policy' }))

    await waitFor(() =>
      expect(posts).toContainEqual(
        expect.objectContaining({
          operation: 'create-policy',
          params: expect.objectContaining({
            Name: 'Deny EC2',
            Type: 'SERVICE_CONTROL_POLICY',
            Content: POLICY_CONTENT,
          }),
        }),
      ),
    )
    expect(await screen.findByText('Deny EC2')).toBeTruthy()
  })

  it('shows a policy’s details, content, targets and tags', async () => {
    orgFetch()
    renderAt(<App />, ['/organizations/policies/service_control_policy/p-FullAWSAccess'])

    expect(await screen.findByRole('heading', { name: 'FullAWSAccess', level: 1 })).toBeTruthy()
    expect(await screen.findByText('p-FullAWSAccess')).toBeTruthy()
    expect(await screen.findByText(/AWS managed policy cannot be changed or deleted/)).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('tab', { name: 'Targets' }))
    expect(await screen.findByText(ROOT_ID)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByRole('button', { name: 'Save tags' })).toBeTruthy()
  })

  it('deletes the organization from Settings once the organization ID is typed', async () => {
    const { posts } = orgFetch()
    renderAt(<App />, ['/organizations/settings'])

    expect(await screen.findByText(ORG_ID)).toBeTruthy()
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Delete organization' }))
    const dialog = await screen.findByRole('dialog')
    const confirm = within(dialog).getByRole('button', { name: 'Delete organization' })
    expect(confirm.disabled).toBe(true)
    fireEvent.change(within(dialog).getByLabelText(`To confirm, enter ${ORG_ID} in the field.`), {
      target: { value: ORG_ID },
    })
    await user.click(confirm)

    await waitFor(() => expect(posts).toContainEqual({ confirm: ORG_ID }))
  })

  it('keeps Invitations behind its route with the note naming the missing operations', async () => {
    orgFetch({ withOrganization: false })
    renderAt(<OrganizationsInvitations />, ['/organizations/invitations'])

    expect(await screen.findByRole('heading', { name: 'Invitations', level: 1 })).toBeTruthy()
    expect(screen.getByText(/ListHandshakesForAccount/)).toBeTruthy()
    expect(
      screen.getByText('There are no invitations for this account to join an organization.'),
    ).toBeTruthy()
  })
})
