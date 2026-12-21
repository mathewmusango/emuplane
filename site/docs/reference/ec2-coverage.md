---
sidebar_position: 6
title: EC2 coverage
---

Every EC2 operation the emulator advertises, and what Emuplane does with it. The
service speaks the Query protocol and returns XML, is signed with the `ec2`
credential scope, and the console has its own EC2 pages: the dashboard,
instances, one instance's details, status and alarms, monitoring, security,
networking, storage and tags, the Launch instance form, instance types, launch
templates, spot requests, capacity reservations and fleets, AMIs with launch
permissions, security groups and their rules, key pairs, placement groups,
Elastic IPs, the tag editor and settings, and the network pages (VPCs, subnets,
route tables, internet and egress-only internet gateways, NAT gateways, network
ACLs, network interfaces, peering connections, DHCP option sets, endpoints,
prefix lists, VPN and customer gateways, flow logs, Transit Gateways and Verified
Access). Every GUI-capable operation is a console action and is exercised from the
console path and over the signed wire.

Instances are metadata-only by default: a launch records the instance, and only
RegisterImage with a container image location starts a real container. VPC
creation provisions the default route table, network ACL and security group;
Verified Access and Transit Gateways are control plane only, with no access
evaluation or data plane. DescribeInstanceMaintenanceOptions and
DescribeInstanceAutoRecoveryAttribute are advertised by the emulator but absent
from its dispatcher, so they are blocked.

The table is generated from the emulator's own operation list; every row names
the test that exercises it.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **180**
- Console actions (`/api/exec`, the create page): **180**
- Operations with an emuplane test: **178**
- Operations blocked on a dependant: **2**
- Operations shown in the console: **175**
- Operations that are not console actions: **5**
- GET operations (Get/List/Head/Describe) shown in the console: **52** of **57**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🟢 Complete (175/175) · CLI 🟢 Complete (180/180)

- Group: **Infrastructure** · operations: **180** · Console actions: **180**





## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `RunInstances` | run-instances | EC2 page › Launch instance › Launch instance | tests/control/test_ec2_operations.py |
| `DescribeInstances` | describe-instances | EC2 page › Instances | tests/control/test_ec2_operations.py |
| `DescribeInstanceAttribute` | describe-instance-attribute | EC2 page › Instance › Details | tests/control/test_ec2_operations.py |
| `DescribeInstanceTypes` | describe-instance-types | EC2 page › Instance types | tests/control/test_ec2_operations.py |
| `DescribeVpcAttribute` | describe-vpc-attribute | EC2 page › VPC › Details | tests/control/test_ec2_operations.py |
| `TerminateInstances` | terminate-instances | EC2 page › Instances › Instance state › Terminate instance | tests/control/test_ec2_operations.py |
| `StopInstances` | stop-instances | EC2 page › Instances › Instance state › Stop instance | tests/control/test_ec2_operations.py |
| `StartInstances` | start-instances | EC2 page › Instances › Instance state › Start instance | tests/control/test_ec2_operations.py |
| `RebootInstances` | reboot-instances | EC2 page › Instances › Instance state › Reboot instance | tests/control/test_ec2_operations.py |
| `AssociateIamInstanceProfile` | associate-iam-instance-profile | EC2 page › Instance › Security › Associate IAM role | tests/control/test_ec2_operations.py |
| `DescribeIamInstanceProfileAssociations` | describe-iam-instance-profile-associations | EC2 page › Instance › Security › IAM role | tests/control/test_ec2_operations.py |
| `DisassociateIamInstanceProfile` | disassociate-iam-instance-profile | EC2 page › Instance › Security › Disassociate | tests/control/test_ec2_operations.py |
| `ReplaceIamInstanceProfileAssociation` | replace-iam-instance-profile-association | EC2 page › Instance › Security › Replace | tests/control/test_ec2_operations.py |
| `DescribeImages` | describe-images | EC2 page › AMIs | tests/control/test_ec2_operations.py |
| `RegisterImage` | register-image | EC2 page › AMIs › Register AMI | tests/control/test_ec2_operations.py |
| `DeregisterImage` | deregister-image | EC2 page › AMIs › Deregister AMI | tests/control/test_ec2_operations.py |
| `ModifyImageAttribute` | modify-image-attribute | EC2 page › AMIs › Launch permissions | tests/control/test_ec2_operations.py |
| `DescribeImageAttribute` | describe-image-attribute | EC2 page › AMIs › Launch permissions | tests/control/test_ec2_operations.py |
| `ResetImageAttribute` | reset-image-attribute | EC2 page › AMIs › Launch permissions › Reset launch permissions | tests/control/test_ec2_operations.py |
| `CreateSecurityGroup` | create-security-group | EC2 page › Security groups › Create security group | tests/control/test_ec2_operations.py |
| `DeleteSecurityGroup` | delete-security-group | EC2 page › Security groups › Delete security group | tests/control/test_ec2_operations.py |
| `DescribeSecurityGroups` | describe-security-groups | EC2 page › Security groups | tests/control/test_ec2_operations.py |
| `AuthorizeSecurityGroupIngress` | authorize-security-group-ingress | EC2 page › Security group › Inbound rules › Add inbound rule | tests/control/test_ec2_operations.py |
| `RevokeSecurityGroupIngress` | revoke-security-group-ingress | EC2 page › Security group › Inbound rules › Delete rule | tests/control/test_ec2_operations.py |
| `AuthorizeSecurityGroupEgress` | authorize-security-group-egress | EC2 page › Security group › Outbound rules › Add outbound rule | tests/control/test_ec2_operations.py |
| `RevokeSecurityGroupEgress` | revoke-security-group-egress | EC2 page › Security group › Outbound rules › Delete rule | tests/control/test_ec2_operations.py |
| `DescribeSecurityGroupRules` | describe-security-group-rules | EC2 page › Security group › Inbound rules / Outbound rules | tests/control/test_ec2_operations.py |
| `CreateKeyPair` | create-key-pair | EC2 page › Key pairs › Create key pair | tests/control/test_ec2_operations.py |
| `DeleteKeyPair` | delete-key-pair | EC2 page › Key pairs › Delete key pair | tests/control/test_ec2_operations.py |
| `DescribeKeyPairs` | describe-key-pairs | EC2 page › Key pairs | tests/control/test_ec2_operations.py |
| `ImportKeyPair` | import-key-pair | EC2 page › Key pairs › Import key pair | tests/control/test_ec2_operations.py |
| `CreatePlacementGroup` | create-placement-group | EC2 page › Placement groups › Create placement group | tests/control/test_ec2_operations.py |
| `DeletePlacementGroup` | delete-placement-group | EC2 page › Placement groups › Delete placement group | tests/control/test_ec2_operations.py |
| `DescribePlacementGroups` | describe-placement-groups | EC2 page › Placement groups | tests/control/test_ec2_operations.py |
| `CreateVpc` | create-vpc | EC2 page › VPCs › Create VPC | tests/control/test_ec2_operations.py |
| `DeleteVpc` | delete-vpc | EC2 page › VPCs › Delete VPC | tests/control/test_ec2_operations.py |
| `DescribeVpcs` | describe-vpcs | EC2 page › VPCs | tests/control/test_ec2_operations.py |
| `ModifyVpcAttribute` | modify-vpc-attribute | EC2 page › VPC › Details › Edit DNS settings | tests/control/test_ec2_operations.py |
| `AssociateVpcCidrBlock` | associate-vpc-cidr-block | EC2 page › VPC › CIDR blocks › Associate IPv4 CIDR block | tests/control/test_ec2_operations.py |
| `DisassociateVpcCidrBlock` | disassociate-vpc-cidr-block | EC2 page › VPC › CIDR blocks › Disassociate | tests/control/test_ec2_operations.py |
| `CreateSubnet` | create-subnet | EC2 page › Subnets › Create subnet | tests/control/test_ec2_operations.py |
| `DeleteSubnet` | delete-subnet | EC2 page › Subnets › Delete subnet | tests/control/test_ec2_operations.py |
| `DescribeSubnets` | describe-subnets | EC2 page › Subnets | tests/control/test_ec2_operations.py |
| `ModifySubnetAttribute` | modify-subnet-attribute | EC2 page › Subnets › Edit subnet settings | tests/control/test_ec2_operations.py |
| `CreateInternetGateway` | create-internet-gateway | EC2 page › Internet gateways › Create internet gateway | tests/control/test_ec2_operations.py |
| `DeleteInternetGateway` | delete-internet-gateway | EC2 page › Internet gateways › Delete internet gateway | tests/control/test_ec2_operations.py |
| `DescribeInternetGateways` | describe-internet-gateways | EC2 page › Internet gateways | tests/control/test_ec2_operations.py |
| `AttachInternetGateway` | attach-internet-gateway | EC2 page › Internet gateways › Attach to VPC | tests/control/test_ec2_operations.py |
| `DetachInternetGateway` | detach-internet-gateway | EC2 page › Internet gateways › Detach from VPC | tests/control/test_ec2_operations.py |
| `CreateRouteTable` | create-route-table | EC2 page › Route tables › Create route table | tests/control/test_ec2_operations.py |
| `DeleteRouteTable` | delete-route-table | EC2 page › Route tables › Delete route table | tests/control/test_ec2_operations.py |
| `DescribeRouteTables` | describe-route-tables | EC2 page › Route tables | tests/control/test_ec2_operations.py |
| `AssociateRouteTable` | associate-route-table | EC2 page › Route table › Associations › Associate subnet | tests/control/test_ec2_operations.py |
| `DisassociateRouteTable` | disassociate-route-table | EC2 page › Route table › Associations › Disassociate | tests/control/test_ec2_operations.py |
| `ReplaceRouteTableAssociation` | replace-route-table-association | EC2 page › Route table › Associations › Replace association | tests/control/test_ec2_operations.py |
| `CreateRoute` | create-route | EC2 page › Route table › Routes › Add route | tests/control/test_ec2_operations.py |
| `ReplaceRoute` | replace-route | EC2 page › Route table › Routes › Edit route | tests/control/test_ec2_operations.py |
| `DeleteRoute` | delete-route | EC2 page › Route table › Routes › Delete route | tests/control/test_ec2_operations.py |
| `CreateNetworkInterface` | create-network-interface | EC2 page › Network interfaces › Create network interface | tests/control/test_ec2_operations.py |
| `DeleteNetworkInterface` | delete-network-interface | EC2 page › Network interfaces › Delete network interfaces | tests/control/test_ec2_operations.py |
| `DescribeNetworkInterfaces` | describe-network-interfaces | EC2 page › Network interfaces | tests/control/test_ec2_operations.py |
| `AttachNetworkInterface` | attach-network-interface | EC2 page › Network interfaces › Attach | tests/control/test_ec2_operations.py |
| `DetachNetworkInterface` | detach-network-interface | EC2 page › Network interfaces › Detach | tests/control/test_ec2_operations.py |
| `CreateVpcEndpoint` | create-vpc-endpoint | EC2 page › Endpoints › Create VPC endpoint | tests/control/test_ec2_operations.py |
| `DeleteVpcEndpoints` | delete-vpc-endpoints | EC2 page › Endpoints › Delete VPC endpoints | tests/control/test_ec2_operations.py |
| `DescribeVpcEndpoints` | describe-vpc-endpoints | EC2 page › Endpoints | tests/control/test_ec2_operations.py |
| `ModifyVpcEndpoint` | modify-vpc-endpoint | EC2 page › Endpoints › Edit | tests/control/test_ec2_operations.py |
| `DescribePrefixLists` | describe-prefix-lists | EC2 page › Prefix lists | tests/control/test_ec2_operations.py |
| `DescribeAvailabilityZones` | describe-availability-zones | EC2 page › Dashboard and Subnets › Availability Zone | tests/control/test_ec2_operations.py |
| `AllocateAddress` | allocate-address | EC2 page › Elastic IPs › Allocate Elastic IP address | tests/control/test_ec2_operations.py |
| `ReleaseAddress` | release-address | EC2 page › Elastic IPs › Release | tests/control/test_ec2_operations.py |
| `AssociateAddress` | associate-address | EC2 page › Elastic IPs › Associate | tests/control/test_ec2_operations.py |
| `DisassociateAddress` | disassociate-address | EC2 page › Elastic IPs › Disassociate | tests/control/test_ec2_operations.py |
| `DescribeAddresses` | describe-addresses | EC2 page › Elastic IPs | tests/control/test_ec2_operations.py |
| `DescribeAddressesAttribute` | describe-addresses-attribute | EC2 page › Elastic IPs › Reverse DNS | tests/control/test_ec2_operations.py |
| `CreateTags` | create-tags | EC2 page › Tags › Add tags | tests/control/test_ec2_operations.py |
| `DeleteTags` | delete-tags | EC2 page › Tags › Delete tag | tests/control/test_ec2_operations.py |
| `DescribeTags` | describe-tags | EC2 page › Tags | tests/control/test_ec2_operations.py |
| `CreateNatGateway` | create-nat-gateway | EC2 page › NAT gateways › Create NAT gateway | tests/control/test_ec2_operations.py |
| `DescribeNatGateways` | describe-nat-gateways | EC2 page › NAT gateways | tests/control/test_ec2_operations.py |
| `DeleteNatGateway` | delete-nat-gateway | EC2 page › NAT gateways › Delete NAT gateway | tests/control/test_ec2_operations.py |
| `CreateNetworkAcl` | create-network-acl | EC2 page › Network ACLs › Create network ACL | tests/control/test_ec2_operations.py |
| `DescribeNetworkAcls` | describe-network-acls | EC2 page › Network ACLs | tests/control/test_ec2_operations.py |
| `DeleteNetworkAcl` | delete-network-acl | EC2 page › Network ACLs › Delete network ACL | tests/control/test_ec2_operations.py |
| `CreateNetworkAclEntry` | create-network-acl-entry | EC2 page › Network ACL › Entries › Add rule | tests/control/test_ec2_operations.py |
| `DeleteNetworkAclEntry` | delete-network-acl-entry | EC2 page › Network ACL › Entries › Delete rule | tests/control/test_ec2_operations.py |
| `ReplaceNetworkAclEntry` | replace-network-acl-entry | EC2 page › Network ACL › Entries › Edit rule | tests/control/test_ec2_operations.py |
| `ReplaceNetworkAclAssociation` | replace-network-acl-association | EC2 page › Network ACL › Associations › Replace association | tests/control/test_ec2_operations.py |
| `CreateFlowLogs` | create-flow-logs | EC2 page › Flow logs › Create flow log | tests/control/test_ec2_operations.py |
| `DescribeFlowLogs` | describe-flow-logs | EC2 page › Flow logs | tests/control/test_ec2_operations.py |
| `DeleteFlowLogs` | delete-flow-logs | EC2 page › Flow logs › Delete flow log | tests/control/test_ec2_operations.py |
| `CreateVpcPeeringConnection` | create-vpc-peering-connection | EC2 page › Peering connections › Create peering connection | tests/control/test_ec2_operations.py |
| `AcceptVpcPeeringConnection` | accept-vpc-peering-connection | EC2 page › Peering connections › Accept | tests/control/test_ec2_operations.py |
| `DescribeVpcPeeringConnections` | describe-vpc-peering-connections | EC2 page › Peering connections | tests/control/test_ec2_operations.py |
| `DeleteVpcPeeringConnection` | delete-vpc-peering-connection | EC2 page › Peering connections › Delete peering connection | tests/control/test_ec2_operations.py |
| `CreateDhcpOptions` | create-dhcp-options | EC2 page › DHCP option sets › Create DHCP option set | tests/control/test_ec2_operations.py |
| `AssociateDhcpOptions` | associate-dhcp-options | EC2 page › DHCP option sets › Associate | tests/control/test_ec2_operations.py |
| `DescribeDhcpOptions` | describe-dhcp-options | EC2 page › DHCP option sets | tests/control/test_ec2_operations.py |
| `DeleteDhcpOptions` | delete-dhcp-options | EC2 page › DHCP option sets › Delete | tests/control/test_ec2_operations.py |
| `CreateEgressOnlyInternetGateway` | create-egress-only-internet-gateway | EC2 page › Egress-only internet gateways › Create egress-only internet gateway | tests/control/test_ec2_operations.py |
| `DescribeEgressOnlyInternetGateways` | describe-egress-only-internet-gateways | EC2 page › Egress-only internet gateways | tests/control/test_ec2_operations.py |
| `DeleteEgressOnlyInternetGateway` | delete-egress-only-internet-gateway | EC2 page › Egress-only internet gateways › Delete egress-only internet gateway | tests/control/test_ec2_operations.py |
| `CreateManagedPrefixList` | create-managed-prefix-list | EC2 page › Prefix lists › Create prefix list | tests/control/test_ec2_operations.py |
| `DescribeManagedPrefixLists` | describe-managed-prefix-lists | EC2 page › Prefix lists | tests/control/test_ec2_operations.py |
| `GetManagedPrefixListEntries` | get-managed-prefix-list-entries | EC2 page › Prefix lists › View entries | tests/control/test_ec2_operations.py |
| `ModifyManagedPrefixList` | modify-managed-prefix-list | EC2 page › Prefix lists › Edit | tests/control/test_ec2_operations.py |
| `DeleteManagedPrefixList` | delete-managed-prefix-list | EC2 page › Prefix lists › Delete | tests/control/test_ec2_operations.py |
| `CreateVpnGateway` | create-vpn-gateway | EC2 page › VPN gateways › Create VPN gateway | tests/control/test_ec2_operations.py |
| `DescribeVpnGateways` | describe-vpn-gateways | EC2 page › VPN gateways | tests/control/test_ec2_operations.py |
| `AttachVpnGateway` | attach-vpn-gateway | EC2 page › VPN gateways › Attach to VPC | tests/control/test_ec2_operations.py |
| `DetachVpnGateway` | detach-vpn-gateway | EC2 page › VPN gateways › Detach from VPC | tests/control/test_ec2_operations.py |
| `DeleteVpnGateway` | delete-vpn-gateway | EC2 page › VPN gateways › Delete VPN gateway | tests/control/test_ec2_operations.py |
| `EnableVgwRoutePropagation` | enable-vgw-route-propagation | EC2 page › Route table › Route propagation › Enable VPN gateway propagation | tests/control/test_ec2_operations.py |
| `DisableVgwRoutePropagation` | disable-vgw-route-propagation | EC2 page › Route table › Route propagation › Disable VPN gateway propagation | tests/control/test_ec2_operations.py |
| `CreateCustomerGateway` | create-customer-gateway | EC2 page › Customer gateways › Create customer gateway | tests/control/test_ec2_operations.py |
| `DescribeCustomerGateways` | describe-customer-gateways | EC2 page › Customer gateways | tests/control/test_ec2_operations.py |
| `DeleteCustomerGateway` | delete-customer-gateway | EC2 page › Customer gateways › Delete customer gateway | tests/control/test_ec2_operations.py |
| `DescribeInstanceCreditSpecifications` | describe-instance-credit-specifications | EC2 page › Instance › Status and alarms | tests/control/test_ec2_operations.py |
| `DescribeInstanceMaintenanceOptions` | N/A | not a console action (blocked: advertised by v1.6.1, absent from its dispatcher) | blocked — advertised by v1.6.1, absent from its dispatcher (400 InvalidAction) |
| `DescribeInstanceAutoRecoveryAttribute` | N/A | not a console action (blocked: advertised by v1.6.1, absent from its dispatcher) | blocked — advertised by v1.6.1, absent from its dispatcher (400 InvalidAction) |
| `ModifyInstanceMaintenanceOptions` | modify-instance-maintenance-options | EC2 page › Instance › Status and alarms › Edit maintenance options | tests/control/test_ec2_operations.py |
| `DescribeInstanceTopology` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeSpotInstanceRequests` | describe-spot-instance-requests | EC2 page › Spot requests | tests/control/test_ec2_operations.py |
| `DescribeCapacityReservations` | describe-capacity-reservations | EC2 page › Capacity reservations | tests/control/test_ec2_operations.py |
| `DescribeInstanceStatus` | describe-instance-status | EC2 page › Instance › Status and alarms | tests/control/test_ec2_operations.py |
| `DescribeVpcClassicLink` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcClassicLinkDnsSupport` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateLaunchTemplate` | create-launch-template | EC2 page › Launch templates › Create launch template | tests/control/test_ec2_operations.py |
| `CreateLaunchTemplateVersion` | create-launch-template-version | EC2 page › Launch template › Versions › Create version | tests/control/test_ec2_operations.py |
| `DescribeLaunchTemplates` | describe-launch-templates | EC2 page › Launch templates | tests/control/test_ec2_operations.py |
| `DescribeLaunchTemplateVersions` | describe-launch-template-versions | EC2 page › Launch template › Versions | tests/control/test_ec2_operations.py |
| `ModifyLaunchTemplate` | modify-launch-template | EC2 page › Launch template › Versions › Set default version | tests/control/test_ec2_operations.py |
| `DeleteLaunchTemplate` | delete-launch-template | EC2 page › Launch templates › Delete launch template | tests/control/test_ec2_operations.py |
| `CreateFleet` | create-fleet | EC2 page › Fleets › Create fleet | tests/control/test_ec2_operations.py |
| `DescribeFleets` | describe-fleets | EC2 page › Fleets | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessInstance` | create-verified-access-instance | EC2 page › Verified Access › Instances › Create Verified Access instance | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessInstances` | describe-verified-access-instances | EC2 page › Verified Access › Instances | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessInstance` | modify-verified-access-instance | EC2 page › Verified Access › Instances › Edit | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessInstance` | delete-verified-access-instance | EC2 page › Verified Access › Instances › Delete | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessTrustProvider` | create-verified-access-trust-provider | EC2 page › Verified Access › Trust providers › Create Verified Access trust provider | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessTrustProviders` | describe-verified-access-trust-providers | EC2 page › Verified Access › Trust providers | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessTrustProvider` | modify-verified-access-trust-provider | EC2 page › Verified Access › Trust providers › Edit | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessTrustProvider` | delete-verified-access-trust-provider | EC2 page › Verified Access › Trust providers › Delete | tests/control/test_ec2_operations.py |
| `AttachVerifiedAccessTrustProvider` | attach-verified-access-trust-provider | EC2 page › Verified Access › Instances › Attach trust provider | tests/control/test_ec2_operations.py |
| `DetachVerifiedAccessTrustProvider` | detach-verified-access-trust-provider | EC2 page › Verified Access › Instances › Detach trust provider | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessInstanceLoggingConfiguration` | modify-verified-access-instance-logging-configuration | EC2 page › Verified Access › Logging configurations › Edit | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessInstanceLoggingConfigurations` | describe-verified-access-instance-logging-configurations | EC2 page › Verified Access › Logging configurations | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessGroup` | create-verified-access-group | EC2 page › Verified Access › Groups › Create Verified Access group | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessGroups` | describe-verified-access-groups | EC2 page › Verified Access › Groups | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessGroup` | modify-verified-access-group | EC2 page › Verified Access › Groups › Edit | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessGroup` | delete-verified-access-group | EC2 page › Verified Access › Groups › Delete | tests/control/test_ec2_operations.py |
| `GetVerifiedAccessGroupPolicy` | get-verified-access-group-policy | EC2 page › Verified Access › Groups › Policy | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessGroupPolicy` | modify-verified-access-group-policy | EC2 page › Verified Access › Groups › Edit policy | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessEndpoint` | create-verified-access-endpoint | EC2 page › Verified Access › Endpoints › Create Verified Access endpoint | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessEndpoints` | describe-verified-access-endpoints | EC2 page › Verified Access › Endpoints | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessEndpoint` | modify-verified-access-endpoint | EC2 page › Verified Access › Endpoints › Edit | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessEndpoint` | delete-verified-access-endpoint | EC2 page › Verified Access › Endpoints › Delete | tests/control/test_ec2_operations.py |
| `GetVerifiedAccessEndpointPolicy` | get-verified-access-endpoint-policy | EC2 page › Verified Access › Endpoints › Policy | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessEndpointPolicy` | modify-verified-access-endpoint-policy | EC2 page › Verified Access › Endpoints › Edit policy | tests/control/test_ec2_operations.py |
| `CreateTransitGateway` | create-transit-gateway | EC2 page › Transit Gateways › Create Transit Gateway | tests/control/test_ec2_operations.py |
| `DescribeTransitGateways` | describe-transit-gateways | EC2 page › Transit Gateways | tests/control/test_ec2_operations.py |
| `ModifyTransitGateway` | modify-transit-gateway | EC2 page › Transit Gateway › Details › Edit description | tests/control/test_ec2_operations.py |
| `DeleteTransitGateway` | delete-transit-gateway | EC2 page › Transit Gateways › Delete Transit Gateway | tests/control/test_ec2_operations.py |
| `CreateTransitGatewayRouteTable` | create-transit-gateway-route-table | EC2 page › Transit Gateway › Route tables › Create route table | tests/control/test_ec2_operations.py |
| `DescribeTransitGatewayRouteTables` | describe-transit-gateway-route-tables | EC2 page › Transit Gateway › Route tables | tests/control/test_ec2_operations.py |
| `DeleteTransitGatewayRouteTable` | delete-transit-gateway-route-table | EC2 page › Transit Gateway › Route tables › Delete route table | tests/control/test_ec2_operations.py |
| `CreateTransitGatewayVpcAttachment` | create-transit-gateway-vpc-attachment | EC2 page › Transit Gateway › Attachments › Create VPC attachment | tests/control/test_ec2_operations.py |
| `DescribeTransitGatewayVpcAttachments` | describe-transit-gateway-vpc-attachments | EC2 page › Transit Gateway › Attachments | tests/control/test_ec2_operations.py |
| `ModifyTransitGatewayVpcAttachment` | modify-transit-gateway-vpc-attachment | EC2 page › Transit Gateway › Attachments › Edit subnets | tests/control/test_ec2_operations.py |
| `DeleteTransitGatewayVpcAttachment` | delete-transit-gateway-vpc-attachment | EC2 page › Transit Gateway › Attachments › Delete attachment | tests/control/test_ec2_operations.py |
| `DescribeTransitGatewayAttachments` | describe-transit-gateway-attachments | EC2 page › Transit Gateway › Attachments | tests/control/test_ec2_operations.py |
| `AssociateTransitGatewayRouteTable` | associate-transit-gateway-route-table | EC2 page › Transit Gateway › Route tables › Associations › Associate | tests/control/test_ec2_operations.py |
| `DisassociateTransitGatewayRouteTable` | disassociate-transit-gateway-route-table | EC2 page › Transit Gateway › Route tables › Associations › Disassociate | tests/control/test_ec2_operations.py |
| `EnableTransitGatewayRouteTablePropagation` | enable-transit-gateway-route-table-propagation | EC2 page › Transit Gateway › Route tables › Propagations › Enable | tests/control/test_ec2_operations.py |
| `DisableTransitGatewayRouteTablePropagation` | disable-transit-gateway-route-table-propagation | EC2 page › Transit Gateway › Route tables › Propagations › Disable | tests/control/test_ec2_operations.py |
| `GetTransitGatewayRouteTableAssociations` | get-transit-gateway-route-table-associations | EC2 page › Transit Gateway › Route tables › Associations | tests/control/test_ec2_operations.py |
| `GetTransitGatewayRouteTablePropagations` | get-transit-gateway-route-table-propagations | EC2 page › Transit Gateway › Route tables › Propagations | tests/control/test_ec2_operations.py |
| `CreateTransitGatewayRoute` | create-transit-gateway-route | EC2 page › Transit Gateway › Route tables › Routes › Create route | tests/control/test_ec2_operations.py |
| `DeleteTransitGatewayRoute` | delete-transit-gateway-route | EC2 page › Transit Gateway › Route tables › Routes › Delete route | tests/control/test_ec2_operations.py |
| `SearchTransitGatewayRoutes` | search-transit-gateway-routes | EC2 page › Transit Gateway › Route tables › Routes | tests/control/test_ec2_operations.py |


### Implemented beyond the advertised row

| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `CreateVpnConnection` | create-vpn-connection | EC2 page › VPN connections › Create VPN connection | tests/control/test_ec2_console.py |
| `DescribeVpnConnections` | describe-vpn-connections | EC2 page › VPN connections | tests/control/test_ec2_console.py |
| `DeleteVpnConnection` | delete-vpn-connection | EC2 page › VPN connections › Delete VPN connection | tests/control/test_ec2_console.py |
| `CreateVpnConnectionRoute` | create-vpn-connection-route | EC2 page › VPN connection › Static routes › Add route | tests/control/test_ec2_console.py |
| `DeleteVpnConnectionRoute` | delete-vpn-connection-route | EC2 page › VPN connection › Static routes › Delete route | tests/control/test_ec2_console.py |

<!-- coverage:end -->
