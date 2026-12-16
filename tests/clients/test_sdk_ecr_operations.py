"""The ECR SDK client: repository lifecycle plus the registry policy, pull-through cache and creation templates."""

from __future__ import annotations

import json
import time
import uuid

import botocore.exceptions


def _name(prefix):
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def test_the_sdk_runs_the_repository_lifecycle(sdk):
    ecr = sdk("ecr")
    name = _name("ops-sdk-ecr")
    created = ecr.create_repository(repositoryName=name)["repository"]
    assert created["repositoryName"] == name
    assert name in {item["repositoryName"] for item in ecr.describe_repositories()["repositories"]}
    ecr.delete_repository(repositoryName=name)
    try:
        ecr.describe_repositories(repositoryNames=[name])
    except botocore.exceptions.ClientError as error:
        assert error.response["Error"]["Code"] == "RepositoryNotFoundException"
    else:
        raise AssertionError("the deleted repository was still described")


def test_the_sdk_runs_the_registry_policy(sdk):
    ecr = sdk("ecr")
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "AllowCreateRepository",
                    "Effect": "Allow",
                    "Principal": {"AWS": "arn:aws:iam::111111111111:root"},
                    "Action": ["ecr:CreateRepository"],
                }
            ],
        }
    )
    saved = ecr.put_registry_policy(policyText=policy)
    assert saved["policyText"] == policy
    assert ecr.get_registry_policy()["policyText"] == policy
    ecr.delete_registry_policy()
    try:
        ecr.get_registry_policy()
    except botocore.exceptions.ClientError as error:
        assert "RegistryPolicyNotFound" in error.response["Error"]["Code"]
    else:
        raise AssertionError("the deleted registry policy was still returned")


def test_the_sdk_runs_the_pull_through_cache_rule_lifecycle(sdk):
    ecr = sdk("ecr")
    prefix = f"ops{int(time.time()) % 100000}"
    created = ecr.create_pull_through_cache_rule(
        ecrRepositoryPrefix=prefix,
        upstreamRegistryUrl="quay.io",
    )
    assert created["ecrRepositoryPrefix"] == prefix
    described = ecr.describe_pull_through_cache_rules(ecrRepositoryPrefixes=[prefix])
    assert prefix in {
        rule["ecrRepositoryPrefix"] for rule in described["pullThroughCacheRules"]
    }
    validated = ecr.validate_pull_through_cache_rule(ecrRepositoryPrefix=prefix)
    assert validated["ecrRepositoryPrefix"] == prefix
    ecr.delete_pull_through_cache_rule(ecrRepositoryPrefix=prefix)
    remaining = ecr.describe_pull_through_cache_rules()["pullThroughCacheRules"]
    assert prefix not in {rule["ecrRepositoryPrefix"] for rule in remaining}


def test_the_sdk_runs_the_repository_creation_template_lifecycle(sdk):
    ecr = sdk("ecr")
    prefix = f"rct-{uuid.uuid4().hex[:8]}"
    created = ecr.create_repository_creation_template(
        prefix=prefix,
        appliedFor=["REPLICATION"],
        description="sdk template",
    )
    assert created["repositoryCreationTemplate"]["prefix"] == prefix
    described = ecr.describe_repository_creation_templates(prefixes=[prefix])
    assert prefix in {
        item["prefix"] for item in described["repositoryCreationTemplates"]
    }
    updated = ecr.update_repository_creation_template(
        prefix=prefix,
        description="sdk updated",
    )
    assert updated["repositoryCreationTemplate"]["description"] == "sdk updated"
    ecr.delete_repository_creation_template(prefix=prefix)
    remaining = ecr.describe_repository_creation_templates()["repositoryCreationTemplates"]
    assert prefix not in {item["prefix"] for item in remaining}
