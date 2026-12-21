// EC2 Query/XML answers turned into the row shapes the console tables render.
// Each parser takes the parsed response root (`execResult().result`).
import { first, items, tagsOf, tagValue } from './ec2Xml'

const text = (value, fallback = '') => {
  const resolved = first(value, fallback)
  return typeof resolved === 'object' ? fallback : resolved
}

const named = (node, ...keys) => {
  const tags = tagsOf(node)
  return {
    tags,
    name: tagValue(tags, 'Name') || text(node?.name) || '',
    ...Object.fromEntries(keys.map((key) => [key, text(node?.[key])])),
  }
}

function attribution(node) {
  const tags = tagsOf(node)
  return { tags, name: tagValue(tags, 'Name') || '' }
}

export function parseSgPermissions(value) {
  return items(value).map((permission) => ({
    protocol: text(permission?.ipProtocol, '-1'),
    fromPort: text(permission?.fromPort),
    toPort: text(permission?.toPort),
    ipRanges: items(permission?.ipRanges).map((entry) => ({
      cidr: text(entry?.cidrIp),
      description: text(entry?.description),
    })),
    ipv6Ranges: items(permission?.ipv6Ranges).map((entry) => ({
      cidr: text(entry?.cidrIpv6),
      description: text(entry?.description),
    })),
    prefixLists: items(permission?.prefixListIds).map((entry) => ({
      id: text(entry?.prefixListId),
      description: text(entry?.description),
    })),
    groups: items(permission?.groups).map((entry) => ({
      id: text(entry?.groupId),
      name: text(entry?.groupName),
      userId: text(entry?.userId),
    })),
  }))
}

export function flattenPermissions(permissions, direction, groupId) {
  const rows = []
  for (const permission of permissions) {
    const range =
      permission.protocol === '-1'
        ? 'All traffic'
        : permission.fromPort === permission.toPort
          ? `${permission.fromPort || 0}`
          : `${permission.fromPort || 0} - ${permission.toPort || 'all'}`
    const base = {
      protocol: permission.protocol,
      portRange: range,
      description: '',
      groupId,
    }
    for (const rangeEntry of permission.ipRanges) {
      rows.push({
        ...base,
        id: `${groupId}:${direction}:${permission.protocol}:${range}:${rangeEntry.cidr}`,
        source: rangeEntry.cidr,
        description: rangeEntry.description,
        securityGroupRuleId: '',
      })
    }
    for (const rangeEntry of permission.ipv6Ranges) {
      rows.push({
        ...base,
        id: `${groupId}:${direction}:${permission.protocol}:${range}:${rangeEntry.cidr}`,
        source: rangeEntry.cidr,
        description: rangeEntry.description,
        securityGroupRuleId: '',
      })
    }
    for (const entry of permission.prefixLists) {
      rows.push({
        ...base,
        id: `${groupId}:${direction}:${permission.protocol}:${range}:${entry.id}`,
        source: entry.id,
        description: entry.description,
        securityGroupRuleId: '',
      })
    }
    for (const entry of permission.groups) {
      rows.push({
        ...base,
        id: `${groupId}:${direction}:${permission.protocol}:${range}:${entry.id}`,
        source: entry.id || `${entry.userId || ''}`,
        description: '',
        securityGroupRuleId: '',
      })
    }
    if (!permission.ipRanges.length && !permission.ipv6Ranges.length && !permission.prefixLists.length && !permission.groups.length) {
      rows.push({
        ...base,
        id: `${groupId}:${direction}:${permission.protocol}:${range}:none`,
        source: '',
        securityGroupRuleId: '',
      })
    }
  }
  return rows
}

export function parseInstances(result) {
  return items(result?.reservationSet).flatMap((reservation) =>
    items(reservation?.instancesSet).map((inst) => {
      const tags = tagsOf(inst)
      const blockDevices = items(inst?.blockDeviceMapping).map((mapping) => ({
        deviceName: text(mapping?.deviceName),
        volumeId: text(mapping?.ebs?.volumeId),
        snapshotId: text(mapping?.ebs?.snapshotId),
        volumeSize: text(mapping?.ebs?.volumeSize),
        volumeType: text(mapping?.ebs?.volumeType),
        deleteOnTermination: text(mapping?.ebs?.deleteOnTermination),
        encrypted: text(mapping?.ebs?.encrypted),
      }))
      return {
        id: text(inst?.instanceId),
        imageId: text(inst?.imageId),
        state: text(inst?.instanceState?.name),
        stateCode: text(inst?.instanceState?.code),
        type: text(inst?.instanceType),
        keyName: text(inst?.keyName),
        launchTime: text(inst?.launchTime),
        az: text(inst?.placement?.availabilityZone),
        placementGroup: text(inst?.placement?.groupName),
        tenancy: text(inst?.placement?.tenancy),
        privateDnsName: text(inst?.privateDnsName),
        privateIp: text(inst?.privateIpAddress),
        publicDns: text(inst?.dnsName),
        publicIp: text(inst?.ipAddress),
        sourceDestCheck: text(inst?.sourceDestCheck),
        subnetId: text(inst?.subnetId),
        vpcId: text(inst?.vpcId),
        architecture: text(inst?.architecture),
        rootDeviceType: text(inst?.rootDeviceType),
        rootDeviceName: text(inst?.rootDeviceName),
        blockDevices,
        securityGroups: items(inst?.groupSet).map((group) => ({
          id: text(group?.groupId),
          name: text(group?.groupName),
        })),
        iamInstanceProfile: inst?.iamInstanceProfile
          ? {
              arn: text(inst.iamInstanceProfile.arn),
              id: text(inst.iamInstanceProfile.id),
            }
          : null,
        virtualization: text(inst?.virtualizationType),
        hypervisor: text(inst?.hypervisor),
        monitoring: text(inst?.monitoring?.state),
        maintenanceOptions: inst?.maintenanceOptions || null,
        metadataOptions: inst?.metadataOptions || null,
        tags,
        name: tagValue(tags, 'Name'),
      }
    }),
  )
}

export function parseInstanceStatuses(result) {
  return items(result?.instanceStatusSet).map((entry) => ({
    id: text(entry?.instanceId),
    az: text(entry?.availabilityZone),
    state: text(entry?.instanceState?.name),
    system: text(entry?.systemStatus?.status),
    instance: text(entry?.instanceStatus?.status),
    systemDetails: items(entry?.systemStatus?.details).map((detail) => ({
      name: text(detail?.name),
      status: text(detail?.status),
    })),
    instanceDetails: items(entry?.instanceStatus?.details).map((detail) => ({
      name: text(detail?.name),
      status: text(detail?.status),
    })),
  }))
}

export function parseInstanceCreditSpecifications(result) {
  return items(result?.instanceCreditSpecificationSet).map((entry) => ({
    id: text(entry?.instanceId),
    cpuCredits: text(entry?.cpuCredits),
  }))
}

export function parseInstanceTypes(result) {
  return items(result?.instanceTypeSet).map((entry) => ({
    instanceType: text(entry?.instanceType),
    currentGeneration: text(entry?.currentGeneration) === 'true',
    freeTierEligible: text(entry?.freeTierEligible) === 'true',
    burstable: text(entry?.burstablePerformanceSupported) === 'true',
    vcpus: text(entry?.vCpuInfo?.defaultVCpus),
    memory: text(entry?.memoryInfo?.sizeInMiB),
    network: text(entry?.networkInfo?.networkPerformance),
    architecture: first(entry?.processorInfo?.supportedArchitectures),
    hypervisor: text(entry?.hypervisor),
    bareMetal: text(entry?.bareMetal) === 'true',
    ebsOptimized: text(entry?.ebsInfo?.ebsOptimizedSupport),
    storage: text(entry?.instanceStorageSupported) === 'true' ? 'Instance store' : 'EBS only',
  }))
}

export function parseImages(result) {
  return items(result?.imagesSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.imageId),
      name: text(entry?.name) || text(entry?.imageLocation),
      description: text(entry?.description),
      state: text(entry?.imageState),
      ownerId: text(entry?.imageOwnerId),
      ownerAlias: text(entry?.imageOwnerAlias),
      public: text(entry?.isPublic) === 'true',
      architecture: text(entry?.architecture),
      platform: text(entry?.platform) || 'Linux/UNIX',
      platformDetails: text(entry?.platformDetails),
      rootDeviceType: text(entry?.rootDeviceType),
      rootDeviceName: text(entry?.rootDeviceName),
      virtualizationType: text(entry?.virtualizationType),
      imageType: text(entry?.imageType),
      creationDate: text(entry?.creationDate),
      tags,
      tagName: tagValue(tags, 'Name'),
    }
  })
}

export function parseSecurityGroups(result) {
  return items(result?.securityGroupInfo ?? result?.groupSet).map((entry) => {
    const tags = tagsOf(entry)
    const ingress = parseSgPermissions(entry?.ipPermissions)
    const egress = parseSgPermissions(entry?.ipPermissionsEgress)
    const inbound = flattenPermissions(ingress, 'ingress', text(entry?.groupId))
    const outbound = flattenPermissions(egress, 'egress', text(entry?.groupId))
    return {
      id: text(entry?.groupId),
      groupName: text(entry?.groupName),
      name: tagValue(tags, 'Name') || text(entry?.groupName),
      description: text(entry?.groupDescription),
      vpcId: text(entry?.vpcId),
      ownerId: text(entry?.ownerId),
      ingress,
      egress,
      inboundCount: inbound.length,
      outboundCount: outbound.length,
      tags,
    }
  })
}

export function parseSecurityGroupRules(result) {
  return items(result?.securityGroupRuleSet).map((entry) => ({
    id: text(entry?.securityGroupRuleId),
    groupId: text(entry?.groupId),
    groupOwnerId: text(entry?.groupOwnerId),
    isEgress: text(entry?.isEgress) === 'true',
    ipProtocol: text(entry?.ipProtocol, '-1'),
    fromPort: text(entry?.fromPort),
    toPort: text(entry?.toPort),
    cidrIpv4: text(entry?.cidrIpv4),
    cidrIpv6: text(entry?.cidrIpv6),
    prefixListId: text(entry?.prefixListId),
    referencedGroupId: text(entry?.referencedGroupInfo?.groupId),
    description: text(entry?.description),
    tags: tagsOf(entry),
  }))
}

export function parseKeyPairs(result) {
  return items(result?.keySet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      name: text(entry?.keyName),
      fingerprint: text(entry?.keyFingerprint),
      id: text(entry?.keyPairId),
      keyType: text(entry?.keyType) || 'rsa',
      createTime: text(entry?.createTime),
      publicKey: text(entry?.publicKey),
      tags,
    }
  })
}

export function parsePlacementGroups(result) {
  return items(result?.placementGroupSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.groupId),
      name: text(entry?.groupName),
      state: text(entry?.state),
      strategy: text(entry?.strategy),
      partitionCount: text(entry?.partitionCount),
      spreadLevel: text(entry?.spreadLevel),
      arn: text(entry?.groupArn),
      tags,
    }
  })
}

export function parseVpcs(result) {
  return items(result?.vpcSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.vpcId),
      state: text(entry?.state),
      cidr: text(entry?.cidrBlock),
      isDefault: text(entry?.isDefault) === 'true',
      dhcpOptionsId: text(entry?.dhcpOptionsId),
      tenancy: text(entry?.instanceTenancy),
      ownerId: text(entry?.ownerId),
      associations: items(entry?.cidrBlockAssociationSet).map((assoc) => ({
        id: text(assoc?.associationId),
        cidr: text(assoc?.cidrBlock),
        state: text(assoc?.cidrBlockState?.state),
      })),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseVpcAttributes(result) {
  return {
    vpcId: text(result?.vpcId),
    dnsSupport: text(result?.enableDnsSupport?.value),
    dnsHostnames: text(result?.enableDnsHostnames?.value),
    networkAddressUsageMetrics: text(result?.enableNetworkAddressUsageMetrics?.value),
  }
}

export function parseSubnets(result) {
  return items(result?.subnetSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.subnetId),
      arn: text(entry?.subnetArn),
      state: text(entry?.state),
      vpcId: text(entry?.vpcId),
      cidr: text(entry?.cidrBlock),
      available: text(entry?.availableIpAddressCount),
      az: text(entry?.availabilityZone),
      azId: text(entry?.availabilityZoneId),
      defaultForAz: text(entry?.defaultForAz) === 'true',
      mapPublicIpOnLaunch: text(entry?.mapPublicIpOnLaunch) === 'true',
      ownerId: text(entry?.ownerId),
      dns64: text(entry?.enableDns64) === 'true',
      hostnameType: text(entry?.privateDnsNameOptionsOnLaunch?.hostnameType),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseAvailabilityZones(result) {
  return items(result?.availabilityZoneInfo).map((entry) => ({
    name: text(entry?.zoneName),
    id: text(entry?.zoneId),
    state: text(entry?.zoneState),
    region: text(entry?.regionName),
    groupName: text(entry?.groupName),
    type: text(entry?.zoneType),
  }))
}

export function parseInternetGateways(result) {
  return items(result?.internetGatewaySet).map((entry) => {
    const tags = tagsOf(entry)
    const attachments = items(entry?.attachmentSet).map((assoc) => ({
      vpcId: text(assoc?.vpcId),
      state: text(assoc?.state),
    }))
    return {
      id: text(entry?.internetGatewayId),
      ownerId: text(entry?.ownerId),
      attachments,
      vpcId: attachments[0]?.vpcId || '',
      state: attachments[0]?.state || 'detached',
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseEgressOnlyGateways(result) {
  return items(result?.egressOnlyInternetGatewaySet).map((entry) => {
    const tags = tagsOf(entry)
    const attachments = items(entry?.attachmentSet).map((assoc) => ({
      vpcId: text(assoc?.vpcId),
      state: text(assoc?.state),
    }))
    return {
      id: text(entry?.egressOnlyInternetGatewayId),
      attachments,
      vpcId: attachments[0]?.vpcId || '',
      state: attachments[0]?.state || '',
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseNatGateways(result) {
  return items(result?.natGatewaySet).map((entry) => {
    const tags = tagsOf(entry)
    const addresses = items(entry?.natGatewayAddressSet).map((address) => ({
      allocationId: text(address?.allocationId),
      networkInterfaceId: text(address?.networkInterfaceId),
      privateIp: text(address?.privateIp),
      publicIp: text(address?.publicIp),
      associationId: text(address?.associationId),
      isPrimary: text(address?.isPrimary) === 'true',
      status: text(address?.status),
    }))
    return {
      id: text(entry?.natGatewayId),
      subnetId: text(entry?.subnetId),
      vpcId: text(entry?.vpcId),
      state: text(entry?.state),
      connectivityType: text(entry?.connectivityType),
      createTime: text(entry?.createTime),
      addresses,
      primary: addresses.find((address) => address.isPrimary) || addresses[0] || {},
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseNetworkAcls(result) {
  return items(result?.networkAclSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.networkAclId),
      vpcId: text(entry?.vpcId),
      isDefault: text(entry?.default) === 'true',
      ownerId: text(entry?.ownerId),
      entries: items(entry?.entrySet).map((rule) => ({
        ruleNumber: text(rule?.ruleNumber),
        protocol: text(rule?.protocol),
        ruleAction: text(rule?.ruleAction),
        egress: text(rule?.egress) === 'true',
        cidrBlock: text(rule?.cidrBlock),
        ipv6CidrBlock: text(rule?.ipv6CidrBlock),
        portFrom: text(rule?.portRange?.from),
        portTo: text(rule?.portRange?.to),
        icmpCode: text(rule?.icmpTypeCode?.code),
        icmpType: text(rule?.icmpTypeCode?.type),
        entryId: `${text(entry?.networkAclId)}:${text(rule?.ruleNumber)}:${text(rule?.egress)}:${text(rule?.protocol)}:${text(rule?.cidrBlock) || text(rule?.ipv6CidrBlock)}`,
      })),
      associations: items(entry?.associationSet).map((assoc) => ({
        id: text(assoc?.networkAclAssociationId),
        aclId: text(assoc?.networkAclId),
        subnetId: text(assoc?.subnetId),
      })),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseRouteTables(result) {
  return items(result?.routeTableSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.routeTableId),
      vpcId: text(entry?.vpcId),
      ownerId: text(entry?.ownerId),
      routes: items(entry?.routeSet).map((route) => ({
        id: `${text(entry?.routeTableId)}:${text(route?.destinationCidrBlock) || text(route?.destinationIpv6CidrBlock) || text(route?.destinationPrefixListId)}`,
        destinationCidrBlock: text(route?.destinationCidrBlock),
        destinationIpv6CidrBlock: text(route?.destinationIpv6CidrBlock),
        destinationPrefixListId: text(route?.destinationPrefixListId),
        gatewayId: text(route?.gatewayId),
        natGatewayId: text(route?.natGatewayId),
        instanceId: text(route?.instanceId),
        vpcPeeringConnectionId: text(route?.vpcPeeringConnectionId),
        transitGatewayId: text(route?.transitGatewayId),
        networkInterfaceId: text(route?.networkInterfaceId),
        egressOnlyInternetGatewayId: text(route?.egressOnlyInternetGatewayId),
        state: text(route?.state),
        origin: text(route?.origin),
      })),
      associations: items(entry?.associationSet).map((assoc) => ({
        id: text(assoc?.routeTableAssociationId),
        routeTableId: text(assoc?.routeTableId),
        main: text(assoc?.main) === 'true',
        subnetId: text(assoc?.subnetId),
        state: text(assoc?.associationState?.state),
      })),
      propagatingVgws: items(entry?.propagatingVgwSet).map((vgw) => text(vgw?.gatewayId)),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseNetworkInterfaces(result) {
  return items(result?.networkInterfaceSet).map((entry) => {
    const tags = tagsOf(entry)
    const attachment = entry?.attachment
      ? {
          id: text(entry.attachment.attachmentId),
          instanceId: text(entry.attachment.instanceId),
          deviceIndex: text(entry.attachment.deviceIndex),
          status: text(entry.attachment.status),
          attachTime: text(entry.attachment.attachTime),
          deleteOnTermination: text(entry.attachment.deleteOnTermination),
        }
      : null
    return {
      id: text(entry?.networkInterfaceId),
      description: text(entry?.description),
      subnetId: text(entry?.subnetId),
      vpcId: text(entry?.vpcId),
      az: text(entry?.availabilityZone),
      status: text(entry?.status),
      privateIp: text(entry?.privateIpAddress),
      mac: text(entry?.macAddress),
      interfaceType: text(entry?.interfaceType),
      ownerId: text(entry?.ownerId),
      sourceDestCheck: text(entry?.sourceDestCheck) === 'true',
      attachment,
      groups: items(entry?.groupSet).map((group) => ({
        id: text(group?.groupId),
        name: text(group?.groupName),
      })),
      privateIps: items(entry?.privateIpAddressesSet).map((ip) => ({
        address: text(ip?.privateIpAddress),
        primary: text(ip?.primary) === 'true',
      })),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseAddresses(result) {
  return items(result?.addressesSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      allocationId: text(entry?.allocationId),
      publicIp: text(entry?.publicIp),
      domain: text(entry?.domain),
      associationId: text(entry?.associationId),
      instanceId: text(entry?.instanceId),
      networkInterfaceId: text(entry?.networkInterfaceId),
      privateIpAddress: text(entry?.privateIpAddress),
      publicIpv4Pool: text(entry?.publicIpv4Pool),
      networkBorderGroup: text(entry?.networkBorderGroup),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseAddressesAttributes(result) {
  return items(result?.addressSet).map((entry) => ({
    allocationId: text(entry?.allocationId),
    ptrRecord: text(entry?.ptrRecord),
  }))
}

export function parseTags(result) {
  return items(result?.tagSet).map((entry) => ({
    id: `${text(entry?.resourceId)}:${text(entry?.key)}`,
    resourceId: text(entry?.resourceId),
    resourceType: text(entry?.resourceType),
    key: text(entry?.key),
    value: text(entry?.value),
  }))
}

export function parseVpcPeeringConnections(result) {
  return items(result?.vpcPeeringConnectionSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.vpcPeeringConnectionId),
      requesterVpcId: text(entry?.requesterVpcInfo?.vpcId),
      requesterOwnerId: text(entry?.requesterVpcInfo?.ownerId),
      requesterRegion: text(entry?.requesterVpcInfo?.region),
      accepterVpcId: text(entry?.accepterVpcInfo?.vpcId),
      accepterOwnerId: text(entry?.accepterVpcInfo?.ownerId),
      accepterRegion: text(entry?.accepterVpcInfo?.region),
      status: text(entry?.status?.code),
      statusMessage: text(entry?.status?.message),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseDhcpOptions(result) {
  return items(result?.dhcpOptionsSet).map((entry) => {
    const tags = tagsOf(entry)
    const configurations = items(entry?.dhcpConfigurationSet).map((config) => ({
      key: text(config?.key),
      values: items(config?.valueSet).map((value) => text(value?.value ?? value)),
    }))
    return {
      id: text(entry?.dhcpOptionsId),
      configurations,
      ownerId: text(entry?.ownerId),
      tags,
      name: tagValue(tags, 'Name'),
      summary: configurations.map((config) => `${config.key}=${config.values.join(', ')}`).join(' · '),
    }
  })
}

export function parseVpcEndpoints(result) {
  return items(result?.vpcEndpointSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.vpcEndpointId),
      type: text(entry?.vpcEndpointType),
      vpcId: text(entry?.vpcId),
      serviceName: text(entry?.serviceName),
      state: text(entry?.state),
      ownerId: text(entry?.ownerId),
      routeTableIds: items(entry?.routeTableIdSet).map((value) => text(value)),
      subnetIds: items(entry?.subnetIdSet).map((value) => text(value)),
      groupIds: items(entry?.groupSet).map((group) => text(group?.groupId)),
      policyDocument: text(entry?.policyDocument),
      privateDnsEnabled: text(entry?.privateDnsEnabled) === 'true',
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parsePrefixLists(result) {
  return items(result?.prefixListSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.prefixListId),
      name: text(entry?.prefixListName),
      state: text(entry?.state),
      addressFamily: text(entry?.addressFamily),
      maxEntries: text(entry?.maxEntries),
      version: text(entry?.version),
      arn: text(entry?.prefixListArn),
      ownerId: text(entry?.ownerId),
      cidrs: items(entry?.cidrSet).map((value) => text(value)),
      tags,
      managed: Boolean(text(entry?.state)) || Boolean(text(entry?.addressFamily)),
    }
  })
}

export function parsePrefixListEntries(result) {
  return items(result?.entrySet).map((entry) => ({
    cidr: text(entry?.cidr),
    description: text(entry?.description),
  }))
}

export function parseVpnGateways(result) {
  return items(result?.vpnGatewaySet).map((entry) => {
    const tags = tagsOf(entry)
    const attachments = items(entry?.attachments).map((assoc) => ({
      vpcId: text(assoc?.vpcId),
      state: text(assoc?.state),
    }))
    return {
      id: text(entry?.vpnGatewayId),
      state: text(entry?.state),
      type: text(entry?.type),
      availabilityZone: text(entry?.availabilityZone),
      amazonSideAsn: text(entry?.amazonSideAsn),
      attachments,
      vpcId: attachments[0]?.vpcId || '',
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseCustomerGateways(result) {
  return items(result?.customerGatewaySet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.customerGatewayId),
      bgpAsn: text(entry?.bgpAsn),
      ipAddress: text(entry?.ipAddress),
      type: text(entry?.type),
      state: text(entry?.state),
      deviceName: text(entry?.deviceName),
      certificateArn: text(entry?.certificateArn),
      bgpAsnExtended: text(entry?.bgpAsnExtended),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseVpnConnections(result) {
  return items(result?.vpnConnectionSet).map((entry) => {
    const tags = tagsOf(entry)
    const options = entry?.options || {}
    return {
      id: text(entry?.vpnConnectionId),
      state: text(entry?.state),
      type: text(entry?.type),
      category: text(entry?.category),
      customerGatewayId: text(entry?.customerGatewayId),
      vpnGatewayId: text(entry?.vpnGatewayId),
      transitGatewayId: text(entry?.transitGatewayId),
      staticRoutesOnly: text(options?.staticRoutesOnly) === 'true',
      routes: items(entry?.routes).map((route) => ({
        cidr: text(route?.destinationCidrBlock),
        state: text(route?.state),
      })),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseLaunchTemplates(result) {
  return items(result?.launchTemplates).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.launchTemplateId),
      name: text(entry?.launchTemplateName),
      createTime: text(entry?.createTime),
      createdBy: text(entry?.createdBy),
      defaultVersion: text(entry?.defaultVersionNumber),
      latestVersion: text(entry?.latestVersionNumber),
      tags,
    }
  })
}

export function parseLaunchTemplateVersions(result) {
  return items(result?.launchTemplateVersionSet).map((entry) => ({
    id: `${text(entry?.launchTemplateId)}:${text(entry?.versionNumber)}`,
    launchTemplateId: text(entry?.launchTemplateId),
    name: text(entry?.launchTemplateName),
    versionNumber: text(entry?.versionNumber),
    versionDescription: text(entry?.versionDescription),
    defaultVersion: text(entry?.defaultVersion) === 'true',
    createTime: text(entry?.createTime),
    data: entry?.launchTemplateData || {},
  }))
}

export function parseFleets(result) {
  return items(result?.fleetSet).map((entry) => {
    const tags = tagsOf(entry)
    const capacity = entry?.targetCapacitySpecification || {}
    return {
      id: text(entry?.fleetId),
      state: text(entry?.fleetState),
      activityStatus: text(entry?.activityStatus),
      type: text(entry?.type),
      fulfilledCapacity: text(entry?.fulfilledCapacity),
      fulfilledOnDemand: text(entry?.fulfilledOnDemandCapacity),
      totalTarget: text(capacity.totalTargetCapacity),
      onDemandTarget: text(capacity.onDemandTargetCapacity),
      spotTarget: text(capacity.spotTargetCapacity),
      defaultCapacityType: text(capacity.defaultTargetCapacityType),
      createTime: text(entry?.createTime),
      instances: items(entry?.fleetInstanceSet).flatMap((item) =>
        items(item?.instanceIds).map((instanceId) => ({
          instanceId: text(instanceId),
          lifecycle: text(item?.lifecycle),
          instanceType: text(item?.instanceType),
        })),
      ),
      tags,
    }
  })
}

export function parseFlowLogs(result) {
  return items(result?.flowLogSet).map((entry) => {
    const tags = tagsOf(entry)
    return {
      id: text(entry?.flowLogId),
      resourceId: text(entry?.resourceId),
      resourceType: text(entry?.resourceType),
      trafficType: text(entry?.trafficType),
      destinationType: text(entry?.logDestinationType),
      destination: text(entry?.logDestination),
      logGroupName: text(entry?.logGroupName),
      status: text(entry?.flowLogStatus),
      creationTime: text(entry?.creationTime),
      maxAggregationInterval: text(entry?.maxAggregationInterval),
      deliverRole: text(entry?.deliverLogsPermissionArn),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseTransitGateways(result) {
  return items(result?.transitGatewaySet).map((entry) => {
    const tags = tagsOf(entry)
    const options = entry?.options || {}
    return {
      id: text(entry?.transitGatewayId),
      arn: text(entry?.transitGatewayArn),
      state: text(entry?.state),
      description: text(entry?.description),
      ownerId: text(entry?.ownerId),
      createTime: text(entry?.creationTime),
      options,
      amazonSideAsn: text(options.amazonSideAsn),
      defaultAssociation: text(options.defaultRouteTableAssociation),
      defaultPropagation: text(options.defaultRouteTablePropagation),
      tags,
      name: tagValue(tags, 'Name'),
    }
  })
}

export function parseTransitGatewayAttachments(result) {
  return items(result?.transitGatewayAttachmentSet ?? result?.transitGatewayAttachments ?? result?.transitGatewayVpcAttachments).map((entry) => ({
    id: text(entry?.transitGatewayAttachmentId),
    transitGatewayId: text(entry?.transitGatewayId),
    vpcId: text(entry?.vpcId ?? entry?.resourceId),
    resourceType: text(entry?.resourceType),
    state: text(entry?.state),
    subnets: items(entry?.subnetIds).map((value) => text(value)),
    association: entry?.association
      ? {
          routeTableId: text(entry.association.transitGatewayRouteTableId),
          state: text(entry.association.state),
        }
      : null,
    createTime: text(entry?.creationTime),
    tags: tagsOf(entry),
  }))
}

export function parseTransitGatewayRouteTables(result) {
  return items(result?.transitGatewayRouteTables ?? result?.transitGatewayRouteTableSet).map((entry) => ({
    id: text(entry?.transitGatewayRouteTableId),
    transitGatewayId: text(entry?.transitGatewayId),
    state: text(entry?.state),
    defaultAssociation: text(entry?.defaultAssociationRouteTable) === 'true',
    defaultPropagation: text(entry?.defaultPropagationRouteTable) === 'true',
    createTime: text(entry?.creationTime),
    tags: tagsOf(entry),
  }))
}

export function parseTransitGatewayAssociations(result) {
  return items(result?.associations).map((entry) => ({
    attachmentId: text(entry?.transitGatewayAttachmentId),
    resourceId: text(entry?.resourceId),
    resourceType: text(entry?.resourceType),
    state: text(entry?.transitGatewayAssociation?.state ?? entry?.state),
    routeTableId: text(entry?.transitGatewayAssociation?.transitGatewayRouteTableId ?? entry?.transitGatewayRouteTableId),
  }))
}

export function parseTransitGatewayPropagations(result) {
  return items(result?.propagations).map((entry) => ({
    attachmentId: text(entry?.transitGatewayAttachmentId),
    resourceId: text(entry?.resourceId),
    resourceType: text(entry?.resourceType),
    state: text(entry?.transitGatewayPropagation?.state ?? entry?.state),
    routeTableId: text(entry?.transitGatewayPropagation?.transitGatewayRouteTableId ?? entry?.transitGatewayRouteTableId),
  }))
}

export function parseTransitGatewayRoutes(result) {
  return items(result?.routeSet ?? result?.routes).map((entry) => ({
    destinationCidr: text(entry?.destinationCidrBlock),
    state: text(entry?.state),
    type: text(entry?.type),
    attachmentId: items(entry?.transitGatewayAttachments).map((att) => text(att?.transitGatewayAttachmentId)).join(', '),
    resourceId: items(entry?.transitGatewayAttachments).map((att) => text(att?.resourceId)).join(', '),
    resourceType: items(entry?.transitGatewayAttachments).map((att) => text(att?.resourceType)).join(', '),
    id: text(entry?.destinationCidrBlock),
  }))
}

export function parseVerifiedAccessInstances(result) {
  return items(result?.verifiedAccessInstanceSet).map((entry) => ({
    id: text(entry?.verifiedAccessInstanceId),
    description: text(entry?.description),
    fipsEnabled: text(entry?.fipsEnabled) === 'true',
    createTime: text(entry?.creationTime),
    lastUpdatedTime: text(entry?.lastUpdatedTime),
    trustProviders: items(entry?.verifiedAccessTrustProviderSet).map((provider) => ({
      id: text(provider?.verifiedAccessTrustProviderId),
      type: text(provider?.trustProviderType),
      description: text(provider?.description),
    })),
    tags: tagsOf(entry),
  }))
}

export function parseVerifiedAccessTrustProviders(result) {
  return items(result?.verifiedAccessTrustProviderSet).map((entry) => ({
    id: text(entry?.verifiedAccessTrustProviderId),
    type: text(entry?.trustProviderType),
    userType: text(entry?.userTrustProviderType),
    deviceType: text(entry?.deviceTrustProviderType),
    policyReferenceName: text(entry?.policyReferenceName),
    description: text(entry?.description),
    createTime: text(entry?.creationTime),
    lastUpdatedTime: text(entry?.lastUpdatedTime),
    oidc: entry?.oidcOptions || null,
    device: entry?.deviceOptions || null,
    tags: tagsOf(entry),
  }))
}

export function parseVerifiedAccessGroups(result) {
  return items(result?.verifiedAccessGroupSet).map((entry) => ({
    id: text(entry?.verifiedAccessGroupId),
    instanceId: text(entry?.verifiedAccessInstanceId),
    arn: text(entry?.verifiedAccessGroupArn),
    description: text(entry?.description),
    owner: text(entry?.owner),
    createTime: text(entry?.creationTime),
    lastUpdatedTime: text(entry?.lastUpdatedTime),
    tags: tagsOf(entry),
  }))
}

export function parseVerifiedAccessEndpoints(result) {
  return items(result?.verifiedAccessEndpointSet).map((entry) => ({
    id: text(entry?.verifiedAccessEndpointId),
    groupId: text(entry?.verifiedAccessGroupId),
    instanceId: text(entry?.verifiedAccessInstanceId),
    type: text(entry?.endpointType),
    attachmentType: text(entry?.attachmentType),
    applicationDomain: text(entry?.applicationDomain),
    endpointDomain: text(entry?.endpointDomain),
    certificateArn: text(entry?.domainCertificateArn),
    description: text(entry?.description),
    status: text(entry?.status?.code),
    createTime: text(entry?.creationTime),
    lastUpdatedTime: text(entry?.lastUpdatedTime),
    networkInterface: entry?.networkInterfaceOptions || null,
    loadBalancer: entry?.loadBalancerOptions || null,
    securityGroups: items(entry?.securityGroupIdSet).map((value) => text(value)),
    tags: tagsOf(entry),
  }))
}

export function parseVerifiedAccessLogging(result) {
  return items(result?.loggingConfigurationSet).map((entry) => {
    const logs = entry?.accessLogs || {}
    return {
      id: text(entry?.verifiedAccessInstanceId),
      logVersion: text(logs?.logVersion),
      includeTrustContext: text(logs?.includeTrustContext) === 'true',
      s3: logs?.s3 || null,
      cloudWatchLogs: logs?.cloudWatchLogs || null,
      firehose: logs?.kinesisDataFirehose || null,
    }
  })
}

export function parseSpotRequests(result) {
  return items(result?.spotInstanceRequestSet).map((entry) => ({
    id: text(entry?.spotInstanceRequestId),
    state: text(entry?.state),
    status: text(entry?.status?.code),
    type: text(entry?.type),
    instanceType: text(entry?.launchSpecification?.instanceType),
    created: text(entry?.createTime),
  }))
}

export function parseCapacityReservations(result) {
  return items(result?.capacityReservationSet).map((entry) => ({
    id: text(entry?.capacityReservationId),
    state: text(entry?.state),
    instanceType: text(entry?.instanceType),
    az: text(entry?.availabilityZone),
    total: text(entry?.totalInstanceCount),
    available: text(entry?.availableInstanceCount),
    tenancy: text(entry?.tenancy),
  }))
}

export function parseIamProfileAssociations(result) {
  return items(result?.iamInstanceProfileAssociationSet).map((entry) => ({
    id: text(entry?.associationId),
    instanceId: text(entry?.instanceId),
    state: text(entry?.state),
    timestamp: text(entry?.timestamp),
    profileArn: text(entry?.iamInstanceProfile?.arn),
    profileId: text(entry?.iamInstanceProfile?.id),
  }))
}

export function parseImageAttribute(result) {
  return {
    imageId: text(result?.imageId),
    attribute: text(result?.attribute),
    description:
      typeof result?.description === 'string' ? result.description : text(result?.description?.value),
    imdsSupport: text(result?.imdsSupport?.value),
    launchPermissions: items(result?.launchPermission).map((entry) => ({
      userId: text(entry?.userId),
      group: text(entry?.group),
    })),
  }
}

export { named, attribution, text }
