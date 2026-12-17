---
sidebar_position: 6
title: EC2 coverage
---

Every EC2 operation the emulator advertises, and what Emuplane does with it.
The console page is read-only today; the instance lifecycle actions (describe,
launch, start, stop and terminate) are catalogue entries reachable through
`/api/exec`, while the rest of the surface (VPCs, security groups, key pairs,
addresses, route tables and Verified Access) is reachable over the wire and is
exercised by the API tests.

The table is generated from the emulator's own operation list; the console column
names the page or `/api/exec` action that reaches an operation, and a row under
*Emuplane test* names the test that exercises it. A blocked operation names the
dependant it is waiting on.

```bash
npm run coverage   # regenerates every service's coverage page from coverage/*.json
```

<!-- coverage:begin -->

*Part of the [coverage map](../coverage/index.md).*

- Operations upstream advertises: **180**
- Console actions (`/api/exec`, the create page): **5**
- Operations with an emuplane test: **178**
- Operations blocked on a dependant: **2**
- Operations shown in the console: **0**
- Operations that are not console actions: **175**
- GET operations (Get/List/Head/Describe) shown in the console: **0** of **57**
- Operations with no emuplane test: **0**
- **Coverage journey**: GUI 🔴 Not started (0/5) · CLI 🟢 Complete (180/180)

- Group: **Infrastructure** · operations: **180** · Console actions: **5**




## Operations


| Operation | Console action | Shown in the console | Emuplane test |
| --- | --- | --- | --- |
| `RunInstances` | run-instances | not yet | tests/control/test_ec2_operations.py |
| `DescribeInstances` | describe-instances | not yet | tests/control/test_ec2_operations.py |
| `DescribeInstanceAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeInstanceTypes` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `TerminateInstances` | terminate-instances | not yet | tests/control/test_ec2_operations.py |
| `StopInstances` | stop-instances | not yet | tests/control/test_ec2_operations.py |
| `StartInstances` | start-instances | not yet | tests/control/test_ec2_operations.py |
| `RebootInstances` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AssociateIamInstanceProfile` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeIamInstanceProfileAssociations` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisassociateIamInstanceProfile` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ReplaceIamInstanceProfileAssociation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeImages` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `RegisterImage` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeregisterImage` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyImageAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeImageAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ResetImageAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateSecurityGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteSecurityGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeSecurityGroups` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AuthorizeSecurityGroupIngress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `RevokeSecurityGroupIngress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AuthorizeSecurityGroupEgress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `RevokeSecurityGroupEgress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeSecurityGroupRules` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateKeyPair` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteKeyPair` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeKeyPairs` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ImportKeyPair` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreatePlacementGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeletePlacementGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribePlacementGroups` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVpc` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVpc` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcs` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVpcAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AssociateVpcCidrBlock` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisassociateVpcCidrBlock` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateSubnet` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteSubnet` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeSubnets` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifySubnetAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateInternetGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteInternetGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeInternetGateways` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AttachInternetGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DetachInternetGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeRouteTables` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AssociateRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisassociateRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ReplaceRouteTableAssociation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateRoute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ReplaceRoute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteRoute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateNetworkInterface` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteNetworkInterface` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeNetworkInterfaces` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AttachNetworkInterface` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DetachNetworkInterface` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVpcEndpoint` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVpcEndpoints` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcEndpoints` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVpcEndpoint` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribePrefixLists` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeAvailabilityZones` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AllocateAddress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ReleaseAddress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AssociateAddress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisassociateAddress` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeAddresses` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeAddressesAttribute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateTags` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteTags` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeTags` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateNatGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeNatGateways` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteNatGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateNetworkAcl` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeNetworkAcls` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteNetworkAcl` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateNetworkAclEntry` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteNetworkAclEntry` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ReplaceNetworkAclEntry` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ReplaceNetworkAclAssociation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateFlowLogs` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeFlowLogs` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteFlowLogs` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVpcPeeringConnection` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AcceptVpcPeeringConnection` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcPeeringConnections` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVpcPeeringConnection` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateDhcpOptions` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AssociateDhcpOptions` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeDhcpOptions` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteDhcpOptions` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateEgressOnlyInternetGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeEgressOnlyInternetGateways` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteEgressOnlyInternetGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateManagedPrefixList` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeManagedPrefixLists` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `GetManagedPrefixListEntries` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyManagedPrefixList` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteManagedPrefixList` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVpnGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpnGateways` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AttachVpnGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DetachVpnGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVpnGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `EnableVgwRoutePropagation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisableVgwRoutePropagation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateCustomerGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeCustomerGateways` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteCustomerGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeInstanceCreditSpecifications` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeInstanceMaintenanceOptions` | N/A | not a console action | blocked — advertised by v1.5.40, absent from its dispatcher (400 InvalidAction) |
| `DescribeInstanceAutoRecoveryAttribute` | N/A | not a console action | blocked — advertised by v1.5.40, absent from its dispatcher (400 InvalidAction) |
| `ModifyInstanceMaintenanceOptions` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeInstanceTopology` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeSpotInstanceRequests` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeCapacityReservations` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeInstanceStatus` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcClassicLink` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVpcClassicLinkDnsSupport` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateLaunchTemplate` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateLaunchTemplateVersion` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeLaunchTemplates` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeLaunchTemplateVersions` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyLaunchTemplate` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteLaunchTemplate` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateFleet` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeFleets` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessInstance` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessInstances` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessInstance` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessInstance` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessTrustProvider` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessTrustProviders` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessTrustProvider` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessTrustProvider` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AttachVerifiedAccessTrustProvider` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DetachVerifiedAccessTrustProvider` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessInstanceLoggingConfiguration` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessInstanceLoggingConfigurations` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessGroups` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessGroup` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `GetVerifiedAccessGroupPolicy` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessGroupPolicy` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateVerifiedAccessEndpoint` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeVerifiedAccessEndpoints` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessEndpoint` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteVerifiedAccessEndpoint` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `GetVerifiedAccessEndpointPolicy` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyVerifiedAccessEndpointPolicy` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateTransitGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeTransitGateways` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyTransitGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteTransitGateway` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateTransitGatewayRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeTransitGatewayRouteTables` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteTransitGatewayRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateTransitGatewayVpcAttachment` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeTransitGatewayVpcAttachments` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `ModifyTransitGatewayVpcAttachment` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteTransitGatewayVpcAttachment` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DescribeTransitGatewayAttachments` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `AssociateTransitGatewayRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisassociateTransitGatewayRouteTable` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `EnableTransitGatewayRouteTablePropagation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DisableTransitGatewayRouteTablePropagation` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `GetTransitGatewayRouteTableAssociations` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `GetTransitGatewayRouteTablePropagations` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `CreateTransitGatewayRoute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `DeleteTransitGatewayRoute` | N/A | not a console action | tests/control/test_ec2_operations.py |
| `SearchTransitGatewayRoutes` | N/A | not a console action | tests/control/test_ec2_operations.py |

<!-- coverage:end -->
