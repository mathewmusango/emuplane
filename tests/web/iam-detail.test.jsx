// IAM detail windows: user tabs, role policy/trust editors, policy versions, providers and reports.

import { Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import IAMSection from '../../web/src/pages/IAMSection'
import {
  IAMInstanceProfiles,
  IAMPolicyDetail,
  IAMRoleDetail,
  IAMServerCertificates,
  IAMUserDetail,
} from '../../web/src/pages/IAMDetail'
import { installFetch, renderAt } from './fixtures'

const trust = encodeURIComponent(
  JSON.stringify({
    Version: '2012-10-17',
    Statement: [
      {
        Effect: 'Allow',
        Principal: { Service: 'lambda.amazonaws.com' },
        Action: 'sts:AssumeRole',
      },
    ],
  }),
)
const policyDoc = encodeURIComponent(
  JSON.stringify({
    Version: '2012-10-17',
    Statement: [{ Effect: 'Allow', Action: 'logs:DescribeLogGroups', Resource: '*' }],
  }),
)

const XML = {
  'get-user': `<GetUserResponse><GetUserResult><User>
    <UserName>mpeter</UserName><UserId>AIDA1</UserId><Arn>arn:aws:iam::111111111111:user/mpeter</Arn>
    <Path>/</Path><CreateDate>2026-01-01T00:00:00Z</CreateDate>
  </User></GetUserResult></GetUserResponse>`,
  'list-users': `<ListUsersResponse><ListUsersResult><Users>
    <member><UserName>mpeter</UserName></member>
    <member><UserName>readonly</UserName></member>
  </Users></ListUsersResult></ListUsersResponse>`,
  'list-groups-for-user': '<ListGroupsForUserResponse><ListGroupsForUserResult><Groups></Groups></ListGroupsForUserResult></ListGroupsForUserResponse>',
  'list-attached-user-policies': '<ListAttachedUserPoliciesResponse><ListAttachedUserPoliciesResult><AttachedPolicies></AttachedPolicies></ListAttachedUserPoliciesResult></ListAttachedUserPoliciesResponse>',
  'list-user-policies': '<ListUserPoliciesResponse><ListUserPoliciesResult><PolicyNames></PolicyNames></ListUserPoliciesResult></ListUserPoliciesResponse>',
  'list-groups': '<ListGroupsResponse><ListGroupsResult><Groups><member><GroupName>platform</GroupName><Path>/</Path></member></Groups></ListGroupsResult></ListGroupsResponse>',
  'list-policies': `<ListPoliciesResponse><ListPoliciesResult><Policies>
    <member><PolicyName>read-logs</PolicyName><Arn>arn:aws:iam::111111111111:policy/read-logs</Arn></member>
  </Policies></ListPoliciesResult></ListPoliciesResponse>`,
  'list-user-tags': '<ListUserTagsResponse><ListUserTagsResult><Tags><member><Key>owner</Key><Value>platform</Value></member></Tags></ListUserTagsResult></ListUserTagsResponse>',
  'list-access-keys': `<ListAccessKeysResponse><ListAccessKeysResult><AccessKeyMetadata>
    <member><AccessKeyId>AKIA1</AccessKeyId><Status>Active</Status><CreateDate>2026-01-01T00:00:00Z</CreateDate></member>
  </AccessKeyMetadata></ListAccessKeysResult></ListAccessKeysResponse>`,
  'get-access-key-last-used': '<GetAccessKeyLastUsedResponse><GetAccessKeyLastUsedResult><UserName>mpeter</UserName><AccessKeyLastUsed><Region>us-east-1</Region><ServiceName>s3</ServiceName></AccessKeyLastUsed></GetAccessKeyLastUsedResult></GetAccessKeyLastUsedResponse>',
  'list-mfa-devices': `<ListMFADevicesResponse><ListMFADevicesResult><MFADevices>
    <member><UserName>mpeter</UserName><SerialNumber>arn:aws:iam::111111111111:mfa/phone</SerialNumber><EnableDate>2026-01-02T00:00:00Z</EnableDate></member>
  </MFADevices></ListMFADevicesResult></ListMFADevicesResponse>`,
  'list-virtual-m-f-a-devices': `<ListVirtualMFADevicesResponse><ListVirtualMFADevicesResult><VirtualMFADevices>
    <member><SerialNumber>arn:aws:iam::111111111111:mfa/free</SerialNumber></member>
  </VirtualMFADevices></ListVirtualMFADevicesResult></ListVirtualMFADevicesResponse>`,
  'create-virtual-mfa-device': `<CreateVirtualMFADeviceResponse><CreateVirtualMFADeviceResult><VirtualMFADevice>
    <SerialNumber>arn:aws:iam::111111111111:mfa/new</SerialNumber><Base32StringSeed>JBSWY3DPEHPK3PXP</Base32StringSeed>
  </VirtualMFADevice></CreateVirtualMFADeviceResult></CreateVirtualMFADeviceResponse>`,
  'get-login-profile': '<GetLoginProfileResponse><GetLoginProfileResult><LoginProfile><UserName>mpeter</UserName><CreateDate>2026-01-01T00:00:00Z</CreateDate><PasswordResetRequired>false</PasswordResetRequired></LoginProfile></GetLoginProfileResult></GetLoginProfileResponse>',
  'create-login-profile': '<CreateLoginProfileResponse><CreateLoginProfileResult><LoginProfile><UserName>mpeter</UserName><CreateDate>2026-01-01T00:00:00Z</CreateDate><PasswordResetRequired>false</PasswordResetRequired></LoginProfile></CreateLoginProfileResult></CreateLoginProfileResponse>',
  'update-login-profile': '<UpdateLoginProfileResponse><UpdateLoginProfileResult><LoginProfile><UserName>mpeter</UserName><CreateDate>2026-01-01T00:00:00Z</CreateDate><PasswordResetRequired>false</PasswordResetRequired></LoginProfile></UpdateLoginProfileResult></UpdateLoginProfileResponse>',
  'delete-login-profile': '<DeleteLoginProfileResponse><DeleteLoginProfileResult/></DeleteLoginProfileResponse>',
  'resync-m-f-a-device': '<ResyncMFADeviceResponse><ResyncMFADeviceResult/></ResyncMFADeviceResponse>',
  'list-service-specific-credentials': `<ListServiceSpecificCredentialsResponse><ListServiceSpecificCredentialsResult><ServiceSpecificCredentials>
    <member><ServiceSpecificCredentialId>ACCA1</ServiceSpecificCredentialId><ServiceName>codecommit.amazonaws.com</ServiceName><ServiceUserName>mpeter-at-1</ServiceUserName><Status>Active</Status></member>
  </ServiceSpecificCredentials></ListServiceSpecificCredentialsResult></ListServiceSpecificCredentialsResponse>`,
  'get-role': `<GetRoleResponse><GetRoleResult><Role>
    <RoleName>metrics-reader</RoleName><RoleId>AROA1</RoleId><Arn>arn:aws:iam::111111111111:role/metrics-reader</Arn><Path>/</Path>
    <CreateDate>2026-01-03T00:00:00Z</CreateDate><Description>Reads metrics</Description><MaxSessionDuration>3600</MaxSessionDuration>
    <AssumeRolePolicyDocument>${trust}</AssumeRolePolicyDocument>
  </Role></GetRoleResult></GetRoleResponse>`,
  'list-attached-role-policies': `<ListAttachedRolePoliciesResponse><ListAttachedRolePoliciesResult><AttachedPolicies>
    <member><PolicyName>read-logs</PolicyName><PolicyArn>arn:aws:iam::111111111111:policy/read-logs</PolicyArn></member>
  </AttachedPolicies></ListAttachedRolePoliciesResult></ListAttachedRolePoliciesResponse>`,
  'list-role-policies': '<ListRolePoliciesResponse><ListRolePoliciesResult><PolicyNames><member>role-inline</member></PolicyNames></ListRolePoliciesResult></ListRolePoliciesResponse>',
  'get-role-policy': `<GetRolePolicyResponse><GetRolePolicyResult><PolicyDocument>${policyDoc}</PolicyDocument></GetRolePolicyResult></GetRolePolicyResponse>`,
  'list-role-tags': '<ListRoleTagsResponse><ListRoleTagsResult><Tags><member><Key>owner</Key><Value>platform</Value></member></Tags></ListRoleTagsResult></ListRoleTagsResponse>',
  'list-instance-profiles-for-role': '<ListInstanceProfilesForRoleResponse><ListInstanceProfilesForRoleResult><InstanceProfiles><member><InstanceProfileName>ec2-profile</InstanceProfileName></member></InstanceProfiles></ListInstanceProfilesForRoleResult></ListInstanceProfilesForRoleResponse>',
  'list-instance-profiles': `<ListInstanceProfilesResponse><ListInstanceProfilesResult><InstanceProfiles>
    <member><InstanceProfileName>ec2-profile</InstanceProfileName><Path>/</Path><Arn>arn:aws:iam::111111111111:instance-profile/ec2-profile</Arn>
      <Roles><member><RoleName>metrics-reader</RoleName></member></Roles></member>
    <member><InstanceProfileName>other-profile</InstanceProfileName><Path>/</Path><Arn>arn:aws:iam::111111111111:instance-profile/other-profile</Arn><Roles></Roles></member>
  </InstanceProfiles></ListInstanceProfilesResult></ListInstanceProfilesResponse>`,
  'get-instance-profile': `<GetInstanceProfileResponse><GetInstanceProfileResult><InstanceProfile>
    <InstanceProfileName>ec2-profile</InstanceProfileName><InstanceProfileId>AIPA1</InstanceProfileId>
    <Arn>arn:aws:iam::111111111111:instance-profile/ec2-profile</Arn><Path>/</Path><CreateDate>2026-01-01T00:00:00Z</CreateDate>
    <Roles><member><RoleName>metrics-reader</RoleName></member></Roles>
  </InstanceProfile></GetInstanceProfileResult></GetInstanceProfileResponse>`,
  'list-instance-profile-tags': '<ListInstanceProfileTagsResponse><ListInstanceProfileTagsResult><Tags><member><Key>owner</Key><Value>platform</Value></member></Tags></ListInstanceProfileTagsResult></ListInstanceProfileTagsResponse>',
  'list-roles': `<ListRolesResponse><ListRolesResult><Roles>
    <member><RoleName>metrics-reader</RoleName></member>
    <member><RoleName>lambda-exec</RoleName></member>
  </Roles></ListRolesResult></ListRolesResponse>`,
  'delete-service-linked-role': '<DeleteServiceLinkedRoleResponse><DeleteServiceLinkedRoleResult><DeletionTaskId>task-1</DeletionTaskId></DeleteServiceLinkedRoleResult></DeleteServiceLinkedRoleResponse>',
  'get-service-linked-role-deletion-status': '<GetServiceLinkedRoleDeletionStatusResponse><GetServiceLinkedRoleDeletionStatusResult><Status>SUCCEEDED</Status></GetServiceLinkedRoleDeletionStatusResult></GetServiceLinkedRoleDeletionStatusResponse>',
  'get-policy': `<GetPolicyResponse><GetPolicyResult><Policy>
    <PolicyName>read-logs</PolicyName><PolicyId>ANPA1</PolicyId><Arn>arn:aws:iam::111111111111:policy/read-logs</Arn>
    <Path>/</Path><DefaultVersionId>v1</DefaultVersionId><AttachmentCount>1</AttachmentCount>
  </Policy></GetPolicyResult></GetPolicyResponse>`,
  'list-policy-versions': `<ListPolicyVersionsResponse><ListPolicyVersionsResult><Versions>
    <member><VersionId>v1</VersionId><IsDefaultVersion>true</IsDefaultVersion><CreateDate>2026-01-01T00:00:00Z</CreateDate></member>
    <member><VersionId>v2</VersionId><IsDefaultVersion>false</IsDefaultVersion><CreateDate>2026-01-02T00:00:00Z</CreateDate></member>
  </Versions></ListPolicyVersionsResult></ListPolicyVersionsResponse>`,
  'get-policy-version': `<GetPolicyVersionResponse><GetPolicyVersionResult><PolicyVersion>
    <Document>${policyDoc}</Document><VersionId>v1</VersionId><IsDefaultVersion>true</IsDefaultVersion>
  </PolicyVersion></GetPolicyVersionResult></GetPolicyVersionResponse>`,
  'list-entities-for-policy': '<ListEntitiesForPolicyResponse><ListEntitiesForPolicyResult><PolicyGroups><member><GroupName>platform</GroupName></member></PolicyGroups><PolicyRoles><member><RoleName>metrics-reader</RoleName></member></PolicyRoles><PolicyUsers><member><UserName>mpeter</UserName></member></PolicyUsers></ListEntitiesForPolicyResult></ListEntitiesForPolicyResponse>',
  'list-policy-tags': '<ListPolicyTagsResponse><ListPolicyTagsResult><Tags><member><Key>owner</Key><Value>platform</Value></member></Tags></ListPolicyTagsResult></ListPolicyTagsResponse>',
  'list-server-certificates': `<ListServerCertificatesResponse><ListServerCertificatesResult><ServerCertificateMetadataList>
    <member><Path>/</Path><ServerCertificateName>svc-cert</ServerCertificateName><ServerCertificateId>ASCA1</ServerCertificateId>
      <Arn>arn:aws:iam::111111111111:server-certificate/svc-cert</Arn><UploadDate>2026-01-01T00:00:00Z</UploadDate></member>
  </ServerCertificateMetadataList></ListServerCertificatesResult></ListServerCertificatesResponse>`,
  'get-server-certificate': `<GetServerCertificateResponse><GetServerCertificateResult><ServerCertificate>
    <ServerCertificateMetadata><Path>/</Path><ServerCertificateName>svc-cert</ServerCertificateName><ServerCertificateId>ASCA1</ServerCertificateId>
      <Arn>arn:aws:iam::111111111111:server-certificate/svc-cert</Arn><UploadDate>2026-01-01T00:00:00Z</UploadDate></ServerCertificateMetadata>
    <CertificateBody>-----BEGIN CERTIFICATE-----</CertificateBody>
  </ServerCertificate></GetServerCertificateResult></GetServerCertificateResponse>`,
  'list-server-certificate-tags': '<ListServerCertificateTagsResponse><ListServerCertificateTagsResult><Tags><member><Key>owner</Key><Value>platform</Value></member></Tags></ListServerCertificateTagsResult></ListServerCertificateTagsResponse>',
  'get-account-authorization-details': `<GetAccountAuthorizationDetailsResponse><GetAccountAuthorizationDetailsResult>
    <UserDetailList><member><UserName>mpeter</UserName></member></UserDetailList>
    <GroupDetailList><member><GroupName>platform</GroupName></member></GroupDetailList>
    <RoleDetailList><member><RoleName>metrics-reader</RoleName></member></RoleDetailList>
    <Policies><member><PolicyName>read-logs</PolicyName></member></Policies>
  </GetAccountAuthorizationDetailsResult></GetAccountAuthorizationDetailsResponse>`,
  'generate-service-last-accessed-details': '<GenerateServiceLastAccessedDetailsResponse><GenerateServiceLastAccessedDetailsResult><JobId>job-1</JobId></GenerateServiceLastAccessedDetailsResult></GenerateServiceLastAccessedDetailsResponse>',
  'get-service-last-accessed-details': '<GetServiceLastAccessedDetailsResponse><GetServiceLastAccessedDetailsResult><JobStatus>COMPLETED</JobStatus></GetServiceLastAccessedDetailsResult></GetServiceLastAccessedDetailsResponse>',
  'list-saml-providers': `<ListSAMLProvidersResponse><ListSAMLProvidersResult><SAMLProviderList>
    <member><Arn>arn:aws:iam::111111111111:saml-provider/corp</Arn><CreateDate>2026-01-01T00:00:00Z</CreateDate></member>
  </SAMLProviderList></ListSAMLProvidersResult></ListSAMLProvidersResponse>`,
  'get-saml-provider': '<GetSAMLProviderResponse><GetSAMLProviderResult><SAMLMetadataDocument>&lt;EntityDescriptor/&gt;</SAMLMetadataDocument><CreateDate>2026-01-01T00:00:00Z</CreateDate></GetSAMLProviderResult></GetSAMLProviderResponse>',
  'list-open-id-connect-providers': `<ListOpenIDConnectProvidersResponse><ListOpenIDConnectProvidersResult>
    <OpenIDConnectProviderList><member><Arn>arn:aws:iam::111111111111:oidc-provider/oidc.example.com</Arn></member></OpenIDConnectProviderList>
  </ListOpenIDConnectProvidersResult></ListOpenIDConnectProvidersResponse>`,
  'get-open-id-connect-provider': '<GetOpenIDConnectProviderResponse><GetOpenIDConnectProviderResult><Url>https://oidc.example.com</Url><CreateDate>2026-01-01T00:00:00Z</CreateDate><ClientIDList><member>client-1</member></ClientIDList><ThumbprintList><member>thumb-1</member></ThumbprintList></GetOpenIDConnectProviderResult></GetOpenIDConnectProviderResponse>',
}

const execBodies = []
const exec = (_url, init) => {
  const body = JSON.parse(init.body)
  execBodies.push(body)
  return { ok: true, status: 200, body: XML[body.operation] || '<Empty/>' }
}

beforeEach(() => {
  execBodies.length = 0
  installFetch({
    '/api/exec': exec,
    '/api/mfa': { enabled: false, serial: '', devices: [] },
    '/api/users/mpeter/mfa': {
      user: 'mpeter',
      account: '111111111111',
      enabled: false,
      serial: '',
    },
    '/api/users/mpeter/mfa/device': {
      ok: true,
      serial: 'arn:aws:iam::111111111111:mfa/mpeter-mfa',
      seed: 'JBSWY3DPEHPK3PXP',
    },
    '/api/users/mpeter/mfa/enrol': {
      ok: true,
      serial: 'arn:aws:iam::111111111111:mfa/mpeter-mfa',
    },
    '/api/users/mpeter/sign-in': {
      user: 'mpeter',
      account: '111111111111',
      console_enabled: true,
      password_reset_required: false,
      email: 'mpeter@example.com',
      mfa_enabled: false,
      mail_configured: true,
    },
    '/api/users': [
      {
        account_id: '111111111111',
        alias: 'mathewmusango',
        name: 'Mathew Musango',
        regions: ['us-east-1'],
        global_admin: false,
        users: [{ username: 'mpeter', role: 'iam' }],
      },
    ],
  })
})

const calls = (operation) => execBodies.filter((body) => body.operation === operation)

describe('IAM detail windows', () => {
  it('runs every user tab action', async () => {
    const user = userEvent.setup()
    renderAt(
      <Routes>
        <Route path="/iam/users/:name" element={<IAMUserDetail />} />
      </Routes>,
      ['/iam/users/mpeter'],
    )
    expect(await screen.findByRole('heading', { name: 'mpeter', level: 1 })).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Access keys' }))
    await user.click(await screen.findByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(calls('update-access-key').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Last used' }))
    expect(await screen.findByText(/service s3, region us-east-1/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(calls('delete-access-key').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'MFA' }))
    expect(await screen.findByText('MFA disabled')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Enable MFA' }))
    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Code'), { target: { value: '123456' } })
    await user.click(screen.getByRole('button', { name: 'Enable device' }))
    await waitFor(() =>
      expect(
        global.fetch.mock.calls.some(
          ([url, init]) =>
            String(url) === '/api/users/mpeter/mfa/enrol' && init.method === 'POST',
        ),
      ).toBe(true),
    )
    await user.click(screen.getByText('Virtual MFA devices (advanced)'))
    const serialTrigger = (await screen.findAllByRole('button')).find(
      (button) => button.textContent.trim() === 'Select a virtual MFA device',
    )
    await user.click(serialTrigger)
    await user.click(
      await screen.findByRole('option', { name: 'arn:aws:iam::111111111111:mfa/free' }),
    )
    fireEvent.change(screen.getByLabelText('Authentication code 1'), {
      target: { value: '123456' },
    })
    fireEvent.change(screen.getByLabelText('Authentication code 2'), {
      target: { value: '654321' },
    })
    await user.click(screen.getByRole('button', { name: 'Resync MFA device' }))
    await waitFor(() => expect(calls('resync-m-f-a-device').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'Sign-in profile' }))
    expect(await screen.findByLabelText('Console sign-in enabled')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'a-new-long-password' },
    })
    await user.click(screen.getByLabelText('Require a password reset on next sign-in'))
    await user.click(screen.getByRole('button', { name: 'Save password' }))
    await waitFor(() => {
      const call = global.fetch.mock.calls.find(
        ([url, init]) =>
          String(url) === '/api/users/mpeter/sign-in' && init.method === 'POST',
      )
      expect(call).toBeTruthy()
      expect(JSON.parse(call[1].body)).toMatchObject({
        password: 'a-new-long-password',
        reset_required: true,
      })
    })
    await user.click(screen.getByText('Emulator login profile (advanced)'))
    fireEvent.change(screen.getByLabelText('Emulator login password'), {
      target: { value: 'emulator-secret' },
    })
    await user.click(screen.getByRole('button', { name: 'Create login profile' }))
    await waitFor(() => expect(calls('create-login-profile').length).toBe(1))
    fireEvent.change(screen.getByLabelText('Emulator login password'), {
      target: { value: 'emulator-secret-2' },
    })
    await user.click(screen.getByRole('button', { name: 'Update login profile' }))
    await waitFor(() => expect(calls('update-login-profile').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Delete login profile' }))
    await waitFor(() => expect(calls('delete-login-profile').length).toBe(1))
    expect(calls('get-login-profile').length).toBeGreaterThanOrEqual(1)

    await user.click(screen.getByRole('tab', { name: 'Service credentials' }))
    await user.click(await screen.findByRole('button', { name: 'Deactivate' }))
    await waitFor(() => expect(calls('update-service-specific-credential').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Reset' }))
    await waitFor(() => expect(calls('reset-service-specific-credential').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(calls('delete-service-specific-credential').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('owner')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(calls('untag-user').length).toBe(1))
  }, 45000)

  it('runs the role trust, policy, profile, tag and service-linked tabs', async () => {
    const user = userEvent.setup()
    renderAt(
      <Routes>
        <Route path="/iam/roles/:name" element={<IAMRoleDetail />} />
      </Routes>,
      ['/iam/roles/metrics-reader'],
    )
    expect(await screen.findByRole('heading', { name: 'metrics-reader', level: 1 })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Form builder' }))
    expect(await screen.findByText('Statement 1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'JSON' }))
    await user.click(screen.getByRole('button', { name: 'Save description' }))
    await waitFor(() => expect(calls('update-role-description').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Save trust policy' }))
    await waitFor(() => expect(calls('update-assume-role-policy').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'Permissions' }))
    await user.click(await screen.findByRole('button', { name: 'Detach' }))
    await waitFor(() => expect(calls('detach-role-policy').length).toBe(1))
    await screen.findByRole('tab', { name: 'Permissions' })
    await user.click(screen.getByRole('tab', { name: 'Permissions' }))
    await user.click(await screen.findByRole('button', { name: 'Edit' }))
    await waitFor(() => expect(calls('get-role-policy').length).toBe(1))
    expect(await screen.findByDisplayValue(/logs:DescribeLogGroups/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(calls('delete-role-policy').length).toBe(1))
    await screen.findByRole('tab', { name: 'Instance profiles' })

    await user.click(screen.getByRole('tab', { name: 'Instance profiles' }))
    await user.click(await screen.findByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(calls('remove-role-from-instance-profile').length).toBe(1))
    await screen.findByRole('tab', { name: 'Instance profiles' })
    await user.click(screen.getByRole('tab', { name: 'Instance profiles' }))
    const profileTrigger = (await screen.findAllByRole('button')).find(
      (button) => button.textContent.trim() === 'Select an instance profile',
    )
    await user.click(profileTrigger)
    await user.click(await screen.findByText('other-profile'))
    await user.click(screen.getByRole('button', { name: 'Add role to profile' }))
    await waitFor(() => expect(calls('add-role-to-instance-profile').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('owner')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(calls('untag-role').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'Service-linked' }))
    await user.click(screen.getByRole('button', { name: 'Delete service-linked role' }))
    await waitFor(() => expect(calls('delete-service-linked-role').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Check status' }))
    await waitFor(() => expect(calls('get-service-linked-role-deletion-status').length).toBe(1))
    expect(await screen.findByText(/Deletion status: SUCCEEDED/)).toBeTruthy()
  })

  it('runs the policy document edit, versions, entities and tags', async () => {
    const user = userEvent.setup()
    renderAt(
      <Routes>
        <Route path="/iam/policies/:name" element={<IAMPolicyDetail />} />
      </Routes>,
      ['/iam/policies/read-logs?arn=arn%3Aaws%3Aiam%3A%3A111111111111%3Apolicy%2Fread-logs'],
    )
    expect(await screen.findByRole('heading', { name: 'read-logs', level: 1 })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit policy' }))
    await user.click(screen.getByRole('button', { name: 'Form builder' }))
    expect(await screen.findByText('Statement 1')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Save new version' }))
    await waitFor(() => expect(calls('create-policy-version').length).toBe(1))

    await user.click(screen.getAllByRole('tab', { name: /Versions/ })[0])
    await user.click(screen.getAllByRole('button', { name: 'View' })[0])
    await waitFor(() => expect(calls('get-policy-version').length).toBeGreaterThanOrEqual(2))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(calls('delete-policy-version').length).toBe(1))

    await user.click(screen.getByRole('tab', { name: 'Entities' }))
    expect(await screen.findByText(/platform/)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect(await screen.findByText('owner')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Remove' }))
    await waitFor(() => expect(calls('untag-policy').length).toBe(1))
  }, 45000)

  it('creates, opens and updates instance profiles and server certificates', async () => {
    const user = userEvent.setup()
    const profiles = renderAt(
      <Routes>
        <Route path="/iam/instance-profiles" element={<IAMInstanceProfiles />} />
      </Routes>,
      ['/iam/instance-profiles'],
    )
    expect(await screen.findByText('ec2-profile')).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Create instance profile' })[0])
    const createDialog = await screen.findByRole('dialog', { name: 'Create instance profile' })
    fireEvent.change(within(createDialog).getByLabelText('Instance profile name'), {
      target: { value: 'new-profile' },
    })
    await user.click(within(createDialog).getByRole('button', { name: 'Create instance profile' }))
    await waitFor(() => expect(calls('create-instance-profile').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'ec2-profile' }))
    const dialog = await screen.findByRole('dialog', { name: 'Instance profile ec2-profile' })
    expect(await within(dialog).findByText('owner')).toBeTruthy()
    await user.click(within(dialog).getAllByRole('button', { name: 'Remove' })[0])
    await waitFor(() => expect(calls('remove-role-from-instance-profile').length).toBe(1))
    const roleTrigger = (await within(dialog).findAllByRole('button')).find(
      (button) => button.textContent.trim() === 'Select a role',
    )
    await user.click(roleTrigger)
    await user.click(await screen.findByText('lambda-exec'))
    await user.click(within(dialog).getByRole('button', { name: 'Add role' }))
    await waitFor(() => expect(calls('add-role-to-instance-profile').length).toBe(1))
    profiles.unmount()

    renderAt(
      <Routes>
        <Route path="/iam/server-certificates" element={<IAMServerCertificates />} />
      </Routes>,
      ['/iam/server-certificates'],
    )
    expect(await screen.findByText('svc-cert')).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Upload certificate' })[0])
    const upload = await screen.findByRole('dialog', { name: 'Upload server certificate' })
    fireEvent.change(within(upload).getByLabelText('Certificate name'), {
      target: { value: 'new-cert' },
    })
    fireEvent.change(within(upload).getByLabelText('Certificate body (PEM)'), {
      target: { value: '-----BEGIN CERTIFICATE-----' },
    })
    fireEvent.change(within(upload).getByLabelText('Private key (PEM)'), {
      target: { value: `-----BEGIN ${'PRIVATE KEY'}-----` },
    })
    await user.click(within(upload).getByRole('button', { name: 'Upload certificate' }))
    await waitFor(() => expect(calls('upload-server-certificate').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'svc-cert' }))
    const detail = await screen.findByRole('dialog', { name: 'Server certificate svc-cert' })
    expect(await within(detail).findByText(/owner = platform/)).toBeTruthy()
    await user.click(within(detail).getByRole('button', { name: 'Save rename' }))
    await waitFor(() => expect(calls('update-server-certificate').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'svc-cert' }))
    const reopened = await screen.findByRole('dialog', { name: 'Server certificate svc-cert' })
    await user.click(within(reopened).getByRole('button', { name: 'Delete certificate' }))
    await waitFor(() => expect(calls('delete-server-certificate').length).toBe(1))
  }, 45000)

  it('reads authorization details, providers and their SAML metadata', async () => {
    const user = userEvent.setup()
    const report = renderAt(<IAMSection section="report" />, ['/iam/report'])
    await user.click(await screen.findByRole('button', { name: 'Read authorization details' }))
    expect(await screen.findByText(/Users 1 · Groups 1 · Roles 1 · Policies 1/)).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('arn:aws:iam::111111111111:role/example'), {
      target: { value: 'arn:aws:iam::111111111111:role/metrics-reader' },
    })
    await user.click(screen.getByRole('button', { name: 'Generate report' }))
    await waitFor(() => expect(calls('generate-service-last-accessed-details').length).toBe(1))
    await user.click(screen.getByRole('button', { name: 'Read report status' }))
    await waitFor(() => expect(calls('get-service-last-accessed-details').length).toBe(1))
    expect(await screen.findByText(/Status: COMPLETED/)).toBeTruthy()
    report.unmount()

    renderAt(<IAMSection section="providers" />, ['/iam/providers'])
    await user.click(await screen.findByRole('button', { name: 'oidc.example.com' }))
    const oidcDialog = await screen.findByRole('dialog', { name: 'Identity provider oidc.example.com' })
    expect(await within(oidcDialog).findByText(/client-1/)).toBeTruthy()
    await user.click(within(oidcDialog).getByRole('button', { name: 'Close' }))
    await user.click(screen.getByRole('button', { name: 'corp' }))
    const saml = await screen.findByRole('dialog', { name: 'Identity provider corp' })
    const metadata = await within(saml).findByRole('textbox', { name: 'SAML metadata XML' })
    fireEvent.change(metadata, { target: { value: '<EntityDescriptor new="1"/>' } })
    await user.click(within(saml).getByRole('button', { name: 'Save metadata' }))
    await waitFor(() => expect(calls('update-s-a-m-l-provider').length).toBe(1))
  })

  it('creates a service-linked role from the roles page', async () => {
    const user = userEvent.setup()
    renderAt(<IAMSection section="roles" />, ['/iam/roles'])
    await user.click(await screen.findByRole('button', { name: 'Service-linked role' }))
    const dialog = await screen.findByRole('dialog', { name: 'Create service-linked role' })
    fireEvent.change(within(dialog).getByLabelText('AWS service name'), {
      target: { value: 'autoscaling.amazonaws.com' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create service-linked role' }))
    await waitFor(() => expect(calls('create-service-linked-role').length).toBe(1))
  })
})
