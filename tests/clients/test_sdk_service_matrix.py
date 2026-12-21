"""Every advertised service a botocore client can address, called through the SDK.

The wire modules under `tests/control/` drive each service's operations with the
control's own signer. This module is the other half: one real SDK call per service, so
a service that is advertised but has no route, the wrong protocol or the wrong endpoint
rule fails here. It runs in-process, so a service must also be routed by the stand-in in
`tests/conftest.py`; anything the stand-in cannot tell apart (DocumentDB signs as RDS)
is listed in `NOT_ADDRESSABLE` with the reason, and
`test_every_advertised_service_is_accounted_for` keeps that list honest.
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
EMULATOR = Path(os.environ.get("EP_EMULATOR_SRC") or ROOT.parent / "ministack-src")
MANIFEST = json.loads(
    (ROOT / "web" / "src" / "serviceManifest.json").read_text(encoding="utf-8")
)["services"]

# service id -> (operation, parameters): a read that needs no resource.
MATRIX = {
    "account": ("GetAccountInformation", {}),
    "acm": ("ListCertificates", {}),
    "amplifygen3": ("ListApps", {}),
    "application-autoscaling": ("DescribeScalableTargets", {"ServiceNamespace": "ecs"}),
    "apigateway": ("GetRestApis", {}),
    "apigatewayv2": ("GetApis", {}),
    "appconfig": ("ListApplications", {}),
    "appsync": ("ListGraphqlApis", {}),
    "athena": ("ListWorkGroups", {}),
    "autoscaling": ("DescribeAutoScalingGroups", {}),
    "backup": ("ListBackupVaults", {}),
    "batch": ("DescribeComputeEnvironments", {}),
    "bedrock": ("ListFoundationModels", {}),
    "bedrock-agent": ("ListAgents", {}),
    "bedrock-agent-runtime": ("ListSessions", {}),

    "bedrock-runtime": ("ListAsyncInvokes", {}),
    "cloudformation": ("ListStacks", {}),
    "cloudfront": ("ListDistributions", {}),
    "cloudtrail": ("DescribeTrails", {}),
    "cloudwatch": ("ListMetrics", {}),
    "codebuild": ("ListProjects", {}),
    "codedeploy": ("ListDeployments", {}),
    "cognito-idp": ("ListUserPools", {"MaxResults": 10}),
    "config": ("DescribeConfigRules", {}),
    "cur": ("DescribeReportDefinitions", {}),
    "dynamodb": ("ListTables", {}),
    "dynamodbstreams": ("ListStreams", {}),
    "dsql": ("ListClusters", {}),
    "ec2": ("DescribeRegions", {}),
    "ecr": ("DescribeRepositories", {}),
    "ecs": ("ListClusters", {}),
    "efs": ("DescribeFileSystems", {}),
    "eks": ("ListClusters", {}),
    "elasticache": ("DescribeCacheClusters", {}),
    "elbv2": ("DescribeLoadBalancers", {}),
    "emr": ("ListClusters", {}),
    "events": ("ListEventBuses", {}),
    "firehose": ("ListDeliveryStreams", {}),
    "glue": ("GetDatabases", {}),
    "iam": ("ListRoles", {}),
    "inspector2": ("ListFindings", {}),
    "iot": ("ListThings", {}),

    "kafka": ("ListClusters", {}),
    "kinesis": ("ListStreams", {}),

    "kms": ("ListKeys", {}),
    "lambda": ("ListFunctions", {}),
    "lambda-web": ("ListWebFunctions", {}),

    "logs": ("DescribeLogGroups", {}),
    "mq": ("ListBrokers", {}),
    "opensearch": ("ListDomainNames", {}),
    "opensearchserverless": ("ListCollections", {}),
    "organizations": ("DescribeOrganization", {}),
    "rds": ("DescribeDBInstances", {}),
    "resource-groups": ("ListGroups", {}),
    "route53": ("ListHostedZones", {}),
    "s3": ("ListBuckets", {}),
    "s3files": ("ListFileSystems", {}),
    "s3tables": ("ListTableBuckets", {}),
    "sagemaker": ("ListFeatureGroups", {}),
    "schemas": ("ListRegistries", {}),
    "scheduler": ("ListSchedules", {}),
    "secretsmanager": ("ListSecrets", {}),
    "servicediscovery": ("ListNamespaces", {}),
    "ses": ("ListIdentities", {}),
    "sesv2": ("ListEmailIdentities", {}),
    "signer": ("ListSigningJobs", {}),
    "sns": ("ListTopics", {}),
    "sqs": ("ListQueues", {}),
    "ssm": ("DescribeParameters", {}),
    "stepfunctions": ("ListStateMachines", {}),
    "sts": ("GetCallerIdentity", {}),
    "transcribe": ("ListTranscriptionJobs", {}),
    "transfer": ("ListServers", {}),
    "translate": ("ListTextTranslationJobs", {}),
    "waf": ("ListWebACLs", {}),
    "vpc-lattice": ("ListServiceNetworks", {}),
    "wafv2": ("ListWebACLs", {"Scope": "REGIONAL"}),
}

# A service whose first release is newer than the window floor: the compat key and a read.
GATED = {
    "amplifygen3": ("amplifygen3", "ListApps"),
    "codedeploy": ("codedeploy", "ListDeployments"),
    "application-autoscaling": ("application-autoscaling", "DescribeScalableTargets"),
    "lambda-web": ("lambda-web", "ListWebFunctions"),
    "sagemaker": ("sagemaker", "ListFeatureGroups"),
    "schemas": ("schemas", "ListRegistries"),
    "vpc-lattice": ("vpc-lattice", "ListServiceNetworks"),
}

# A manifest entry that is not a service, has no botocore model, or cannot be told
# apart by the in-process stand-in. The reason is what the coverage test prints.
NOT_ADDRESSABLE = {
    "Async Status": "CloudFormation feature, not a service",
    "Bedrock AgentCore": "no parameterless read in the pinned model; its list needs a memory id",
    "AWS Budgets": "DescribeBudgets needs an account id",
    "Change Sets": "CloudFormation feature, not a service",
    "Client Request Tokens": "CloudFormation feature, not a service",
    "Cloud Control API": "ListResources needs a TypeName",
    "Conditions": "CloudFormation feature, not a service",
    "Cost & Usage Reports": "no botocore read without a report name",
    "DocumentDB": "botocore signs as RDS; the in-process stand-in cannot tell them apart",
    "Drift Detection": "CloudFormation feature, not a service",
    "EBS": "no parameterless read",
    "Amazon Location (trackers)": "botocore injects the cp.tracking host prefix, which a single-host endpoint does not serve",
    "IoT Wireless": "the emulator implements position-estimate only",
    "Managed Service for Apache Flink": "no parameterless read; DescribeApplication needs an application name",
    "ELBv2 / ALB": "covered by elbv2 through DescribeLoadBalancers",
    "Exports": "CloudFormation feature, not a service",
    "Intrinsic Functions": "CloudFormation feature, not a service",
    "Parameters": "CloudFormation feature, not a service",
    "Pseudo-Parameters": "CloudFormation feature, not a service",
    "IoT Jobs": "ListJobExecutionsForJob needs a thing and job id",
    "Quotas": "ListServiceQuotas needs a ServiceCode",
    "RDS Data API": "every call needs a resource Arn",
    "Rules": "CloudFormation feature, not a service",
    "Rollback": "CloudFormation feature, not a service",
    "Stack Deletion": "CloudFormation feature, not a service",
    "Stack Operations": "CloudFormation feature, not a service",
    "Stack Tags": "CloudFormation feature, not a service",
    "StackSets": "CloudFormation feature, not a service",
    "Template Formats": "CloudFormation feature, not a service",
    "Templates": "CloudFormation feature, not a service",
    "Transforms": "CloudFormation feature, not a service",
}

# Display names that do not normalise to their botocore service id.
ALIASES = {
    "amazonmq": "mq",
    "amazon-location-trackers": "location",
    "api-gateway-v1": "apigateway",
    "api-gateway-v2": "apigatewayv2",
    "cloud-map": "servicediscovery",
    "cloudwatch-metrics": "cloudwatch",
    "dynamodb-streams": "dynamodbstreams",
    "elbv2-alb": "elbv2",
    "eventbridge": "events",
    "eventbridge-scheduler": "scheduler",
    "managed-service-for-apache-flink": "kinesisanalyticsv2",
    "msk": "kafka",
    "ses-v2": "sesv2",
    "ssm-parameter-store": "ssm",
    "step-functions": "stepfunctions",
    "waf-classic-regional": "waf",
    "waf-v2": "wafv2",
    "cognito": "cognito-idp",
}


def service_id(entry):
    """The matrix key an advertised service name maps to, or None."""
    name = entry["name"].lower()
    key = re.sub(r"[()]", "", name).replace(" ", "-")
    key = re.sub(r"-+", "-", key).strip("-")
    slug = (entry.get("coverage") or "").split("/")[-1].replace("-coverage", "")
    for candidate in (
        ALIASES.get(key),
        slug,
        entry.get("icon"),
        re.sub(r"[^a-z0-9]", "", name),
    ):
        if candidate in MATRIX:
            return candidate
    return None


def _emulator_supports(compat_service: str, operation: str) -> bool:
    project = EMULATOR / "pyproject.toml"
    found = None
    if project.is_file():
        found = re.search(
            r'^version = "([^"]+)"', project.read_text(encoding="utf-8"), re.MULTILINE
        )
    if not found:
        return True
    import sys

    sys.path.insert(0, str(ROOT / "control"))
    from compatibility import load  # noqa: PLC0415

    return load().supports(compat_service, operation, found.group(1))


@pytest.mark.parametrize("service, call", sorted(MATRIX.items()))
def test_the_sdk_reaches_the_service(sdk, service, call):
    operation, parameters = call
    gate = GATED.get(service)
    if gate and not _emulator_supports(*gate):
        pytest.skip(f"{gate[0]}:{gate[1]} is newer than the emulator under test")
    if service == "athena":
        from ministack.services import athena  # noqa: PLC0415

        if not hasattr(athena, "rest_json_request"):
            pytest.skip("this emulator predates Athena's rest-json protocol")
    client = sdk(service)
    methods = {api: method for method, api in client.meta.method_to_api_mapping.items()}
    method = methods.get(operation)
    assert method, f"{service} has no SDK method for {operation}"
    response = getattr(client, method)(**parameters)

    assert isinstance(response, dict)
    status = response.get("ResponseMetadata", {}).get("HTTPStatusCode")
    if status is not None:
        assert status == 200


def test_every_advertised_service_is_accounted_for():
    missing = [
        entry["name"]
        for entry in MANIFEST
        if service_id(entry) is None and entry["name"] not in NOT_ADDRESSABLE
    ]
    assert not missing, f"advertised but uncovered by the SDK matrix: {missing}"
