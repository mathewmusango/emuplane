"""The ECR pages have to answer a hard refresh: the server hands the SPA every deep link.

A page reached by clicking works from the client router alone. A page reached by reloading
the address bar is the server's decision, so each one has to be a console route.
"""

from __future__ import annotations

import json
import time

from conftest import ACCOUNT, api


def wire(endpoint, action, payload=None):
    status, text = _signed_call(endpoint, action, payload)
    assert status == 200, f"{action}: {text[:300]}"
    return json.loads(text or "{}")


def _signed_call(endpoint, action, payload):
    import signed

    headers = {
        "Content-Type": "application/x-amz-json-1.1",
        "X-Amz-Target": f"AmazonEC2ContainerRegistry_V20150921.{action}",
    }
    return signed.request(
        endpoint, "ecr", ACCOUNT, "us-east-1", "POST", "/", json.dumps(payload or {}), headers
    )


def console_action(console, operation, **params):
    status, payload = api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": "us-east-1",
            "service": "ecr",
            "operation": operation,
            "params": params,
        },
    )
    assert status == 200, payload
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def test_a_repository_deep_link_is_the_console_route(control):
    assert control.is_console_route("/ecr/home")
    assert control.is_console_route("/ecr/registry")
    assert control.is_console_route("/ecr/repositories/team%2Fapi")
    # The API is not a page: it must never be answered with the SPA.
    assert not control.is_console_route("/api/browse")


def test_the_console_writes_reads_and_deletes_the_registry_policy(console, s3_endpoint):
    policy = json.dumps(
        {
            "Version": "2012-10-17",
            "Statement": [
                {
                    "Sid": "AllowCreateRepository",
                    "Effect": "Allow",
                    "Principal": {"AWS": f"arn:aws:iam::{ACCOUNT}:root"},
                    "Action": ["ecr:CreateRepository"],
                }
            ],
        }
    )
    saved = console_action(console, "put-registry-policy", policyText=policy)
    assert saved["policyText"] == policy
    assert wire(s3_endpoint, "GetRegistryPolicy")["policyText"] == policy
    assert console_action(console, "get-registry-policy")["policyText"] == policy
    console_action(console, "delete-registry-policy")
    status, text = _signed_call(s3_endpoint, "GetRegistryPolicy", {})
    assert status >= 400 and "RegistryPolicyNotFound" in text


def test_the_console_runs_the_pull_through_cache_rule_lifecycle(console, s3_endpoint):
    prefix = f"ops{int(time.time()) % 100000}"
    created = console_action(
        console,
        "create-pull-through-cache-rule",
        ecrRepositoryPrefix=prefix,
        upstreamRegistryUrl="quay.io",
    )
    assert created["ecrRepositoryPrefix"] == prefix
    rules = wire(s3_endpoint, "DescribePullThroughCacheRules", {})["pullThroughCacheRules"]
    assert prefix in {rule["ecrRepositoryPrefix"] for rule in rules}
    listed = console_action(console, "describe-pull-through-cache-rules")
    assert prefix in {rule["ecrRepositoryPrefix"] for rule in listed["pullThroughCacheRules"]}
    validated = console_action(
        console, "validate-pull-through-cache-rule", ecrRepositoryPrefix=prefix
    )
    assert validated["ecrRepositoryPrefix"] == prefix
    console_action(console, "delete-pull-through-cache-rule", ecrRepositoryPrefix=prefix)
    remaining = wire(s3_endpoint, "DescribePullThroughCacheRules", {})["pullThroughCacheRules"]
    assert prefix not in {rule["ecrRepositoryPrefix"] for rule in remaining}


def test_the_console_runs_the_creation_template_lifecycle(console, s3_endpoint):
    prefix = f"rct-{int(time.time()) % 100000}"
    created = console_action(
        console,
        "create-repository-creation-template",
        prefix=prefix,
        appliedFor="REPLICATION",
        description="console template",
    )
    assert created["repositoryCreationTemplate"]["prefix"] == prefix
    listed = wire(s3_endpoint, "DescribeRepositoryCreationTemplates", {})
    assert prefix in {
        item["prefix"] for item in listed["repositoryCreationTemplates"]
    }
    updated = console_action(
        console,
        "update-repository-creation-template",
        prefix=prefix,
        description="updated template",
    )
    assert updated["repositoryCreationTemplate"]["description"] == "updated template"
    console_action(console, "delete-repository-creation-template", prefix=prefix)
    remaining = wire(s3_endpoint, "DescribeRepositoryCreationTemplates", {})
    assert prefix not in {
        item["prefix"] for item in remaining["repositoryCreationTemplates"]
    }
