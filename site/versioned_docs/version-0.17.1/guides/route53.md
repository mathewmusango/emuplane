---
sidebar_position: 4
title: Route 53 and custom domains
---

The Route 53 pages manage hosted zones and the record sets that point a domain at
something: a CloudFront distribution, an Application Load Balancer, another
hostname or an address. They call the same operations as the AWS CLI and SDKs, so
a record created on the page is what `aws route53 list-resource-record-sets` prints.

## Hosted zones

![The Hosted zones page: each zone's domain name, type, record count, hosted zone ID and description](/img/console/route53.png)

The Hosted zones page lists every zone in the account and offers **Create hosted
zone**. A public zone carries the four name servers the emulator assigns; a private
zone is associated with the VPC chosen in the create form. A zone opens on three
tabs: **Record sets**, **Hosted zone details** and **Tags**. The details tab shows
the hosted zone ID, domain name, type, record count, name servers (or its VPCs for a
private zone), and edits the description; the tags tab reads and writes resource
tags with `ListTagsForResource` and `ChangeTagsForResource`.

## Record sets

The record editor follows the record type. Choosing **A**, **AAAA**, **CNAME**,
**TXT**, **MX**, **NS**, **SOA**, **SRV**, **CAA** or another type changes the value
hint and placeholder; **Alias record** is offered for A and AAAA and replaces the
TTL and value fields with an alias target DNS name, a hosted zone ID and
**Evaluate target health**. **Create record** sends `ChangeResourceRecordSets` with
`CREATE`, **Edit** sends `UPSERT` and **Delete** sends `DELETE` with the exact record
set the list returned, so the emulator deletes the record it shows.

![A hosted zone on its Record sets tab: the default NS and SOA rows, and records created on the page, each with Edit and Delete](/img/console/route53-hosted-zone.png)

The record name is relative to the zone unless it already ends in the zone name;
leaving it blank targets the zone apex. A CNAME cannot sit at the apex, and a zone
that still holds records other than its default NS and SOA records refuses deletion
with `HostedZoneNotEmpty`; the page shows that refusal rather than hiding it.

After a change, the page shows the change id and status and offers **Check status**
(`GetChange`). The emulator answers `PENDING` first and `INSYNC` on the next read,
which is the transition a CLI waiter polls for.

## A custom domain behind CloudFront

To serve a custom domain through a CloudFront distribution, create a hosted zone for
the domain, then create an **Alias** A (and AAAA) record whose alias target is the
distribution's domain name (`d111111abcdef8.cloudfront.net`) and whose alias hosted
zone ID is `Z2FDTNDATAQYW2`. Point the domain's registrar at the name servers the
zone's details tab lists, and add the alternate domain name to the distribution.
The same alias editor covers an Application Load Balancer or any other AWS resource.

## What stays over the wire

`ListHostedZonesByName`, the private-zone VPC associations
(`AssociateVPCWithHostedZone`, `DisassociateVPCFromHostedZone`,
`ListHostedZonesByVPC`) and the five health-check operations are not on the console.
The details tab lists a private zone's associated VPCs read-only, and the
[Route 53 coverage](../reference/route53-coverage.md) page records every operation
with the test behind it. Route 53 is global: in the emulator hosted zones are
account-scoped, so the same zones appear whichever region the top bar names.
