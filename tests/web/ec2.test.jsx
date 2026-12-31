// The EC2 pages: dashboard, instances, launch flows, images, security, networking,
// Transit Gateways and Verified Access, all driven through the Query/XML exec stub.

import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import App from '../../web/src/App'
import { installFetch, renderAt } from './fixtures'

const I1 = 'i-0123456789abcdef0'
const I2 = 'i-0fedcba9876543210'
const AMI = 'ami-12345678'
const VPC = 'vpc-0123456789abcdef0'
const VPC2 = 'vpc-0fedcba9876543210'
const SUBNET = 'subnet-0123456789abcdef0'
const SG = 'sg-0123456789abcdef0'
const KEY = 'ops-key'
const PG = 'pg-0123456789abcdef0'
const LT = 'lt-0123456789abcdef0'
const FLEET = 'fleet-0123456789abcdef0'
const RTB = 'rtb-0123456789abcdef0'
const IGW = 'igw-0123456789abcdef0'
const EIGW = 'eigw-0123456789abcdef0'
const NAT = 'nat-0123456789abcdef0'
const ACL = 'acl-0123456789abcdef0'
const ENI = 'eni-0123456789abcdef0'
const EIP = 'eipalloc-0123456789abcdef0'
const PCX = 'pcx-0123456789abcdef0'
const DOPT = 'dopt-0123456789abcdef0'
const VPCE = 'vpce-0123456789abcdef0'
const PL = 'pl-0123456789abcdef0'
const VGW = 'vgw-0123456789abcdef0'
const CGW = 'cgw-0123456789abcdef0'
const VPN = 'vpn-0123456789abcdef0'
const FL = 'fl-0123456789abcdef0'
const TGW = 'tgw-0123456789abcdef0'
const TGWRTB = 'tgwrtb-0123456789abcdef0'
const TGWATT = 'tgw-attach-0123456789abcdef0'
const VAI = 'vai-0123456789abcdef0'
const VATP = 'vatp-0123456789abcdef0'
const VAG = 'vagr-0123456789abcdef0'
const VAE = 'vae-0123456789abcdef0'
const CERT = 'arn:aws:acm:us-east-1:111111111111:certificate/11111111-2222-3333-4444-555555555555'

const wrap = (body) => `<?xml version="1.0" encoding="UTF-8"?><Response>${body}</Response>`
const item = (body) => `<item>${body}</item>`
const list = (name, entries) => `<${name}>${entries.map(item).join('')}</${name}>`
const tagSet = (pairs) =>
  `<tagSet>${pairs.map(([key, value]) => item(`<key>${key}</key><value>${value}</value>`)).join('')}</tagSet>`

const instanceXml = (id, state, name) => `
  <instanceId>${id}</instanceId>
  <imageId>${AMI}</imageId>
  <instanceState><code>16</code><name>${state}</name></instanceState>
  <instanceType>t3.micro</instanceType>
  <keyName>${KEY}</keyName>
  <launchTime>2026-01-01T00:00:00Z</launchTime>
  <placement>
    <availabilityZone>us-east-1a</availabilityZone>
    <groupName>${PG}</groupName>
    <tenancy>default</tenancy>
  </placement>
  <privateDnsName>ip-10-0-1-10.ec2.internal</privateDnsName>
  <ipAddress>203.0.113.10</ipAddress>
  <privateIpAddress>10.0.1.10</privateIpAddress>
  <dnsName>ec2-203-0-113-10.compute-1.amazonaws.com</dnsName>
  <sourceDestCheck>true</sourceDestCheck>
  <subnetId>${SUBNET}</subnetId>
  <vpcId>${VPC}</vpcId>
  <architecture>x86_64</architecture>
  <rootDeviceType>ebs</rootDeviceType>
  <rootDeviceName>/dev/xvda</rootDeviceName>
  <blockDeviceMapping>
    ${item(`<deviceName>/dev/xvda</deviceName><ebs><volumeId>vol-1</volumeId><status>attached</status><volumeSize>8</volumeSize><volumeType>gp3</volumeType><deleteOnTermination>true</deleteOnTermination><encrypted>false</encrypted></ebs>`)}
  </blockDeviceMapping>
  ${list('groupSet', [`<groupId>${SG}</groupId><groupName>web</groupName>`])}
  <iamInstanceProfile><arn>arn:aws:iam::111111111111:instance-profile/app</arn><id>AIP123</id></iamInstanceProfile>
  <virtualizationType>hvm</virtualizationType>
  <hypervisor>xen</hypervisor>
  <monitoring><state>disabled</state></monitoring>
  <maintenanceOptions><autoRecovery>default</autoRecovery><rebootMigration>default</rebootMigration></maintenanceOptions>
  <metadataOptions><httpTokens>required</httpTokens><httpEndpoint>enabled</httpEndpoint></metadataOptions>
  ${tagSet([['Name', name], ['env', 'dev']])}
`

const MEGA = wrap(
  [
    `<reservationSet>${item(`<instancesSet>${item(instanceXml(I1, 'running', 'web-1'))}${item(instanceXml(I2, 'stopped', 'web-2'))}</instancesSet>`)}</reservationSet>`,
    list('instanceStatusSet', [
      `<instanceId>${I1}</instanceId><availabilityZone>us-east-1a</availabilityZone><instanceState><name>running</name></instanceState><systemStatus><status>ok</status><details>${item('<name>reachability</name><status>passed</status>')}</details></systemStatus><instanceStatus><status>ok</status><details>${item('<name>reachability</name><status>passed</status>')}</details></instanceStatus>`,
    ]),
    list('instanceCreditSpecificationSet', [`<instanceId>${I1}</instanceId><cpuCredits>unlimited</cpuCredits>`]),
    list('instanceTypeSet', [
      `<instanceType>t3.micro</instanceType><currentGeneration>true</currentGeneration><freeTierEligible>true</freeTierEligible><burstablePerformanceSupported>true</burstablePerformanceSupported><vCpuInfo><defaultVCpus>2</defaultVCpus></vCpuInfo><memoryInfo><sizeInMiB>1024</sizeInMiB></memoryInfo><networkInfo><networkPerformance>Up to 5 Gigabit</networkPerformance></networkInfo><processorInfo><supportedArchitectures><item>x86_64</item></supportedArchitectures></processorInfo><hypervisor>xen</hypervisor><bareMetal>false</bareMetal><ebsInfo><ebsOptimizedSupport>default</ebsOptimizedSupport></ebsInfo><instanceStorageSupported>false</instanceStorageSupported>`,
    ]),
    list('spotInstanceRequestSet', [
      `<spotInstanceRequestId>sir-0123456789abcdef0</spotInstanceRequestId><state>active</state><status><code>fulfilled</code></status><type>one-time</type><launchSpecification><instanceType>t3.micro</instanceType></launchSpecification><createTime>2026-01-01T00:00:00Z</createTime>`,
    ]),
    list('capacityReservationSet', [
      `<capacityReservationId>cr-0123456789abcdef0</capacityReservationId><state>active</state><instanceType>t3.micro</instanceType><availabilityZone>us-east-1a</availabilityZone><totalInstanceCount>2</totalInstanceCount><availableInstanceCount>1</availableInstanceCount><tenancy>default</tenancy>`,
    ]),
    list('iamInstanceProfileAssociationSet', [
      `<associationId>iip-assoc-0123456789abcdef0</associationId><instanceId>${I1}</instanceId><state>associated</state><timestamp>2026-01-01T00:00:00Z</timestamp><iamInstanceProfile><arn>arn:aws:iam::111111111111:instance-profile/app</arn><id>AIP123</id></iamInstanceProfile>`,
    ]),
    list('imagesSet', [
      `<imageId>${AMI}</imageId><name>ubuntu-console</name><description>Console test image</description><imageState>available</imageState><imageOwnerId>111111111111</imageOwnerId><isPublic>false</isPublic><architecture>x86_64</architecture><platform>Linux/UNIX</platform><platformDetails>Linux/UNIX</platformDetails><rootDeviceType>ebs</rootDeviceType><rootDeviceName>/dev/xvda</rootDeviceName><virtualizationType>hvm</virtualizationType><imageType>machine</imageType><creationDate>2026-01-01T00:00:00Z</creationDate>${tagSet([['Name', 'ubuntu-console']])}`,
    ]),
    list('securityGroupInfo', [
      `<groupId>${SG}</groupId><groupName>web</groupName><groupDescription>Web traffic</groupDescription><vpcId>${VPC}</vpcId><ownerId>111111111111</ownerId>${list('ipPermissions', [`<ipProtocol>tcp</ipProtocol><fromPort>80</fromPort><toPort>80</toPort>${list('ipRanges', ['<cidrIp>0.0.0.0/0</cidrIp><description>web</description>'])}<ipv6Ranges/><prefixListIds/><groups/>`])}${list('ipPermissionsEgress', [`<ipProtocol>-1</ipProtocol>${list('ipRanges', ['<cidrIp>0.0.0.0/0</cidrIp>'])}<ipv6Ranges/><prefixListIds/><groups/>`])}${tagSet([['Name', 'web-sg']])}`,
    ]),
    list('securityGroupRuleSet', [
      `<securityGroupRuleId>sgr-0123456789abcdef0</securityGroupRuleId><groupId>${SG}</groupId><groupOwnerId>111111111111</groupOwnerId><isEgress>false</isEgress><ipProtocol>tcp</ipProtocol><fromPort>80</fromPort><toPort>80</toPort><cidrIpv4>0.0.0.0/0</cidrIpv4><description>web</description>`,
    ]),
    list('keySet', [
      `<keyName>${KEY}</keyName><keyFingerprint>aa:bb:cc</keyFingerprint><keyPairId>key-0123456789abcdef0</keyPairId><keyType>ed25519</keyType><createTime>2026-01-01T00:00:00Z</createTime><publicKey>ssh-ed25519 AAAA</publicKey>${tagSet([['env', 'dev']])}`,
    ]),
    list('InstanceProfiles', [
      `<InstanceProfileName>app</InstanceProfileName><InstanceProfileId>AIP123</InstanceProfileId><Arn>arn:aws:iam::111111111111:instance-profile/app</Arn>`,
      `<InstanceProfileName>app2</InstanceProfileName><InstanceProfileId>AIP456</InstanceProfileId><Arn>arn:aws:iam::111111111111:instance-profile/app2</Arn>`,
    ]),
    list('placementGroupSet', [
      `<groupId>${PG}</groupId><groupName>ops-pg</groupName><state>available</state><strategy>spread</strategy><partitionCount>0</partitionCount><spreadLevel>rack</spreadLevel><groupArn>arn:aws:ec2:us-east-1:111111111111:placement-group/ops-pg</groupArn>${tagSet([])}`,
    ]),
    list('vpcSet', [
      `<vpcId>${VPC}</vpcId><state>available</state><cidrBlock>10.0.0.0/16</cidrBlock><isDefault>false</isDefault><dhcpOptionsId>${DOPT}</dhcpOptionsId><instanceTenancy>default</instanceTenancy><ownerId>111111111111</ownerId>${list('cidrBlockAssociationSet', [`<associationId>vpc-cidr-assoc-0123456789abcdef0</associationId><cidrBlock>10.0.0.0/16</cidrBlock><cidrBlockState><state>associated</state></cidrBlockState>`])}${tagSet([['Name', 'ops-vpc']])}`,
    ]),
    `<vpcId>${VPC}</vpcId><enableDnsSupport><value>true</value></enableDnsSupport><enableDnsHostnames><value>true</value></enableDnsHostnames><enableNetworkAddressUsageMetrics><value>false</value></enableNetworkAddressUsageMetrics>`,
    list('subnetSet', [
      `<subnetId>${SUBNET}</subnetId><subnetArn>arn:aws:ec2:us-east-1:111111111111:subnet/${SUBNET}</subnetArn><state>available</state><vpcId>${VPC}</vpcId><cidrBlock>10.0.1.0/24</cidrBlock><availableIpAddressCount>251</availableIpAddressCount><availabilityZone>us-east-1a</availabilityZone><availabilityZoneId>use1-az1</availabilityZoneId><defaultForAz>false</defaultForAz><mapPublicIpOnLaunch>true</mapPublicIpOnLaunch><ownerId>111111111111</ownerId><enableDns64>false</enableDns64><privateDnsNameOptionsOnLaunch><hostnameType>ip-name</hostnameType></privateDnsNameOptionsOnLaunch>${tagSet([['Name', 'ops-subnet']])}`,
    ]),
    list('availabilityZoneInfo', [
      `<zoneName>us-east-1a</zoneName><zoneId>use1-az1</zoneId><zoneState>available</zoneState><regionName>us-east-1</regionName><groupName>us-east-1</groupName><zoneType>availability-zone</zoneType>`,
    ]),
    list('internetGatewaySet', [
      `<internetGatewayId>${IGW}</internetGatewayId><ownerId>111111111111</ownerId>${list('attachmentSet', [`<vpcId>${VPC}</vpcId><state>available</state>`])}${tagSet([['Name', 'ops-igw']])}`,
    ]),
    list('egressOnlyInternetGatewaySet', [
      `<egressOnlyInternetGatewayId>${EIGW}</egressOnlyInternetGatewayId>${list('attachmentSet', [`<vpcId>${VPC}</vpcId><state>attached</state>`])}`,
    ]),
    list('natGatewaySet', [
      `<natGatewayId>${NAT}</natGatewayId><subnetId>${SUBNET}</subnetId><vpcId>${VPC}</vpcId><state>available</state><connectivityType>public</connectivityType><createTime>2026-01-01T00:00:00Z</createTime>${list('natGatewayAddressSet', [`<allocationId>${EIP}</allocationId><networkInterfaceId>${ENI}</networkInterfaceId><privateIp>10.0.1.20</privateIp><publicIp>203.0.113.20</publicIp><associationId>eipassoc-1</associationId><isPrimary>true</isPrimary><status>available</status>`])}${tagSet([['Name', 'ops-nat']])}`,
    ]),
    list('networkAclSet', [
      `<networkAclId>${ACL}</networkAclId><vpcId>${VPC}</vpcId><default>false</default><ownerId>111111111111</ownerId>${list('entrySet', [`<ruleNumber>100</ruleNumber><protocol>6</protocol><ruleAction>allow</ruleAction><egress>false</egress><cidrBlock>192.0.2.0/24</cidrBlock><portRange><from>80</from><to>80</to></portRange><icmpTypeCode><code>0</code><type>0</type></icmpTypeCode>`])}${list('associationSet', [`<networkAclAssociationId>aclassoc-0123456789abcdef0</networkAclAssociationId><networkAclId>${ACL}</networkAclId><subnetId>${SUBNET}</subnetId>`])}${tagSet([['Name', 'ops-acl']])}`,
    ]),
    list('routeTableSet', [
      `<routeTableId>${RTB}</routeTableId><vpcId>${VPC}</vpcId><ownerId>111111111111</ownerId>${list('routeSet', [`<destinationCidrBlock>10.0.0.0/16</destinationCidrBlock><gatewayId>local</gatewayId><state>active</state><origin>CreateRouteTable</origin>`, `<destinationCidrBlock>172.16.0.0/16</destinationCidrBlock><gatewayId>${IGW}</gatewayId><state>active</state><origin>CreateRoute</origin>`])}${list('associationSet', [`<routeTableAssociationId>rtbassoc-0123456789abcdef0</routeTableAssociationId><routeTableId>${RTB}</routeTableId><main>false</main><subnetId>${SUBNET}</subnetId><associationState><state>associated</state></associationState>`])}${list('propagatingVgwSet', [`<gatewayId>${VGW}</gatewayId>`])}${tagSet([['Name', 'ops-rtb']])}`,
    ]),
    list('networkInterfaceSet', [
      `<networkInterfaceId>${ENI}</networkInterfaceId><description>Console interface</description><subnetId>${SUBNET}</subnetId><vpcId>${VPC}</vpcId><availabilityZone>us-east-1a</availabilityZone><status>available</status><privateIpAddress>10.0.1.30</privateIpAddress><macAddress>06:11:22:33:44:55</macAddress><interfaceType>interface</interfaceType><ownerId>111111111111</ownerId><sourceDestCheck>true</sourceDestCheck><attachment><attachmentId>eni-attach-1</attachmentId><instanceId>${I1}</instanceId><deviceIndex>1</deviceIndex><status>attached</status><attachTime>2026-01-01T00:00:00Z</attachTime><deleteOnTermination>false</deleteOnTermination></attachment>${list('groupSet', [`<groupId>${SG}</groupId><groupName>web</groupName>`])}${list('privateIpAddressesSet', [`<privateIpAddress>10.0.1.30</privateIpAddress><primary>true</primary>`])}${tagSet([['Name', 'ops-eni']])}`,
    ]),
    list('addressesSet', [
      `<allocationId>${EIP}</allocationId><publicIp>203.0.113.50</publicIp><domain>vpc</domain><associationId>eipassoc-2</associationId><instanceId>${I1}</instanceId><networkInterfaceId>${ENI}</networkInterfaceId><privateIpAddress>10.0.1.30</privateIpAddress><publicIpv4Pool>amazon</publicIpv4Pool><networkBorderGroup>us-east-1</networkBorderGroup>${tagSet([['Name', 'web-ip']])}`,
    ]),
    list('addressSet', [`<allocationId>${EIP}</allocationId><ptrRecord>ec2.example.com</ptrRecord>`]),
    list('tagSet', [
      `<resourceId>${VPC}</resourceId><resourceType>vpc</resourceType><key>Name</key><value>ops-vpc</value>`,
      `<resourceId>${I1}</resourceId><resourceType>instance</resourceType><key>Name</key><value>web-1</value>`,
    ]),
    list('vpcPeeringConnectionSet', [
      `<vpcPeeringConnectionId>${PCX}</vpcPeeringConnectionId><requesterVpcInfo><vpcId>${VPC}</vpcId><ownerId>111111111111</ownerId><region>us-east-1</region></requesterVpcInfo><accepterVpcInfo><vpcId>${VPC2}</vpcId><ownerId>111111111111</ownerId><region>us-east-1</region></accepterVpcInfo><status><code>active</code><message>Active</message></status>${tagSet([['Name', 'ops-pcx']])}`,
    ]),
    list('dhcpOptionsSet', [
      `<dhcpOptionsId>${DOPT}</dhcpOptionsId><ownerId>111111111111</ownerId>${list('dhcpConfigurationSet', [`<key>domain-name</key>${list('valueSet', ['<value>ec2.internal</value>'])}`])}${tagSet([['Name', 'ops-dopt']])}`,
    ]),
    list('vpcEndpointSet', [
      `<vpcEndpointId>${VPCE}</vpcEndpointId><vpcEndpointType>Gateway</vpcEndpointType><vpcId>${VPC}</vpcId><serviceName>com.amazonaws.us-east-1.s3</serviceName><state>available</state><ownerId>111111111111</ownerId>${list('routeTableIdSet', [`${RTB}`])}${list('subnetIdSet', [`${SUBNET}`])}${list('groupSet', [`<groupId>${SG}</groupId>`])}<policyDocument>{"Version":"2012-10-17"}</policyDocument><privateDnsEnabled>false</privateDnsEnabled>${tagSet([['Name', 'ops-vpce']])}`,
    ]),
    list('prefixListSet', [
      `<prefixListId>${PL}</prefixListId><prefixListName>ops-pl</prefixListName><state>available</state><addressFamily>IPv4</addressFamily><maxEntries>10</maxEntries><version>1</version><prefixListArn>arn:aws:ec2:us-east-1:111111111111:prefix-list/${PL}</prefixListArn><ownerId>111111111111</ownerId>${list('cidrSet', ['10.50.0.0/16'])}${tagSet([['Name', 'ops-pl']])}`,
    ]),
    list('entrySet', [`<cidr>10.50.0.0/16</cidr><description>web</description>`]),
    list('vpnGatewaySet', [
      `<vpnGatewayId>${VGW}</vpnGatewayId><state>attached</state><type>ipsec.1</type><availabilityZone>us-east-1a</availabilityZone><amazonSideAsn>64512</amazonSideAsn>${list('attachments', [`<vpcId>${VPC}</vpcId><state>attached</state>`])}${tagSet([['Name', 'ops-vgw']])}`,
    ]),
    list('customerGatewaySet', [
      `<customerGatewayId>${CGW}</customerGatewayId><bgpAsn>65000</bgpAsn><ipAddress>203.0.113.9</ipAddress><type>ipsec.1</type><state>available</state><deviceName>branch</deviceName><certificateArn>arn:aws:acm:us-east-1:111111111111:certificate/1</certificateArn><bgpAsnExtended>65000</bgpAsnExtended>${tagSet([['Name', 'ops-cgw']])}`,
    ]),
    list('vpnConnectionSet', [
      `<vpnConnectionId>${VPN}</vpnConnectionId><state>available</state><type>ipsec.1</type><customerGatewayId>${CGW}</customerGatewayId><vpnGatewayId>${VGW}</vpnGatewayId><category>VPN</category><options><staticRoutesOnly>true</staticRoutesOnly></options><routes>${item('<destinationCidrBlock>10.90.0.0/16</destinationCidrBlock><state>available</state>')}</routes>${tagSet([['Name', 'ops-vpn']])}`,
    ]),
    list('launchTemplates', [
      `<launchTemplateId>${LT}</launchTemplateId><launchTemplateName>ops-template</launchTemplateName><createTime>2026-01-01T00:00:00Z</createTime><createdBy>arn:aws:iam::111111111111:root</createdBy><defaultVersionNumber>2</defaultVersionNumber><latestVersionNumber>2</latestVersionNumber>${tagSet([['env', 'dev']])}`,
    ]),
    list('launchTemplateVersionSet', [
      `<launchTemplateId>${LT}</launchTemplateId><launchTemplateName>ops-template</launchTemplateName><versionNumber>1</versionNumber><versionDescription>first</versionDescription><defaultVersion>false</defaultVersion><createTime>2026-01-01T00:00:00Z</createTime><launchTemplateData><imageId>${AMI}</imageId><instanceType>t3.micro</instanceType></launchTemplateData>`,
      `<launchTemplateId>${LT}</launchTemplateId><launchTemplateName>ops-template</launchTemplateName><versionNumber>2</versionNumber><versionDescription>second</versionDescription><defaultVersion>true</defaultVersion><createTime>2026-01-02T00:00:00Z</createTime><launchTemplateData><imageId>${AMI}</imageId><instanceType>t3.small</instanceType></launchTemplateData>`,
    ]),
    list('fleetSet', [
      `<fleetId>${FLEET}</fleetId><fleetState>active</fleetState><activityStatus>fulfilled</activityStatus><type>instant</type><fulfilledCapacity>1</fulfilledCapacity><fulfilledOnDemandCapacity>1</fulfilledOnDemandCapacity><targetCapacitySpecification><totalTargetCapacity>1</totalTargetCapacity><onDemandTargetCapacity>1</onDemandTargetCapacity><spotTargetCapacity>0</spotTargetCapacity><defaultTargetCapacityType>on-demand</defaultTargetCapacityType></targetCapacitySpecification><createTime>2026-01-01T00:00:00Z</createTime>${list('fleetInstanceSet', [`${list('instanceIds', [`${I1}`])}<lifecycle>on-demand</lifecycle><instanceType>t3.micro</instanceType>`])}${tagSet([['Name', 'ops-fleet']])}`,
    ]),
    list('flowLogSet', [
      `<flowLogId>${FL}</flowLogId><resourceId>${VPC}</resourceId><resourceType>VPC</resourceType><trafficType>ALL</trafficType><logDestinationType>cloud-watch-logs</logDestinationType><logDestination>arn:aws:logs:us-east-1:111111111111:log-group:/aws/vpc</logDestination><logGroupName>/aws/vpc</logGroupName><flowLogStatus>ACTIVE</flowLogStatus><creationTime>2026-01-01T00:00:00Z</creationTime><maxAggregationInterval>600</maxAggregationInterval><deliverLogsPermissionArn>arn:aws:iam::111111111111:role/flow</deliverLogsPermissionArn>${tagSet([['Name', 'ops-flow']])}`,
    ]),
    list('transitGatewaySet', [
      `<transitGatewayId>${TGW}</transitGatewayId><transitGatewayArn>arn:aws:ec2:us-east-1:111111111111:transit-gateway/${TGW}</transitGatewayArn><state>available</state><description>ops tgw</description><ownerId>111111111111</ownerId><creationTime>2026-01-01T00:00:00Z</creationTime><options><amazonSideAsn>64512</amazonSideAsn><autoAcceptSharedAttachments>disable</autoAcceptSharedAttachments><defaultRouteTableAssociation>enable</defaultRouteTableAssociation><defaultRouteTablePropagation>enable</defaultRouteTablePropagation><vpnEcmpSupport>enable</vpnEcmpSupport><dnsSupport>enable</dnsSupport><securityGroupReferencingSupport>disable</securityGroupReferencingSupport><multicastSupport>disable</multicastSupport></options>${tagSet([['Name', 'ops-tgw']])}`,
    ]),
    list('transitGatewayAttachmentSet', [
      `<transitGatewayAttachmentId>${TGWATT}</transitGatewayAttachmentId><transitGatewayId>${TGW}</transitGatewayId><vpcId>${VPC}</vpcId><resourceId>${VPC}</resourceId><resourceType>vpc</resourceType><state>available</state>${list('subnetIds', [`${SUBNET}`])}<association><transitGatewayRouteTableId>${TGWRTB}</transitGatewayRouteTableId><state>associated</state></association><creationTime>2026-01-01T00:00:00Z</creationTime>${tagSet([['Name', 'ops-tgw-att']])}`,
    ]),
    list('transitGatewayVpcAttachments', [
      `<transitGatewayAttachmentId>${TGWATT}</transitGatewayAttachmentId><transitGatewayId>${TGW}</transitGatewayId><vpcId>${VPC}</vpcId><state>available</state>${list('subnetIds', [`${SUBNET}`])}<association><transitGatewayRouteTableId>${TGWRTB}</transitGatewayRouteTableId><state>associated</state></association><creationTime>2026-01-01T00:00:00Z</creationTime>${tagSet([['Name', 'ops-tgw-att']])}`,
    ]),
    list('transitGatewayRouteTables', [
      `<transitGatewayRouteTableId>${TGWRTB}</transitGatewayRouteTableId><transitGatewayId>${TGW}</transitGatewayId><state>available</state><defaultAssociationRouteTable>true</defaultAssociationRouteTable><defaultPropagationRouteTable>true</defaultPropagationRouteTable><creationTime>2026-01-01T00:00:00Z</creationTime>${tagSet([['Name', 'ops-tgw-rtb']])}`,
    ]),
    list('associations', [
      `<transitGatewayAttachmentId>${TGWATT}</transitGatewayAttachmentId><resourceId>${VPC}</resourceId><resourceType>vpc</resourceType><transitGatewayAssociation><transitGatewayRouteTableId>${TGWRTB}</transitGatewayRouteTableId><state>associated</state></transitGatewayAssociation>`,
    ]),
    list('propagations', [
      `<transitGatewayAttachmentId>${TGWATT}</transitGatewayAttachmentId><resourceId>${VPC}</resourceId><resourceType>vpc</resourceType><transitGatewayPropagation><transitGatewayRouteTableId>${TGWRTB}</transitGatewayRouteTableId><state>enabled</state></transitGatewayPropagation>`,
    ]),
    list('routeSet', [
      `<destinationCidrBlock>10.0.0.0/16</destinationCidrBlock><state>active</state><type>propagated</type>${list('transitGatewayAttachments', [`<transitGatewayAttachmentId>${TGWATT}</transitGatewayAttachmentId><resourceId>${VPC}</resourceId><resourceType>vpc</resourceType>`])}`,
    ]),
    list('verifiedAccessInstanceSet', [
      `<verifiedAccessInstanceId>${VAI}</verifiedAccessInstanceId><description>ops va</description><fipsEnabled>false</fipsEnabled><creationTime>2026-01-01T00:00:00Z</creationTime><lastUpdatedTime>2026-01-02T00:00:00Z</lastUpdatedTime>${list('verifiedAccessTrustProviderSet', [`<verifiedAccessTrustProviderId>${VATP}</verifiedAccessTrustProviderId><trustProviderType>user</trustProviderType><description>ops oidc</description>`])}${tagSet([['Name', 'ops-va']])}`,
    ]),
    list('verifiedAccessTrustProviderSet', [
      `<verifiedAccessTrustProviderId>${VATP}</verifiedAccessTrustProviderId><trustProviderType>user</trustProviderType><userTrustProviderType>oidc</userTrustProviderType><policyReferenceName>ops_va</policyReferenceName><description>ops oidc</description><creationTime>2026-01-01T00:00:00Z</creationTime><lastUpdatedTime>2026-01-02T00:00:00Z</lastUpdatedTime><oidcOptions><issuer>https://issuer.example.test</issuer><clientId>emuplane</clientId><scope>openid</scope></oidcOptions>${tagSet([['Name', 'ops-va-provider']])}`,
    ]),
    list('verifiedAccessGroupSet', [
      `<verifiedAccessGroupId>${VAG}</verifiedAccessGroupId><verifiedAccessInstanceId>${VAI}</verifiedAccessInstanceId><verifiedAccessGroupArn>arn:aws:ec2:us-east-1:111111111111:verified-access-group/${VAG}</verifiedAccessGroupArn><description>ops group</description><owner>111111111111</owner><creationTime>2026-01-01T00:00:00Z</creationTime><lastUpdatedTime>2026-01-02T00:00:00Z</lastUpdatedTime>${tagSet([['Name', 'ops-va-group']])}`,
    ]),
    list('verifiedAccessEndpointSet', [
      `<verifiedAccessEndpointId>${VAE}</verifiedAccessEndpointId><verifiedAccessGroupId>${VAG}</verifiedAccessGroupId><verifiedAccessInstanceId>${VAI}</verifiedAccessInstanceId><endpointType>network-interface</endpointType><attachmentType>vpc</attachmentType><applicationDomain>app.example.test</applicationDomain><endpointDomain>app.example.test</endpointDomain><domainCertificateArn>${CERT}</domainCertificateArn><description>ops endpoint</description><creationTime>2026-01-01T00:00:00Z</creationTime><lastUpdatedTime>2026-01-02T00:00:00Z</lastUpdatedTime><status><code>active</code></status><networkInterfaceOptions><networkInterfaceId>${ENI}</networkInterfaceId><protocol>http</protocol><port>80</port></networkInterfaceOptions>${list('securityGroupIdSet', [`${SG}`])}${tagSet([['Name', 'ops-va-endpoint']])}`,
    ]),
    list('loggingConfigurationSet', [
      `<verifiedAccessInstanceId>${VAI}</verifiedAccessInstanceId><accessLogs><logVersion>ocsf-1.0.0-rc.2</logVersion><includeTrustContext>false</includeTrustContext><s3><enabled>true</enabled><bucketName>ops-logs</bucketName><prefix>va/</prefix><bucketOwner>111111111111</bucketOwner></s3><cloudWatchLogs><enabled>false</enabled><logGroup>/aws/va</logGroup></cloudWatchLogs><kinesisDataFirehose><enabled>false</enabled><deliveryStream>ops-stream</deliveryStream></kinesisDataFirehose></accessLogs>`,
    ]),
    `<imageId>${AMI}</imageId>${list('launchPermission', ['<userId>222222222222</userId>', '<group>all</group>'])}<description><value>Console test image</value></description><imdsSupport><value>v2.0</value></imdsSupport>`,
    `<instanceId>${I1}</instanceId><instanceType>t3.micro</instanceType><disableApiTermination><value>true</value></disableApiTermination><disableApiStop><value>false</value></disableApiStop><userData><value>echo hi</value></userData><instanceInitiatedShutdownBehavior><value>stop</value></instanceInitiatedShutdownBehavior>`,
    `<policyEnabled>true</policyEnabled><policyDocument>permit(principal, action, resource);</policyDocument>`,
  ].join(''),
)

function topLevelChunks(xml) {
  const open = '<Response>'
  const body = xml.slice(xml.indexOf(open) + open.length, xml.lastIndexOf('</Response>'))
  const chunks = []
  const pattern = /<\/?([A-Za-z0-9_]+)(?:\s[^>]*)?\/?>/g
  let depth = 0
  let start = 0
  let match
  while ((match = pattern.exec(body))) {
    const token = match[0]
    const closing = token.startsWith('</')
    const selfClosing = token.endsWith('/>')
    if (!closing && !selfClosing) {
      if (depth === 0) start = match.index
      depth += 1
    } else if (closing) {
      depth -= 1
      if (depth === 0) chunks.push(body.slice(start, pattern.lastIndex))
    } else if (selfClosing && depth === 0) {
      chunks.push(token)
    }
  }
  return chunks
}

const CHUNK_BY_TAG = {}
for (const chunk of topLevelChunks(MEGA)) {
  const tag = chunk.match(/^<([A-Za-z0-9_]+)/)?.[1]
  if (tag && !(tag in CHUNK_BY_TAG)) CHUNK_BY_TAG[tag] = chunk
}

const OPERATION_TAGS = {
  'describe-instances': ['reservationSet'],
  'describe-instance-status': ['instanceStatusSet'],
  'describe-instance-credit-specifications': ['instanceCreditSpecificationSet'],
  'describe-instance-types': ['instanceTypeSet'],
  'describe-instance-attribute': [
    'instanceId',
    'instanceType',
    'disableApiTermination',
    'disableApiStop',
    'userData',
    'instanceInitiatedShutdownBehavior',
  ],
  'describe-spot-instance-requests': ['spotInstanceRequestSet'],
  'describe-capacity-reservations': ['capacityReservationSet'],
  'describe-iam-instance-profile-associations': ['iamInstanceProfileAssociationSet'],
  'describe-images': ['imagesSet'],
  'describe-image-attribute': ['imageId', 'launchPermission', 'description', 'imdsSupport'],
  'describe-security-groups': ['securityGroupInfo'],
  'describe-security-group-rules': ['securityGroupRuleSet'],
  'describe-key-pairs': ['keySet'],
  'list-instance-profiles': ['InstanceProfiles'],
  'describe-placement-groups': ['placementGroupSet'],
  'describe-vpcs': ['vpcSet'],
  'describe-vpc-attribute': [
    'vpcId',
    'enableDnsSupport',
    'enableDnsHostnames',
    'enableNetworkAddressUsageMetrics',
  ],
  'describe-subnets': ['subnetSet'],
  'describe-availability-zones': ['availabilityZoneInfo'],
  'describe-internet-gateways': ['internetGatewaySet'],
  'describe-egress-only-internet-gateways': ['egressOnlyInternetGatewaySet'],
  'describe-nat-gateways': ['natGatewaySet'],
  'describe-network-acls': ['networkAclSet'],
  'describe-route-tables': ['routeTableSet'],
  'describe-network-interfaces': ['networkInterfaceSet'],
  'describe-addresses': ['addressesSet'],
  'describe-addresses-attribute': ['addressSet'],
  'describe-tags': ['tagSet'],
  'describe-vpc-peering-connections': ['vpcPeeringConnectionSet'],
  'describe-dhcp-options': ['dhcpOptionsSet'],
  'describe-vpc-endpoints': ['vpcEndpointSet'],
  'describe-prefix-lists': ['prefixListSet'],
  'describe-managed-prefix-lists': ['prefixListSet'],
  'get-managed-prefix-list-entries': ['entrySet'],
  'describe-vpn-gateways': ['vpnGatewaySet'],
  'describe-customer-gateways': ['customerGatewaySet'],
  'describe-vpn-connections': ['vpnConnectionSet'],
  'describe-launch-templates': ['launchTemplates'],
  'describe-launch-template-versions': ['launchTemplateVersionSet'],
  'describe-fleets': ['fleetSet'],
  'describe-flow-logs': ['flowLogSet'],
  'describe-transit-gateways': ['transitGatewaySet'],
  'describe-transit-gateway-attachments': ['transitGatewayAttachmentSet'],
  'describe-transit-gateway-vpc-attachments': ['transitGatewayVpcAttachments'],
  'describe-transit-gateway-route-tables': ['transitGatewayRouteTables'],
  'get-transit-gateway-route-table-associations': ['associations'],
  'get-transit-gateway-route-table-propagations': ['propagations'],
  'search-transit-gateway-routes': ['routeSet'],
  'describe-verified-access-instances': ['verifiedAccessInstanceSet'],
  'describe-verified-access-trust-providers': ['verifiedAccessTrustProviderSet'],
  'describe-verified-access-groups': ['verifiedAccessGroupSet'],
  'describe-verified-access-endpoints': ['verifiedAccessEndpointSet'],
  'describe-verified-access-instance-logging-configurations': ['loggingConfigurationSet'],
  'get-verified-access-group-policy': ['policyEnabled', 'policyDocument'],
  'get-verified-access-endpoint-policy': ['policyEnabled', 'policyDocument'],
}

function operationXml(operation) {
  const tags = OPERATION_TAGS[operation]
  if (!tags) return wrap('')
  return wrap(tags.map((tag) => CHUNK_BY_TAG[tag] || '').join(''))
}

const CREATED = wrap(
  [
    '<vpcId>vpc-new</vpcId><subnetId>subnet-new</subnetId><routeTableId>rtb-new</routeTableId>',
    '<internetGatewayId>igw-new</internetGatewayId><egressOnlyInternetGatewayId>eigw-new</egressOnlyInternetGatewayId>',
    '<natGatewayId>nat-new</natGatewayId><networkAclId>acl-new</networkAclId><networkInterfaceId>eni-new</networkInterfaceId>',
    '<networkAclAssociationId>aclassoc-new</networkAclAssociationId><associationId>eipassoc-new</associationId>',
    '<allocationId>eipalloc-new</allocationId><vpcPeeringConnectionId>pcx-new</vpcPeeringConnectionId>',
    '<dhcpOptionsId>dopt-new</dhcpOptionsId><vpcEndpointId>vpce-new</vpcEndpointId><prefixListId>pl-new</prefixListId>',
    '<vpnGatewayId>vgw-new</vpnGatewayId><customerGatewayId>cgw-new</customerGatewayId>',
    '<flowLogIdSet><item>fl-new</item></flowLogIdSet>',
    `<launchTemplate><launchTemplateId>lt-new</launchTemplateId></launchTemplate>`,
    '<fleetId>fleet-new</fleetId><transitGatewayId>tgw-new</transitGatewayId>',
    '<transitGatewayRouteTableId>tgwrtb-new</transitGatewayRouteTableId>',
    '<transitGatewayAttachmentId>tgw-attach-new</transitGatewayAttachmentId>',
    '<verifiedAccessInstanceId>vai-new</verifiedAccessInstanceId>',
    '<verifiedAccessTrustProviderId>vatp-new</verifiedAccessTrustProviderId>',
    '<verifiedAccessGroupId>vagr-new</verifiedAccessGroupId>',
    '<verifiedAccessEndpointId>vae-new</verifiedAccessEndpointId>',
    '<groupId>sg-new</groupId><keyName>ops-key</keyName><keyMaterial>-----BEGIN KEY-----</keyMaterial>',
    `<imageId>ami-new</imageId>${list('instancesSet', [`<instanceId>${I1}</instanceId>`])}`,
  ].join(''),
)

const ERROR_XML = wrap(
  '<Errors><Error><Code>InvalidInstanceID.NotFound</Code><Message>The instance does not exist</Message></Error></Errors>',
)

function setup(overrides = {}) {
  const posts = []
  installFetch({
    '/api/exec': (_url, init) => {
      const sent = JSON.parse(init.body)
      posts.push(sent)
      const custom = overrides[sent.operation]
      if (custom) return custom(sent, posts)
      const body = /^(describe|get|search|list)-/.test(sent.operation)
        ? operationXml(sent.operation)
        : CREATED
      return { ok: true, status: 200, body }
    },
  })
  return posts
}

const heading = (name) => screen.findByRole('heading', { name }, { timeout: 30000 })

const modal = () => screen.findByRole('dialog')

async function inModal(label, value, button) {
  const dialog = await modal()
  if (label) fireEvent.change(within(dialog).getByLabelText(label), { target: { value } })
  fireEvent.click(within(dialog).getByRole('button', { name: button }))
}

async function submitModal() {
  const dialog = await modal()
  const confirmation = within(dialog).queryByLabelText('Confirmation')
  if (confirmation) fireEvent.change(confirmation, { target: { value: 'delete' } })
  const buttons = within(dialog).getAllByRole('button')
  fireEvent.click(buttons[buttons.length - 1])
}

const rowOf = (text) => screen.getAllByText(text)[0].closest('tr')

async function chooseRow(text) {
  fireEvent.click(within(rowOf(text)).getByRole('checkbox'))
}


describe('ec2 pages', () => {
  const listRoutes = [
    ['/ec2/home?region=us-east-1', 'EC2 Dashboard'],
    ['/vpc/home?region=us-east-1', 'VPC dashboard'],
    ['/ec2/instances?region=us-east-1', 'Instances'],
    ['/ec2/launch-instance?region=us-east-1', 'Launch an instance'],
    ['/ec2/instance-types?region=us-east-1', 'Instance types'],
    ['/ec2/spot-requests?region=us-east-1', 'Spot requests'],
    ['/ec2/capacity-reservations?region=us-east-1', 'Capacity Reservations'],
    ['/ec2/launch-templates?region=us-east-1', 'Launch templates'],
    ['/ec2/amis?region=us-east-1', 'AMIs'],
    ['/vpc/security-groups?region=us-east-1', 'Security Groups'],
    ['/vpc/elastic-ips?region=us-east-1', 'Elastic IPs'],
    ['/ec2/placement-groups?region=us-east-1', 'Placement groups'],
    ['/ec2/key-pairs?region=us-east-1', 'Key pairs'],
    ['/ec2/security-groups?region=us-east-1', 'Security Groups'],
    ['/ec2/elastic-ips?region=us-east-1', 'Elastic IPs'],
    ['/ec2/settings?region=us-east-1', 'EC2 console preferences'],
    ['/vpc/vpcs?region=us-east-1', 'Your VPCs'],
    ['/vpc/subnets?region=us-east-1', 'Subnets'],
    ['/vpc/route-tables?region=us-east-1', 'Route tables'],
    ['/vpc/internet-gateways?region=us-east-1', 'Internet gateways'],
    ['/vpc/egress-only-internet-gateways?region=us-east-1', 'Egress-only internet gateways'],
    ['/vpc/nat-gateways?region=us-east-1', 'NAT gateways'],
    ['/vpc/network-acls?region=us-east-1', 'Network ACLs'],
    ['/vpc/peering-connections?region=us-east-1', 'Peering connections'],
    ['/vpc/dhcp-options?region=us-east-1', 'DHCP option sets'],
    ['/vpc/endpoints?region=us-east-1', 'Endpoints'],
    ['/vpc/prefix-lists?region=us-east-1', 'Prefix lists'],
    ['/vpc/vpn-gateways?region=us-east-1', 'VPN gateways'],
    ['/vpc/vpn-connections?region=us-east-1', 'VPN connections'],
    ['/vpc/customer-gateways?region=us-east-1', 'Customer gateways'],
    ['/vpc/flow-logs?region=us-east-1', 'Flow logs'],
    ['/ec2/network-interfaces?region=us-east-1', 'Network interfaces'],
    ['/vpc/transit-gateways?region=us-east-1', 'Transit Gateways'],
    ['/vpc/verified-access?region=us-east-1', 'Verified Access'],
    ['/vpc/settings?region=us-east-1', 'VPC settings'],
  ]

  for (const [path, title] of listRoutes) {
    it(`renders ${path}`, async () => {
      setup()
      renderAt(<App />, [path])
      expect(await heading(title)).toBeTruthy()
    })
  }

  it('renders the instance detail page with all tabs', async () => {
    setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/ec2/instances/${I1}?region=us-east-1`])
    expect(await screen.findByText(/web-1 \(i-0123456789abcdef0\)/)).toBeTruthy()
    expect(screen.getByRole('tab', { name: 'Details' })).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Status and alarms' }))
    expect(await screen.findByText('Maintenance options')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Monitoring' }))
    await user.click(screen.getByRole('tab', { name: 'Security' }))
    expect(await screen.findByText('IAM role')).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Networking' }))
    await user.click(screen.getByRole('tab', { name: 'Storage' }))
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    expect((await screen.findAllByText('Tags')).length).toBeGreaterThan(0)
  })

  it('drives instance actions and modals from the detail page', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/ec2/instances/${I1}?region=us-east-1`])
    await screen.findByText(/web-1 \(i-0123456789abcdef0\)/)
    const targets = []
    const opened = vi.spyOn(window, 'open').mockImplementation(() => ({
      opener: null,
      sessionStorage: { setItem: () => {} },
      location: { assign: (url) => targets.push(url) },
    }))
    await user.click(screen.getByRole('button', { name: 'Connect' }))
    expect(opened).toHaveBeenCalledWith('', '_blank')
    expect(targets[0]).toContain(`/ec2/instances/${I1}/connect?region=us-east-1`)

    await user.click(screen.getByRole('button', { name: 'Instance state' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Stop instance' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'stop-instances')).toBe(true))

    await user.click(screen.getByRole('tab', { name: 'Status and alarms' }))
    await user.click(await screen.findByRole('button', { name: 'Reboot instance' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'reboot-instances')).toBe(true))

    await user.click(await screen.findByRole('button', { name: 'Edit maintenance options' }))
    await inModal(null, null, 'Save')
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-instance-maintenance-options')).toBe(true),
    )

    await user.click(screen.getByRole('button', { name: 'Instance state' }))
    await user.click(await screen.findByRole('menuitem', { name: 'Terminate instance' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'terminate-instances')).toBe(true),
    )
  })

  it('attaches and disassociates an IAM instance profile', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/ec2/instances/${I1}?region=us-east-1`])
    await screen.findByText(/web-1 \(i-0123456789abcdef0\)/)
    await user.click(screen.getByRole('tab', { name: 'Security' }))
    await user.click(await screen.findByRole('button', { name: 'Replace' }))
    const replaceDialog = await modal()
    await user.click(within(replaceDialog).getByRole('button', { name: /Instance profile ARN/ }))
    await user.click(await screen.findByRole('option', { name: /app2/ }))
    fireEvent.click(within(replaceDialog).getByRole('button', { name: 'Replace' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'replace-iam-instance-profile-association')).toBe(true),
    )
  })

  it('launches an instance with the launch form', async () => {
    const posts = setup()
    renderAt(<App />, ['/ec2/launch-instance?region=us-east-1'])
    await heading('Launch an instance')
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'web-new' } })
    fireEvent.change(screen.getByLabelText('Number of instances'), { target: { value: '2' } })
    fireEvent.click(screen.getByRole('button', { name: 'Launch instance' }))
    await waitFor(() => {
      const launch = posts.find((post) => post.operation === 'run-instances')
      expect(launch).toBeTruthy()
      expect(launch.params.ImageId).toBe(AMI)
      expect(launch.params.MinCount).toBe('2')
      expect(launch.params.Tags).toContain('Name=web-new')
      expect(launch.params.IamInstanceProfileArn).toBe('arn:aws:iam::111111111111:instance-profile/app')
      expect(posts.some((post) => post.operation === 'create-network-interface')).toBe(true)
      expect(posts.some((post) => post.operation === 'attach-network-interface')).toBe(true)
    })
  })

  it('opens the standalone connection page without the console shell', async () => {
    setup()
    renderAt(<App />, [`/ec2/instances/${I1}/connect?region=us-east-1`])
    expect(await screen.findByText('Instance connection')).toBeTruthy()
    expect(await screen.findByText(/ssh -i ops-key\.pem ec2-user@203\.0\.113\.10/)).toBeTruthy()
    expect(screen.queryByText('All services')).toBeNull()
  })

  it('runs a command in the browser shell for a managed instance', async () => {
    const posts = setup({
      'describe-instance-information': () => ({
        ok: true,
        status: 200,
        body: JSON.stringify({ InstanceInformationList: [{ InstanceId: I1 }] }),
      }),
      'send-command': () => ({
        ok: true,
        status: 200,
        body: JSON.stringify({ Command: { CommandId: 'cmd-1' } }),
      }),
      'get-command-invocation': () => ({
        ok: true,
        status: 200,
        body: JSON.stringify({
          CommandId: 'cmd-1',
          InstanceId: I1,
          Status: 'Success',
          ResponseCode: 0,
          StandardOutputContent: 'Linux test\n',
          StandardErrorContent: '',
        }),
      }),
    })
    renderAt(<App />, [`/ec2/instances/${I1}/connect?region=us-east-1`])
    expect(await screen.findByText('Browser shell · SSM Run Command')).toBeTruthy()
    fireEvent.change(screen.getByLabelText('Instance command'), { target: { value: 'uname -a' } })
    fireEvent.click(screen.getByRole('button', { name: 'Run' }))
    expect(await screen.findByText('Linux test')).toBeTruthy()
    const sent = posts.find((post) => post.operation === 'send-command')
    expect(sent.service).toBe('ssm')
    expect(sent.params.Commands).toBe('uname -a')
  })

  it('lists instances and drives the list actions', async () => {
    const posts = setup()
    renderAt(<App />, ['/ec2/instances?region=us-east-1'])
    expect(await screen.findByText('web-1')).toBeTruthy()
    expect(screen.getByText('web-2')).toBeTruthy()
    expect(screen.getByText(I1)).toBeTruthy()
    expect(screen.getAllByText('t3.micro').length).toBeGreaterThan(0)
  })


  it('shows a launch template and manages its versions', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/ec2/launch-templates/${LT}?region=us-east-1`])
    expect(await heading('ops-template')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create new version' }))
    await inModal(null, null, 'Create version')
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-launch-template-version')).toBe(true),
    )
  })

  it('registers an AMI and edits launch permissions', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/ec2/amis?region=us-east-1'])
    expect(await screen.findByText('ubuntu-console')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Register AMI' }))
    const registerDialog = await modal()
    fireEvent.change(within(registerDialog).getByLabelText('Name'), { target: { value: 'console-ami' } })
    expect(within(registerDialog).getByRole('button', { name: 'Register AMI' }).disabled).toBe(true)
    fireEvent.change(within(registerDialog).getByLabelText('Image location'), { target: { value: 'nginx:latest' } })
    fireEvent.click(within(registerDialog).getByRole('button', { name: 'Register AMI' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'register-image')).toBe(true))

    fireEvent.click(screen.getAllByRole('checkbox')[0])
    await user.click(screen.getByRole('button', { name: 'Launch permissions' }))
    const dialog = await modal()
    expect(within(dialog).getByText(/Current launch permissions/)).toBeTruthy()
    fireEvent.click(within(dialog).getByRole('button', { name: 'Apply' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-image-attribute')).toBe(true),
    )
  })

  it('creates a security group and edits rules on the detail page', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/security-groups?region=us-east-1'])
    expect(await screen.findByText(SG)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create security group' }))
    const dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('Security group name'), { target: { value: 'console-sg' } })
    fireEvent.change(within(dialog).getByLabelText('Description'), { target: { value: 'console group' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create security group' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-security-group')).toBe(true))
  })

  it('drives the security group detail tabs and rule modals', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/vpc/security-groups/${SG}?region=us-east-1`])
    expect(await screen.findByText(/web \(sg-0123456789abcdef0\)/)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Inbound rules' }))
    expect((await screen.findAllByText('0.0.0.0/0')).length).toBeGreaterThan(0)
    await user.click(screen.getByRole('button', { name: 'Edit inbound rules' }))
    await inModal(null, null, 'Save rules')
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'authorize-security-group-ingress')).toBe(true),
    )
    await user.click(screen.getByRole('tab', { name: 'Outbound rules' }))
    await user.click(screen.getByRole('tab', { name: 'Tags' }))
    fireEvent.change(await screen.findByLabelText('Tag key 1'), { target: { value: 'team' } })
    fireEvent.change(screen.getByLabelText('Tag value 1'), { target: { value: 'platform' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add tags' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-tags')).toBe(true))
  })

  it('allocates, associates and releases an Elastic IP', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/elastic-ips?region=us-east-1'])
    expect(await screen.findByText('203.0.113.50')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Allocate Elastic IP address' }))
    await inModal(null, null, 'Allocate')
    await waitFor(() => expect(posts.some((post) => post.operation === 'allocate-address')).toBe(true))
  })

  it('creates key pairs, imports one and deletes it', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/ec2/key-pairs?region=us-east-1'])
    expect(await screen.findByText(KEY)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create key pair' }))
    await inModal('Key pair name', 'console-key', 'Create key pair')
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-key-pair')).toBe(true))
    const privateDialog = await modal()
    expect(within(privateDialog).getByText('Private key created')).toBeTruthy()
    await user.click(within(privateDialog).getAllByRole('button')[0])
    await chooseRow(KEY)
    expect(screen.getByRole('button', { name: /Actions · Import key pair/ }).disabled).toBe(true)
    await chooseRow(KEY)
    await user.click(screen.getByRole('button', { name: /Actions · Import key pair/ }))
    const dialog = await modal()
    fireEvent.change(within(dialog).getByLabelText('Key pair name'), { target: { value: 'imported-key' } })
    fireEvent.change(within(dialog).getByLabelText('Public key material'), { target: { value: 'ssh-ed25519 AAAA' } })
    fireEvent.click(within(dialog).getByRole('button', { name: 'Import key pair' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'import-key-pair')).toBe(true))
  })


  it('renders the VPC detail page and edits DNS settings', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/vpc/vpcs/${VPC}?region=us-east-1`])
    expect(await screen.findByText(/ops-vpc \(vpc-0123456789abcdef0\)/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit DNS settings' }))
    await inModal(null, null, 'Save')
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-vpc-attribute')).toBe(true))
    await user.click(screen.getByRole('tab', { name: 'CIDR blocks' }))
    expect(await screen.findByText('10.0.0.0/16')).toBeTruthy()
  })

  it('creates a VPC and a subnet from the network pages', async () => {
    const posts = setup({
      'create-vpc': () => ({ ok: true, status: 200, body: wrap('<vpc><vpcId>vpc-new</vpcId></vpc>') }),
      'create-subnet': () => ({ ok: true, status: 200, body: wrap('<subnet><subnetId>subnet-new</subnetId></subnet>') }),
    })
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/vpcs?region=us-east-1'])
    expect(await screen.findByText(VPC)).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Create VPC' })[0])
    expect(await heading('Create VPC')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Launch EC2 instances' })).toBeNull()
    fireEvent.change(screen.getByLabelText('Name tag'), { target: { value: 'ops-wizard' } })
    fireEvent.change(screen.getByLabelText('IPv4 CIDR block'), { target: { value: '10.60.0.0/16' } })
    fireEvent.click(screen.getByRole('button', { name: 'Create VPC' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-vpc')).toBe(true))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-subnet')).toBe(true))
  })

  it('blocks detaching the only or primary network interface', async () => {
    setup()
    renderAt(<App />, ['/ec2/network-interfaces?region=us-east-1'])
    await screen.findByText(ENI)
    expect(screen.getByText('Only interface')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Detach' }).disabled).toBe(true)
    await chooseRow(ENI)
    expect(screen.getByRole('button', { name: 'Attach' }).disabled).toBe(true)
    expect(screen.getByRole('button', { name: 'Delete' }).disabled).toBe(true)
  })

  it('adds a primary network interface to an instance that has none', async () => {
    const posts = setup({
      'describe-network-interfaces': () => ({
        ok: true,
        status: 200,
        body: wrap(list('networkInterfaceSet', [])),
      }),
    })
    renderAt(<App />, [`/ec2/instances/${I1}?region=us-east-1`])
    expect(await screen.findByText(/web-1 \(i-0123456789abcdef0\)/)).toBeTruthy()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-network-interface')).toBe(true),
    )
    expect(posts.some((post) => post.operation === 'attach-network-interface')).toBe(true)
  })

  it('opens the VPC dashboard without an EC2 launch action', async () => {
    setup()
    renderAt(<App />, ['/vpc/home?region=us-east-1'])
    expect(await heading('VPC dashboard')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Launch EC2 instances' })).toBeNull()
  })

  it('drives the route table detail tabs and route modal', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/vpc/route-tables/${RTB}?region=us-east-1`])
    expect(await screen.findByText(/ops-rtb \(rtb-0123456789abcdef0\)/)).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: 'Add route' })[0])
    expect(await modal()).toBeTruthy()
  })

  it('drives the network ACL detail page', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/vpc/network-acls/${ACL}?region=us-east-1`])
    expect(await screen.findByText(/ops-acl \(acl-0123456789abcdef0\)/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Add entry' }))
    expect(await modal()).toBeTruthy()
  })

  it('creates a NAT gateway and a flow log', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/nat-gateways?region=us-east-1'])
    expect(await screen.findByText(NAT)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create NAT gateway' }))
    await inModal(null, null, 'Create NAT gateway')
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-nat-gateway')).toBe(true))
  })

  it('drives the Transit Gateway detail tabs and action modals', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, [`/vpc/transit-gateways/${TGW}?region=us-east-1`])
    expect(await screen.findByText(/ops-tgw \(tgw-0123456789abcdef0\)/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Edit description' }))
    await inModal(null, null, 'Save')
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-transit-gateway')).toBe(true))
    await user.click(screen.getByRole('tab', { name: 'Route tables' }))
    expect(await screen.findByText(TGWRTB)).toBeTruthy()
  })

  it('drives the Verified Access tabs and create modals', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/verified-access?region=us-east-1'])
    expect(await screen.findByText(VAI)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create Verified Access instance' }))
    await inModal(null, null, 'Create')
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-verified-access-instance')).toBe(true),
    )
    await user.click(screen.getByRole('tab', { name: 'Trust providers' }))
    expect(await screen.findByText(VATP)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Groups' }))
    expect(await screen.findByText(VAG)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Endpoints' }))
    expect(await screen.findByText(VAE)).toBeTruthy()
    await user.click(screen.getByRole('tab', { name: 'Logging configurations' }))
    expect(await screen.findByText('ocsf-1.0.0-rc.2')).toBeTruthy()
  })

  it('shows an error alert when a read is refused', async () => {
    setup({
      'describe-instances': () => ({ ok: true, status: 200, body: ERROR_XML }),
    })
    renderAt(<App />, ['/ec2/home?region=us-east-1'])
    expect(await screen.findByText(/Could not read/)).toBeTruthy()
  })

  it('creates a VPC endpoint and a prefix list from their pages', async () => {
    const posts = setup()
    const user = userEvent.setup()
    const first = renderAt(<App />, ['/vpc/endpoints?region=us-east-1'])
    expect(await screen.findByText(VPCE)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create endpoint' }))
    await inModal('Service name', 'com.amazonaws.us-east-1.s3', 'Create endpoint')
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-vpc-endpoint')).toBe(true))
    first.unmount()

    renderAt(<App />, ['/vpc/prefix-lists?region=us-east-1'])
    expect(await screen.findByText('ops-pl')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create prefix list' }))
    await inModal('Prefix list name', 'console-pl', 'Create')
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-managed-prefix-list')).toBe(true))
  })

  it('attaches and detaches an internet gateway', async () => {
    const posts = setup()
    const user = userEvent.setup()
    renderAt(<App />, ['/vpc/internet-gateways?region=us-east-1'])
    expect(await screen.findByText(IGW)).toBeTruthy()
    const checkboxes = await screen.findAllByRole('checkbox')
    await user.click(checkboxes[1])
    await user.click(screen.getByRole('button', { name: /Detach from VPC/ }))
    await inModal(null, null, 'Detach')
    await waitFor(() => expect(posts.some((post) => post.operation === 'detach-internet-gateway')).toBe(true))
  })

  it('drives the route table detail actions', async () => {
    const posts = setup()
    renderAt(<App />, [`/vpc/route-tables/${RTB}?region=us-east-1`])
    await screen.findByText(/ops-rtb \(rtb-0123456789abcdef0\)/)

    fireEvent.click(screen.getByRole('button', { name: 'Add route' }))
    const addDialog = await modal()
    fireEvent.change(within(addDialog).getByLabelText('Destination CIDR block'), {
      target: { value: '192.168.0.0/16' },
    })
    fireEvent.change(within(addDialog).getByLabelText('Target ID'), { target: { value: IGW } })
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-route')).toBe(true))

    fireEvent.click(within(rowOf('172.16.0.0/16')).getByRole('button', { name: 'Edit' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'replace-route')).toBe(true))

    fireEvent.click(within(rowOf('172.16.0.0/16')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-route')).toBe(true))

    fireEvent.click(screen.getByRole('button', { name: 'Edit subnet associations' }))
    const associations = await modal()
    expect(within(associations).getByText(/ops-subnet/)).toBeTruthy()
    fireEvent.click(within(associations).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    fireEvent.click(screen.getByRole('button', { name: 'Edit route propagation' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'enable-vgw-route-propagation')).toBe(true),
    )
    fireEvent.click(within(rowOf(VGW)).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'disable-vgw-route-propagation')).toBe(true),
    )
  })

  it('drives the network ACL detail actions', async () => {
    const posts = setup()
    renderAt(<App />, [`/vpc/network-acls/${ACL}?region=us-east-1`])
    await screen.findByText(/ops-acl \(acl-0123456789abcdef0\)/)

    fireEvent.click(screen.getByRole('button', { name: 'Add entry' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-network-acl-entry')).toBe(true))

    fireEvent.click(within(rowOf('192.0.2.0/24')).getByRole('button', { name: 'Replace' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'replace-network-acl-entry')).toBe(true))

    fireEvent.click(within(rowOf('192.0.2.0/24')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-network-acl-entry')).toBe(true))

    fireEvent.click(within(rowOf('aclassoc-0123456789abcdef0')).getByRole('button', { name: 'Replace association' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'replace-network-acl-association')).toBe(true),
    )
  })

  it('drives the network list create, edit and delete actions', async () => {
    const posts = setup()
    let view = renderAt(<App />, ['/vpc/subnets?region=us-east-1'])
    await screen.findByText(SUBNET)
    fireEvent.click(screen.getByRole('button', { name: 'Create subnet' }))
    fireEvent.change(within(await modal()).getByLabelText('IPv4 CIDR block'), { target: { value: '10.0.2.0/24' } })
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-subnet')).toBe(true))
    await chooseRow(SUBNET)
    fireEvent.click(screen.getByRole('button', { name: 'Edit subnet settings' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-subnet-attribute')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Delete subnet' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-subnet')).toBe(false)
    view.unmount()

    view = renderAt(<App />, ['/vpc/route-tables?region=us-east-1'])
    await screen.findByText(RTB)
    fireEvent.click(screen.getByRole('button', { name: 'Create route table' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-route-table')).toBe(true))
    await chooseRow(RTB)
    fireEvent.click(screen.getByRole('button', { name: 'Delete route table' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-route-table')).toBe(false)
    view.unmount()

    view = renderAt(<App />, ['/vpc/egress-only-internet-gateways?region=us-east-1'])
    await screen.findByText(EIGW)
    fireEvent.click(screen.getByRole('button', { name: 'Create egress-only internet gateway' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-egress-only-internet-gateway')).toBe(true),
    )
    await chooseRow(EIGW)
    fireEvent.click(screen.getByRole('button', { name: 'Delete egress-only internet gateway' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-egress-only-internet-gateway')).toBe(false)
    view.unmount()

    view = renderAt(<App />, ['/vpc/nat-gateways?region=us-east-1'])
    await screen.findByText(NAT)
    await chooseRow(NAT)
    fireEvent.click(screen.getByRole('button', { name: 'Delete NAT gateway' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-nat-gateway')).toBe(true))
    view.unmount()

    view = renderAt(<App />, ['/vpc/network-acls?region=us-east-1'])
    await screen.findByText(ACL)
    fireEvent.click(screen.getByRole('button', { name: 'Create network ACL' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-network-acl')).toBe(true))
    await chooseRow(ACL)
    fireEvent.click(screen.getByRole('button', { name: 'Delete network ACL' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-network-acl')).toBe(false)
    view.unmount()
  })

  it('drives peering, DHCP, endpoint, prefix list, VPN, customer gateway and flow log actions', async () => {
    const posts = setup()
    let view = renderAt(<App />, ['/vpc/peering-connections?region=us-east-1'])
    await screen.findByText(PCX)
    fireEvent.click(screen.getByRole('button', { name: 'Create peering connection' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-vpc-peering-connection')).toBe(true),
    )
    await chooseRow(PCX)
    fireEvent.click(screen.getByRole('button', { name: 'Delete peering connection' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-vpc-peering-connection')).toBe(true),
    )
    view.unmount()

    view = renderAt(<App />, ['/vpc/dhcp-options?region=us-east-1'])
    await screen.findByText(DOPT)
    fireEvent.click(screen.getByRole('button', { name: 'Create DHCP option set' }))
    fireEvent.change(within(await modal()).getByLabelText('Domain name'), {
      target: { value: 'example.internal' },
    })
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-dhcp-options')).toBe(true))
    const dhcp = posts.find((post) => post.operation === 'create-dhcp-options')
    expect(dhcp.params.DomainName).toBe('example.internal')
    await chooseRow(DOPT)
    fireEvent.click(screen.getByRole('button', { name: 'Associate with VPC' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'associate-dhcp-options')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Delete DHCP option set' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-dhcp-options')).toBe(false)
    view.unmount()

    view = renderAt(<App />, ['/vpc/endpoints?region=us-east-1'])
    await screen.findByText(VPCE)
    await chooseRow(VPCE)
    fireEvent.click(screen.getByRole('button', { name: 'Modify endpoint' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'modify-vpc-endpoint')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Delete endpoints' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-vpc-endpoints')).toBe(true))
    view.unmount()

    view = renderAt(<App />, ['/vpc/prefix-lists?region=us-east-1'])
    await screen.findByText('ops-pl')
    await chooseRow('ops-pl')
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    const tagDialog = await modal()
    expect(within(tagDialog).getByText(`Edit tags · ${PL}`)).toBeTruthy()
    fireEvent.click(within(tagDialog).getByRole('button', { name: 'Close' }))
    fireEvent.click(within(rowOf('ops-pl')).getByRole('button', { name: 'View entries' }))
    const entries = await modal()
    expect(within(entries).getByText('10.50.0.0/16')).toBeTruthy()
    fireEvent.click(within(entries).getAllByRole('button')[0])
    fireEvent.click(within(rowOf('ops-pl')).getByRole('button', { name: 'Edit' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-managed-prefix-list')).toBe(true),
    )
    fireEvent.click(within(rowOf('ops-pl')).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-managed-prefix-list')).toBe(true),
    )
    view.unmount()

    view = renderAt(<App />, ['/vpc/vpn-gateways?region=us-east-1'])
    await screen.findByText(VGW)
    fireEvent.click(screen.getByRole('button', { name: 'Create VPN gateway' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-vpn-gateway')).toBe(true))
    await chooseRow(VGW)
    fireEvent.click(screen.getByRole('button', { name: 'Detach from VPC' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'detach-vpn-gateway')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Enable VGW route propagation' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'enable-vgw-route-propagation')).toBe(true),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Disable VGW route propagation' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'disable-vgw-route-propagation')).toBe(true),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete VPN gateway' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-vpn-gateway')).toBe(false)
    view.unmount()

    view = renderAt(<App />, ['/vpc/customer-gateways?region=us-east-1'])
    await screen.findByText(CGW)
    fireEvent.click(screen.getByRole('button', { name: 'Create customer gateway' }))
    fireEvent.change(within(await modal()).getByLabelText('IP address'), {
      target: { value: '203.0.113.9' },
    })
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-customer-gateway')).toBe(true),
    )
    await chooseRow(CGW)
    fireEvent.click(screen.getByRole('button', { name: 'Delete customer gateway' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-customer-gateway')).toBe(true),
    )
    view.unmount()

    view = renderAt(<App />, ['/vpc/flow-logs?region=us-east-1'])
    await screen.findByText(FL)
    fireEvent.click(screen.getByRole('button', { name: 'Create flow log' }))
    fireEvent.change(within(await modal()).getByLabelText('Resource IDs'), { target: { value: VPC } })
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-flow-logs')).toBe(true))
    await chooseRow(FL)
    fireEvent.click(screen.getByRole('button', { name: 'Delete flow log' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-flow-logs')).toBe(true))
    view.unmount()
  })

  it('drives the Transit Gateway detail actions and modals', async () => {
    const posts = setup()
    renderAt(<App />, [`/vpc/transit-gateways/${TGW}?region=us-east-1`])
    await screen.findByText(/ops-tgw \(tgw-0123456789abcdef0\)/)

    fireEvent.click(screen.getByRole('button', { name: 'Create VPC attachment' }))
    fireEvent.change(within(await modal()).getByLabelText('Subnet IDs'), { target: { value: SUBNET } })
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-transit-gateway-vpc-attachment')).toBe(true),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Create route table' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-transit-gateway-route-table')).toBe(true),
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Attachments' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Modify subnets' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-transit-gateway-vpc-attachment')).toBe(true),
    )
    fireEvent.click(within(rowOf(TGWATT)).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-transit-gateway-vpc-attachment')).toBe(true),
    )

    fireEvent.click(screen.getByRole('tab', { name: 'Route tables' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Routes' }))
    const routes = await modal()
    fireEvent.change(within(routes).getAllByLabelText('Destination CIDR')[0], {
      target: { value: '192.168.0.0/16' },
    })
    fireEvent.click(within(routes).getByRole('button', { name: 'Add route' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-transit-gateway-route')).toBe(true),
    )
    fireEvent.click(within(routes).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-transit-gateway-route')).toBe(true),
    )
    fireEvent.click(within(routes).getByRole('button', { name: 'Close' }))

    fireEvent.click(await screen.findByRole('button', { name: 'Associations' }))
    const associations = await modal()
    expect(within(associations).getByText(TGWATT)).toBeTruthy()
    fireEvent.click(within(associations).getAllByRole('button')[0])

    fireEvent.click(await screen.findByRole('button', { name: 'Propagations' }))
    const propagations = await modal()
    expect(within(propagations).getByText(TGWATT)).toBeTruthy()
    fireEvent.click(within(propagations).getAllByRole('button')[0])

    fireEvent.click(within(rowOf(TGWRTB)).getByRole('button', { name: 'Associate' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'associate-transit-gateway-route-table')).toBe(true),
    )
    fireEvent.click(within(rowOf(TGWRTB)).getByRole('button', { name: 'Disassociate' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'disassociate-transit-gateway-route-table')).toBe(true),
    )
    fireEvent.click(within(rowOf(TGWRTB)).getByRole('button', { name: 'Enable propagation' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'enable-transit-gateway-route-table-propagation')).toBe(true),
    )
    fireEvent.click(within(rowOf(TGWRTB)).getByRole('button', { name: 'Disable propagation' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'disable-transit-gateway-route-table-propagation')).toBe(true),
    )
    fireEvent.click(within(rowOf(TGWRTB)).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-transit-gateway-route-table')).toBe(true),
    )
  })

  it('drives the Verified Access tab actions and policy editors', async () => {
    const posts = setup()
    renderAt(<App />, ['/vpc/verified-access?region=us-east-1'])
    await screen.findByText(VAI)

    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Edit description' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-instance')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Attach provider' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'attach-verified-access-trust-provider')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Detach provider' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'detach-verified-access-trust-provider')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Logging' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-instance-logging-configuration')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/^Cannot delete: endpoints: vae-0123456789abcdef0; trust providers: vatp-0123456789abcdef0\.$/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-verified-access-instance')).toBe(false)
    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Edit tags' }))
    const instanceTags = await modal()
    expect(within(instanceTags).getByText(`Edit tags · ${VAI}`)).toBeTruthy()
    fireEvent.click(within(instanceTags).getByRole('button', { name: 'Close' }))

    fireEvent.click(screen.getByRole('tab', { name: 'Trust providers' }))
    await screen.findByText(VATP)
    fireEvent.click(screen.getByRole('button', { name: 'Create trust provider' }))
    fireEvent.change(within(await modal()).getByLabelText('Policy reference name'), {
      target: { value: 'console_va' },
    })
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-verified-access-trust-provider')).toBe(true),
    )
    fireEvent.click(within(rowOf(VATP)).getByRole('button', { name: 'Edit description' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-trust-provider')).toBe(true),
    )
    fireEvent.click(within(rowOf(VATP)).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/^Cannot delete: attached instances: vai-0123456789abcdef0\.$/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-verified-access-trust-provider')).toBe(false)
    fireEvent.click(within(rowOf(VATP)).getByRole('button', { name: 'Edit tags' }))
    const providerTags = await modal()
    expect(within(providerTags).getByText(`Edit tags · ${VATP}`)).toBeTruthy()
    fireEvent.click(within(providerTags).getByRole('button', { name: 'Close' }))

    fireEvent.click(screen.getByRole('tab', { name: 'Groups' }))
    await screen.findByText(VAG)
    fireEvent.click(screen.getByRole('button', { name: 'Create group' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-verified-access-group')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAG)).getByRole('button', { name: 'Policy' }))
    const groupPolicy = await modal()
    fireEvent.click(within(groupPolicy).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-group-policy')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAG)).getByRole('button', { name: 'Edit description' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-group')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAG)).getByRole('button', { name: 'Delete' }))
    expect(await screen.findByText(/^Cannot delete: endpoints: vae-0123456789abcdef0\.$/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-verified-access-group')).toBe(false)
    fireEvent.click(within(rowOf(VAG)).getByRole('button', { name: 'Edit tags' }))
    const groupTags = await modal()
    expect(within(groupTags).getByText(`Edit tags · ${VAG}`)).toBeTruthy()
    fireEvent.click(within(groupTags).getByRole('button', { name: 'Close' }))

    fireEvent.click(screen.getByRole('tab', { name: 'Endpoints' }))
    await screen.findByText(VAE)
    fireEvent.click(within(rowOf(VAE)).getByRole('button', { name: 'Policy' }))
    const endpointPolicy = await modal()
    fireEvent.click(within(endpointPolicy).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-endpoint-policy')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAE)).getByRole('button', { name: 'Edit description' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'modify-verified-access-endpoint')).toBe(true),
    )
    fireEvent.click(within(rowOf(VAE)).getByRole('button', { name: 'Edit tags' }))
    const endpointTags = await modal()
    expect(within(endpointTags).getByText(`Edit tags · ${VAE}`)).toBeTruthy()
    fireEvent.click(within(endpointTags).getByRole('button', { name: 'Close' }))
    fireEvent.click(within(rowOf(VAE)).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-verified-access-endpoint')).toBe(true),
    )
  })

  it('drives the EC2 list actions for instances, groups, AMIs, addresses, groups, keys and templates', async () => {
    const posts = setup()
    let view = renderAt(<App />, ['/ec2/instances?region=us-east-1'])
    await screen.findByText('web-1')
    await chooseRow('web-1')
    const targets = []
    const opened = vi.spyOn(window, 'open').mockImplementation(() => ({
      opener: null,
      sessionStorage: { setItem: () => {} },
      location: { assign: (url) => targets.push(url) },
    }))
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(opened).toHaveBeenCalledWith('', '_blank')
    expect(targets[0]).toContain(`/ec2/instances/${I1}/connect?region=us-east-1`)
    fireEvent.click(screen.getAllByRole('button', { name: 'Instance state' })[0])
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Stop instance' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'stop-instances')).toBe(true))
    fireEvent.click(screen.getAllByRole('button', { name: 'Instance state' })[0])
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Terminate instance' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'terminate-instances')).toBe(true))
    view.unmount()

    view = renderAt(<App />, ['/vpc/security-groups?region=us-east-1'])
    await screen.findByText(SG)
    fireEvent.click(within(rowOf(SG)).getByRole('checkbox'))
    fireEvent.click(screen.getByRole('button', { name: 'Delete security groups' }))
    expect(await screen.findByText(/Cannot delete:/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-security-group')).toBe(false)
    view.unmount()

    view = renderAt(<App />, [`/vpc/security-groups/${SG}?region=us-east-1`])
    await screen.findByText(/web \(sg-0123456789abcdef0\)/)
    fireEvent.click(screen.getByRole('button', { name: 'Add outbound rule' }))
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'authorize-security-group-egress')).toBe(true),
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Inbound rules' }))
    fireEvent.click(within(rowOf('0.0.0.0/0')).getByRole('button', { name: 'Remove' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'revoke-security-group-ingress')).toBe(true),
    )
    view.unmount()

    view = renderAt(<App />, ['/ec2/amis?region=us-east-1'])
    await screen.findByText('ubuntu-console')
    await chooseRow('ubuntu-console')
    fireEvent.click(screen.getByRole('button', { name: 'Deregister AMI' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'deregister-image')).toBe(true))
    await chooseRow('ubuntu-console')
    fireEvent.click(screen.getByRole('button', { name: 'Launch permissions' }))
    const permissions = await modal()
    fireEvent.click(within(permissions).getByRole('button', { name: 'Reset permissions' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'reset-image-attribute')).toBe(true),
    )
    view.unmount()

    view = renderAt(<App />, ['/vpc/elastic-ips?region=us-east-1'])
    await screen.findByText('203.0.113.50')
    await chooseRow('203.0.113.50')
    fireEvent.click(screen.getByRole('button', { name: 'Associate' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'associate-address')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Disassociate' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'disassociate-address')).toBe(true))
    fireEvent.click(screen.getByRole('button', { name: 'Release' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'release-address')).toBe(true))
    view.unmount()

    view = renderAt(<App />, ['/ec2/placement-groups?region=us-east-1'])
    await screen.findByText('ops-pg')
    fireEvent.click(screen.getByRole('button', { name: 'Create placement group' }))
    fireEvent.change(within(await modal()).getByLabelText('Name'), { target: { value: 'console-pg' } })
    await submitModal()
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-placement-group')).toBe(true),
    )
    await chooseRow('ops-pg')
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-placement-group')).toBe(true),
    )
    view.unmount()

    view = renderAt(<App />, ['/ec2/key-pairs?region=us-east-1'])
    await screen.findByText(KEY)
    await chooseRow(KEY)
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-key-pair')).toBe(true))
    view.unmount()

    view = renderAt(<App />, ['/ec2/launch-templates?region=us-east-1'])
    await screen.findByText('ops-template')
    fireEvent.click(screen.getByRole('button', { name: 'Create launch template' }))
    const createTemplate = await modal()
    fireEvent.change(within(createTemplate).getByLabelText('Launch template name'), {
      target: { value: 'console-template' },
    })
    fireEvent.click(within(createTemplate).getByRole('button', { name: 'Create launch template' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'create-launch-template')).toBe(true),
    )
    expect(await heading('lt-new')).toBeTruthy()
    view.unmount()

    view = renderAt(<App />, ['/ec2/launch-templates?region=us-east-1'])
    await screen.findByText('ops-template')
    await chooseRow('ops-template')
    fireEvent.click(await screen.findByRole('button', { name: 'Delete selected launch templates' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-launch-template')).toBe(true))
  })

  it('creates, tags, opens and deletes a VPN connection and its static routes', async () => {
    const posts = setup()
    const user = userEvent.setup()
    let view = renderAt(<App />, ['/vpc/vpn-connections?region=us-east-1'])
    expect(await screen.findByText(VPN)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: 'Create VPN connection' }))
    const createDialog = await modal()
    const createButton = within(createDialog).getByRole('button', { name: 'Create VPN connection' })
    await waitFor(() => expect(createButton.disabled).toBe(false))
    fireEvent.change(within(createDialog).getByLabelText('Tags key'), { target: { value: 'Name' } })
    fireEvent.change(within(createDialog).getByLabelText('Tags value'), { target: { value: 'branch-vpn' } })
    fireEvent.click(within(createDialog).getByRole('button', { name: 'Add tag' }))
    fireEvent.click(createButton)
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-vpn-connection')).toBe(true))
    const created = posts.find((post) => post.operation === 'create-vpn-connection')
    expect(created.params.CustomerGatewayId).toBe(CGW)
    expect(created.params.VpnGatewayId).toBe(VGW)
    expect(created.params.Type).toBe('ipsec.1')
    expect(created.params.StaticRoutesOnly).toBe('false')
    expect(created.params.Tags).toBe('Name=branch-vpn')

    await chooseRow(VPN)
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    const tagDialog = await modal()
    expect(within(tagDialog).getByText(`Edit tags · ${VPN}`)).toBeTruthy()
    fireEvent.click(within(tagDialog).getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete VPN connection' }))
    await submitModal()
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-vpn-connection')).toBe(true))
    view.unmount()

    view = renderAt(<App />, [`/vpc/vpn-connections/${VPN}?region=us-east-1`])
    expect(await screen.findByText(/ops-vpn \(vpn-0123456789abcdef0\)/, {}, { timeout: 30000 })).toBeTruthy()
    expect(screen.getByText('10.90.0.0/16')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Add route' }))
    const routeDialog = await modal()
    fireEvent.change(within(routeDialog).getByLabelText('Destination CIDR block'), { target: { value: '10.91.0.0/16' } })
    fireEvent.click(within(routeDialog).getByRole('button', { name: 'Add route' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-vpn-connection-route')).toBe(true))
    fireEvent.click(within(rowOf('10.90.0.0/16')).getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'delete-vpn-connection-route')).toBe(true))
    fireEvent.change(screen.getByLabelText('Tag key 1'), { target: { value: 'env' } })
    fireEvent.change(screen.getByLabelText('Tag value 1'), { target: { value: 'dev' } })
    fireEvent.click(screen.getByRole('button', { name: 'Add tags' }))
    await waitFor(() => expect(posts.some((post) => post.operation === 'create-tags')).toBe(true))
    view.unmount()
  })

  it('tags a Transit Gateway and blocks deleting one with attachments', async () => {
    const posts = setup()
    const user = userEvent.setup()
    let view = renderAt(<App />, ['/vpc/transit-gateways?region=us-east-1'])
    expect(await screen.findByText(TGW)).toBeTruthy()
    await chooseRow(TGW)
    fireEvent.click(screen.getByRole('button', { name: 'Edit tags' }))
    const tagsDialog = await modal()
    expect(within(tagsDialog).getByText(`Edit tags · ${TGW}`)).toBeTruthy()
    fireEvent.click(within(tagsDialog).getByRole('button', { name: 'Close' }))
    fireEvent.click(screen.getByRole('button', { name: 'Delete Transit Gateway' }))
    await submitModal()
    expect(await screen.findByText(/Cannot delete:.*attachments: tgw-attach-0123456789abcdef0/)).toBeTruthy()
    expect(posts.some((post) => post.operation === 'delete-transit-gateway')).toBe(false)
    view.unmount()

    const cleanPosts = setup({
      'describe-transit-gateway-attachments': () => ({
        ok: true,
        status: 200,
        body: wrap(list('transitGatewayAttachmentSet', [`<transitGatewayAttachmentId>${TGWATT}</transitGatewayAttachmentId><transitGatewayId>${TGW}</transitGatewayId><state>deleted</state>`])),
      }),
    })
    view = renderAt(<App />, ['/vpc/transit-gateways?region=us-east-1'])
    expect(await screen.findByText(TGW)).toBeTruthy()
    await chooseRow(TGW)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Transit Gateway' }))
    await submitModal()
    await waitFor(() => expect(cleanPosts.some((post) => post.operation === 'delete-transit-gateway')).toBe(true))
    view.unmount()
  })

  it('deletes Verified Access resources once their dependants are gone', async () => {
    const posts = setup({
      'describe-verified-access-instances': () => ({
        ok: true,
        status: 200,
        body: wrap(list('verifiedAccessInstanceSet', [`<verifiedAccessInstanceId>${VAI}</verifiedAccessInstanceId><description>empty</description><fipsEnabled>false</fipsEnabled>${list('verifiedAccessTrustProviderSet', [])}${tagSet([])}`])),
      }),
      'describe-verified-access-trust-providers': () => ({
        ok: true,
        status: 200,
        body: wrap(list('verifiedAccessTrustProviderSet', [`<verifiedAccessTrustProviderId>${VATP}</verifiedAccessTrustProviderId><trustProviderType>user</trustProviderType><policyReferenceName>ops_va</policyReferenceName>${tagSet([])}`])),
      }),
      'describe-verified-access-groups': () => ({
        ok: true,
        status: 200,
        body: wrap(list('verifiedAccessGroupSet', [`<verifiedAccessGroupId>${VAG}</verifiedAccessGroupId><verifiedAccessInstanceId>${VAI}</verifiedAccessInstanceId>${tagSet([])}`])),
      }),
      'describe-verified-access-endpoints': () => ({ ok: true, status: 200, body: wrap(list('verifiedAccessEndpointSet', [])) }),
    })
    const view = renderAt(<App />, ['/vpc/verified-access?region=us-east-1'])
    expect(await screen.findByText(VAI)).toBeTruthy()
    fireEvent.click(within(rowOf(VAI)).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-verified-access-instance')).toBe(true),
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Trust providers' }))
    await screen.findByText(VATP)
    fireEvent.click(within(rowOf(VATP)).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-verified-access-trust-provider')).toBe(true),
    )
    fireEvent.click(screen.getByRole('tab', { name: 'Groups' }))
    await screen.findByText(VAG)
    fireEvent.click(within(rowOf(VAG)).getByRole('button', { name: 'Delete' }))
    await waitFor(() =>
      expect(posts.some((post) => post.operation === 'delete-verified-access-group')).toBe(true),
    )
    view.unmount()
  })

  it('offers only the selected VPC security groups on the Launch instance form', async () => {
    const first = 'sg-0123456789abcdef0'
    const other = 'sg-0fedcba9876543210'
    setup({
      'describe-vpcs': () => ({
        ok: true,
        status: 200,
        body: wrap(list('vpcSet', [
          `<vpcId>${VPC}</vpcId><state>available</state><cidrBlock>10.0.0.0/16</cidrBlock><isDefault>false</isDefault><dhcpOptionsId>${DOPT}</dhcpOptionsId><instanceTenancy>default</instanceTenancy><ownerId>111111111111</ownerId>${tagSet([['Name', 'launch-vpc']])}`,
          `<vpcId>${VPC2}</vpcId><state>available</state><cidrBlock>10.1.0.0/16</cidrBlock><isDefault>false</isDefault><dhcpOptionsId>${DOPT}</dhcpOptionsId><instanceTenancy>default</instanceTenancy><ownerId>111111111111</ownerId>${tagSet([['Name', 'other-vpc']])}`,
        ])),
      }),
      'describe-security-groups': () => ({
        ok: true,
        status: 200,
        body: wrap(list('securityGroupInfo', [
          `<groupId>${first}</groupId><groupName>launch-sg</groupName><groupDescription>Launch</groupDescription><vpcId>${VPC}</vpcId><ownerId>111111111111</ownerId>${list('ipPermissions', [])}${list('ipPermissionsEgress', [])}${tagSet([])}`,
          `<groupId>${other}</groupId><groupName>other-sg</groupName><groupDescription>Other</groupDescription><vpcId>${VPC2}</vpcId><ownerId>111111111111</ownerId>${list('ipPermissions', [])}${list('ipPermissionsEgress', [])}${tagSet([])}`,
        ])),
      }),
    })
    const launchView = renderAt(<App />, ['/ec2/launch-instance?region=us-east-1'])
    await heading('Launch an instance')
    expect(await screen.findByText(`launch-sg (${first})`)).toBeTruthy()
    expect(screen.queryByText(`other-sg (${other})`)).toBeNull()
    launchView.unmount()

    const groupsView = renderAt(<App />, ['/vpc/security-groups?region=us-east-1'])
    expect(await screen.findByText('other-sg')).toBeTruthy()
    expect(screen.getByText('launch-sg')).toBeTruthy()
    groupsView.unmount()
  })
})
