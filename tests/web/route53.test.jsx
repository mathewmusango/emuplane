// The Route 53 pages: hosted zones, the create form, and a zone's record sets, details and tags.

import { describe, expect, it } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const ACCOUNT = '111111111111'
const ZONE_ID = 'ZTESTZONE'
const ZONE_NAME = 'example.com.'

const esc = (value) =>
  String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')

const wrap = (root, inner) =>
  `<${root} xmlns="https://route53.amazonaws.com/doc/2013-04-01/">${inner}</${root}>`

function zoneXml(zone) {
  return (
    `<HostedZone><Id>/hostedzone/${zone.id}</Id><Name>${esc(zone.name)}</Name>` +
    `<CallerReference>${esc(zone.caller || 'caller-1')}</CallerReference>` +
    `<Config><Comment>${esc(zone.comment || '')}</Comment>` +
    `<PrivateZone>${zone.private ? 'true' : 'false'}</PrivateZone></Config>` +
    `<ResourceRecordSetCount>${zone.records.length}</ResourceRecordSetCount></HostedZone>`
  )
}

function recordXml(record) {
  let inner = `<Name>${esc(record.Name)}</Name><Type>${esc(record.Type)}</Type>`
  if (record.SetIdentifier) inner += `<SetIdentifier>${esc(record.SetIdentifier)}</SetIdentifier>`
  if (record.TTL) inner += `<TTL>${esc(record.TTL)}</TTL>`
  if (record.AliasTarget) {
    inner +=
      `<AliasTarget><HostedZoneId>${esc(record.AliasTarget.HostedZoneId)}</HostedZoneId>` +
      `<DNSName>${esc(record.AliasTarget.DNSName)}</DNSName>` +
      `<EvaluateTargetHealth>${record.AliasTarget.EvaluateTargetHealth ? 'true' : 'false'}</EvaluateTargetHealth>` +
      `</AliasTarget>`
  }
  if (record.ResourceRecords?.length) {
    inner +=
      '<ResourceRecords>' +
      record.ResourceRecords.map((value) => `<ResourceRecord><Value>${esc(value)}</Value></ResourceRecord>`).join('') +
      '</ResourceRecords>'
  }
  return `<ResourceRecordSet>${inner}</ResourceRecordSet>`
}

function changeInfoXml(change) {
  return (
    `<ChangeInfo><Id>/change/${change.id}</Id><Status>${change.status}</Status>` +
    `<SubmittedAt>2026-12-18T10:00:00.000Z</SubmittedAt></ChangeInfo>`
  )
}

function defaultRecords(zoneName) {
  return [
    {
      Name: zoneName,
      Type: 'SOA',
      TTL: '900',
      ResourceRecords: ['ns-1.awsdns-1.com. hostmaster.example.com. 1 7200 900 1209600 86400'],
    },
    {
      Name: zoneName,
      Type: 'NS',
      TTL: '172800',
      ResourceRecords: ['ns-1.awsdns-1.com.', 'ns-2.awsdns-2.net.'],
    },
  ]
}

// One in-memory Route 53 behind /api/exec, answering the emulator's REST/XML documents.
const route53 = (options = {}) => {
  const state = {
    zones: [
      {
        id: ZONE_ID,
        name: ZONE_NAME,
        comment: options.comment ?? 'Console zone',
        private: false,
        caller: 'caller-1',
        records: options.records ?? defaultRecords(ZONE_NAME),
      },
    ],
    tags: options.tags ?? [],
    changes: [],
    sequence: 0,
  }
  const posts = []

  const error = (code, message, status = 400) => ({
    ok: false,
    status,
    body: wrap('ErrorResponse', `<Error><Type>Sender</Type><Code>${code}</Code><Message>${esc(message)}</Message></Error>`),
    error: message,
  })

  const zoneOf = (id) => state.zones.find((zone) => zone.id === id)

  const recordFromParams = (params) => {
    const provided = params.RecordSetJson ? JSON.parse(params.RecordSetJson) : {}
    const type = String(provided.Type || params.Type || 'A').toUpperCase()
    const rawName = String(provided.Name || params.Name || '')
    const Name = rawName.endsWith('.') ? rawName : `${rawName}.`
    const record = { ...provided, Name, Type: type }
    if (provided.AliasTarget || params.AliasDNSName || params.AliasHostedZoneId) {
      const target = provided.AliasTarget || {}
      let dns = String(target.DNSName || params.AliasDNSName || '')
      if (dns && !dns.endsWith('.')) dns += '.'
      record.AliasTarget = {
        HostedZoneId: target.HostedZoneId || params.AliasHostedZoneId || '',
        DNSName: dns,
        EvaluateTargetHealth:
          target.EvaluateTargetHealth ?? String(params.EvaluateTargetHealth) === 'true',
      }
    } else if (params.Values !== undefined) {
      record.ResourceRecords = String(params.Values)
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
    }
    if (params.TTL !== undefined && !record.AliasTarget) record.TTL = String(params.TTL)
    if (params.SetIdentifier) record.SetIdentifier = params.SetIdentifier
    return record
  }

  const exec = (sent) => {
    const params = sent.params || {}
    switch (sent.operation) {
      case 'list-hosted-zones':
        return {
          ok: true,
          status: 200,
          body: wrap(
            'ListHostedZonesResponse',
            `<HostedZones>${state.zones.map(zoneXml).join('')}</HostedZones>` +
              '<IsTruncated>false</IsTruncated><Marker></Marker><MaxItems>100</MaxItems>',
          ),
        }
      case 'get-hosted-zone': {
        const zone = zoneOf(params.HostedZoneId)
        if (!zone) return error('NoSuchHostedZone', `No hosted zone found with ID: ${params.HostedZoneId}`, 404)
        return {
          ok: true,
          status: 200,
          body: wrap(
            'GetHostedZoneResponse',
            zoneXml(zone) +
              '<DelegationSet><NameServers><NameServer>ns-1.awsdns-1.com.</NameServer>' +
              '<NameServer>ns-2.awsdns-2.net.</NameServer></NameServers></DelegationSet>',
          ),
        }
      }
      case 'create-hosted-zone': {
        state.sequence += 1
        const id = `ZTEST${state.sequence}`
        let name = String(params.Name || '')
        if (!name.endsWith('.')) name += '.'
        const zone = {
          id,
          name,
          comment: params.Comment || '',
          private: Boolean(params.PrivateZone) || Boolean(params.VpcId),
          caller: params.CallerReference || 'caller-console',
          records: defaultRecords(name),
        }
        state.zones.push(zone)
        state.sequence += 1
        const change = { id: `C${state.sequence}`, status: 'PENDING' }
        state.changes.push(change)
        return {
          ok: true,
          status: 201,
          body: wrap(
            'CreateHostedZoneResponse',
            zoneXml(zone) +
              changeInfoXml(change) +
              '<DelegationSet><NameServers><NameServer>ns-1.awsdns-1.com.</NameServer></NameServers></DelegationSet>',
          ),
        }
      }
      case 'update-hosted-zone-comment': {
        const zone = zoneOf(params.HostedZoneId)
        if (!zone) return error('NoSuchHostedZone', 'missing', 404)
        zone.comment = params.Comment || ''
        return { ok: true, status: 200, body: wrap('UpdateHostedZoneCommentResponse', zoneXml(zone)) }
      }
      case 'delete-hosted-zone': {
        const index = state.zones.findIndex((zone) => zone.id === params.HostedZoneId)
        if (index < 0) return error('NoSuchHostedZone', 'missing', 404)
        state.zones.splice(index, 1)
        state.sequence += 1
        return {
          ok: true,
          status: 200,
          body: wrap(
            'DeleteHostedZoneResponse',
            changeInfoXml({ id: `C${state.sequence}`, status: 'PENDING' }),
          ),
        }
      }
      case 'list-resource-record-sets': {
        const zone = zoneOf(params.HostedZoneId)
        if (!zone) return error('NoSuchHostedZone', 'missing', 404)
        return {
          ok: true,
          status: 200,
          body: wrap(
            'ListResourceRecordSetsResponse',
            `<ResourceRecordSets>${zone.records.map(recordXml).join('')}</ResourceRecordSets>` +
              '<IsTruncated>false</IsTruncated><MaxItems>300</MaxItems>',
          ),
        }
      }
      case 'change-resource-record-sets': {
        const zone = zoneOf(params.HostedZoneId)
        if (!zone) return error('NoSuchHostedZone', 'missing', 404)
        const action = String(params.Action || 'UPSERT').toUpperCase()
        const record = recordFromParams(params)
        const key = (item) =>
          `${item.Name}|${item.Type}|${item.SetIdentifier || ''}`
        const existing = zone.records.findIndex((item) => key(item) === key(record))
        if (action === 'CREATE' && existing >= 0) {
          return error('InvalidChangeBatch', 'record already exists')
        }
        if (action === 'DELETE') {
          if (existing < 0) return error('InvalidChangeBatch', 'record was not found')
          zone.records.splice(existing, 1)
        } else if (existing >= 0) {
          zone.records[existing] = record
        } else {
          zone.records.push(record)
        }
        state.sequence += 1
        const change = { id: `C${state.sequence}`, status: 'PENDING' }
        state.changes.push(change)
        return {
          ok: true,
          status: 200,
          body: wrap('ChangeResourceRecordSetsResponse', changeInfoXml(change)),
        }
      }
      case 'get-change': {
        const change = state.changes.find((item) => item.id === params.ChangeId)
        if (!change) return error('NoSuchChange', 'missing', 404)
        change.status = 'INSYNC'
        return { ok: true, status: 200, body: wrap('GetChangeResponse', changeInfoXml(change)) }
      }
      case 'list-tags-for-resource':
        return {
          ok: true,
          status: 200,
          body: wrap(
            'ListTagsForResourceResponse',
            `<ResourceTagSet><ResourceType>hostedzone</ResourceType><ResourceId>${esc(params.ResourceId)}</ResourceId><Tags>` +
              state.tags
                .map((tag) => `<Tag><Key>${esc(tag.Key)}</Key><Value>${esc(tag.Value)}</Value></Tag>`)
                .join('') +
              '</Tags></ResourceTagSet>',
          ),
        }
      case 'change-tags-for-resource': {
        for (const pair of String(params.AddTags || '').split(',')) {
          const [key, value = ''] = pair.split('=').map((part) => part.trim())
          if (!key) continue
          const found = state.tags.find((tag) => tag.Key === key)
          if (found) found.Value = value
          else state.tags.push({ Key: key, Value: value })
        }
        const removed = String(params.RemoveTagKeys || '')
          .split(',')
          .map((key) => key.trim())
          .filter(Boolean)
        state.tags = state.tags.filter((tag) => !removed.includes(tag.Key))
        return { ok: true, status: 200, body: wrap('ChangeTagsForResourceResponse', '') }
      }
      default:
        return { ok: true, status: 200, body: wrap('Response', '') }
    }
  }

  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      return exec(sent)
    },
  })
  return { posts, state }
}

const chooseType = async (user, dialog, optionLabel) => {
  const trigger = within(dialog)
    .getAllByRole('button')
    .find((button) => button.textContent.includes('Routes traffic') || button.textContent.includes('A -'))
  await user.click(trigger)
  await user.click(await screen.findByRole('option', { name: new RegExp(optionLabel) }))
}

describe('route 53', () => {
  it('lists the hosted zones and opens the create page', async () => {
    route53()
    renderAt(<App />, ['/route53/home'])

    expect(await screen.findByText(ZONE_NAME)).toBeTruthy()
    expect(screen.getByRole('columnheader', { name: 'Hosted zone name' })).toBeTruthy()
    expect(screen.getAllByText('Public').length).toBeGreaterThan(0)
    expect(screen.getByText('Console zone')).toBeTruthy()
    expect(screen.getByText(ZONE_ID)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Create hosted zone' }))
    expect(await screen.findByRole('heading', { name: 'Create hosted zone' })).toBeTruthy()
  })

  it('creates a hosted zone and opens it', async () => {
    const { posts } = route53()
    const user = userEvent.setup()
    renderAt(<App />, ['/route53/create'])

    const domain = await screen.findByLabelText('Domain name')
    await user.type(domain, 'new-zone.example.com')
    await user.type(screen.getByLabelText('Description - optional'), 'Created in the console')
    await user.click(screen.getByRole('button', { name: 'Create hosted zone' }))

    await waitFor(() =>
      expect(posts.find((post) => post.operation === 'create-hosted-zone')).toMatchObject({
        service: 'route53',
        operation: 'create-hosted-zone',
        params: { Name: 'new-zone.example.com', Comment: 'Created in the console' },
      }),
    )
    expect(await screen.findByRole('heading', { name: 'new-zone.example.com.' })).toBeTruthy()
    expect(await screen.findByText('Hosted zone new-zone.example.com. created.')).toBeTruthy()
  })

  it('creates an A record, updates it, checks its change and deletes it', async () => {
    const { posts } = route53()
    const user = userEvent.setup()
    renderAt(<App />, ['/route53/hosted-zones/ZTESTZONE'])

    expect(await screen.findByRole('heading', { name: ZONE_NAME })).toBeTruthy()
    await screen.findByText('ns-1.awsdns-1.com. hostmaster.example.com. 1 7200 900 1209600 86400')

    // Create an A record: the editor asks for a TTL and values, not alias fields.
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }))
    let dialog = await screen.findByRole('dialog', { name: 'Create record' })
    await user.type(within(dialog).getByLabelText('Record name'), 'www')
    expect(within(dialog).getByText('Full name: www.example.com.')).toBeTruthy()
    fireEvent.change(within(dialog).getByLabelText('Value'), { target: { value: '192.0.2.10' } })
    await user.click(within(dialog).getByRole('button', { name: 'Create records' }))

    await waitFor(() =>
      expect(posts.find((post) => post.operation === 'change-resource-record-sets')).toMatchObject({
        params: {
          HostedZoneId: ZONE_ID,
          Action: 'CREATE',
          Name: 'www.example.com.',
          Type: 'A',
          TTL: '300',
          Values: '192.0.2.10',
        },
      }),
    )
    expect(await screen.findByText('www.example.com.')).toBeTruthy()
    expect(await screen.findByText(/Record change submitted/)).toBeTruthy()

    // The change status is read with GetChange.
    await user.click(screen.getByRole('button', { name: 'Check status' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'get-change')).toBe(true),
    )
    expect(await screen.findByText(/INSYNC/)).toBeTruthy()

    // Edit the record's value in place.
    const row = screen.getByText('www.example.com.').closest('tr')
    fireEvent.click(within(row).getByRole('button', { name: 'Edit' }))
    dialog = await screen.findByRole('dialog', { name: /Edit record www.example.com./ })
    expect(within(dialog).getByLabelText('Record name').disabled).toBe(true)
    fireEvent.change(within(dialog).getByLabelText('Value'), { target: { value: '192.0.2.20' } })
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }))
    await waitFor(() =>
      expect(
        posts.filter((post) => post.operation === 'change-resource-record-sets').at(-1),
      ).toMatchObject({ params: { Action: 'UPSERT', Name: 'www.example.com.', Values: '192.0.2.20' } }),
    )

    // Delete it: the record set JSON carries the exact values the server returned.
    await waitFor(() => expect(screen.getByText('192.0.2.20')).toBeTruthy())
    const updatedRow = screen.getByText('www.example.com.').closest('tr')
    fireEvent.click(within(updatedRow).getByRole('button', { name: 'Delete' }))
    dialog = await screen.findByRole('dialog', { name: /Delete record www.example.com./ })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() => {
      const last = posts.filter((post) => post.operation === 'change-resource-record-sets').at(-1)
      expect(last.params.Action).toBe('DELETE')
      expect(JSON.parse(last.params.RecordSetJson)).toMatchObject({
        Name: 'www.example.com.',
        Type: 'A',
        ResourceRecords: ['192.0.2.20'],
      })
    })
    await waitFor(() => expect(screen.queryByText('www.example.com.')).toBeNull())
  })

  it('switches the record editor fields for an alias record and creates a CNAME', async () => {
    const { posts } = route53()
    const user = userEvent.setup()
    renderAt(<App />, ['/route53/hosted-zones/ZTESTZONE'])
    await screen.findByRole('heading', { name: ZONE_NAME })

    // Alias is offered for A; checking it replaces TTL and Value with the alias target fields.
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }))
    let dialog = await screen.findByRole('dialog', { name: 'Create record' })
    fireEvent.click(within(dialog).getByLabelText('Alias record'))
    expect(within(dialog).getByLabelText('Alias target DNS name')).toBeTruthy()
    expect(within(dialog).getByLabelText('Alias hosted zone ID')).toBeTruthy()
    expect(within(dialog).queryByLabelText('Value')).toBeNull()
    await user.type(within(dialog).getByLabelText('Record name'), 'app')
    await user.type(
      within(dialog).getByLabelText('Alias target DNS name'),
      'd111111abcdef8.cloudfront.net',
    )
    await user.type(within(dialog).getByLabelText('Alias hosted zone ID'), 'Z2FDTNDATAQYW2')
    await user.click(within(dialog).getByRole('button', { name: 'Create records' }))
    await waitFor(() => {
      const post = posts.find((item) => item.operation === 'change-resource-record-sets')
      expect(post.params).toMatchObject({
        Name: 'app.example.com.',
        Type: 'A',
        AliasDNSName: 'd111111abcdef8.cloudfront.net',
        AliasHostedZoneId: 'Z2FDTNDATAQYW2',
      })
    })
    expect(await screen.findByText('app.example.com.')).toBeTruthy()
    expect(await screen.findByText(/Alias to/)).toBeTruthy()

    // A CNAME uses the TTL and value fields instead; the type select follows the record type.
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Create record' })).toBeNull(),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Create record' }))
    dialog = await screen.findByRole('dialog', { name: 'Create record' })
    await chooseType(user, dialog, 'CNAME')
    expect(within(dialog).getByText(/One target DNS name per line/)).toBeTruthy()
    await user.type(within(dialog).getByLabelText('Record name'), 'cdn')
    fireEvent.change(within(dialog).getByLabelText('Value'), {
      target: { value: 'target.example.com.' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create records' }))
    await waitFor(() =>
      expect(
        posts.filter((post) => post.operation === 'change-resource-record-sets').at(-1).params,
      ).toMatchObject({
        Action: 'CREATE',
        Name: 'cdn.example.com.',
        Type: 'CNAME',
        Values: 'target.example.com.',
      }),
    )
    expect(await screen.findByText('cdn.example.com.')).toBeTruthy()
  })

  it('edits the zone description, edits tags and deletes the zone', async () => {
    const { posts } = route53()
    const user = userEvent.setup()
    renderAt(<App />, ['/route53/hosted-zones/ZTESTZONE'])
    await screen.findByRole('heading', { name: ZONE_NAME })

    await user.click(screen.getByRole('tab', { name: 'Hosted zone details' }))
    expect(await screen.findByText('Name servers')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Edit description' }))
    let dialog = await screen.findByRole('dialog', { name: 'Edit hosted zone description' })
    fireEvent.change(within(dialog).getByLabelText('Description'), {
      target: { value: 'Edited description' },
    })
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.find((post) => post.operation === 'update-hosted-zone-comment').params).toEqual({
        HostedZoneId: ZONE_ID,
        Comment: 'Edited description',
      }),
    )
    expect(await screen.findByText('Edited description')).toBeTruthy()

    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Edit tags' }))
    dialog = await screen.findByRole('dialog', { name: 'Edit hosted zone tags' })
    await user.type(within(dialog).getByLabelText('Tag key'), 'team')
    await user.type(within(dialog).getByLabelText('Tag value'), 'platform')
    await user.click(within(dialog).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.find((post) => post.operation === 'change-tags-for-resource').params).toEqual({
        ResourceType: 'hostedzone',
        ResourceId: ZONE_ID,
        AddTags: 'team=platform',
      }),
    )
    expect(await screen.findByText('team')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: 'Delete hosted zone' }))
    dialog = await screen.findByRole('dialog', { name: `Delete hosted zone ${ZONE_NAME}?` })
    await user.click(within(dialog).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-hosted-zone')).toBe(true),
    )
    expect(await screen.findByText(`Hosted zone ${ZONE_NAME} deleted.`)).toBeTruthy()
  })
})
