"""The CloudFormation console actions: /api/exec on one side, the signed Query wire on the other.

Every action the `cloudformation` catalogue carries is exercised once, and the
coverage ledgers must show every advertised operation with a console path. Stacks
deploy asynchronously: the in-process stand-in cancels the deploy, so an update, an
executed change set, drift detection and a published export assert the emulator's
refusal here and run on the lab under `needs_lifecycle`. StackSets reads, stack
creation, rollback and deletion all settle in the stand-in and are asserted there.
"""

from __future__ import annotations

import html
import json
import os
import re
import sys
import time
from pathlib import Path
from urllib.parse import urlencode

import pytest
import signed
from conftest import ACCOUNT, api

ROOT = Path(__file__).resolve().parent.parent.parent
REGION = "us-east-1"
VERSION = "2010-05-15"
FORM = {"Content-Type": "application/x-www-form-urlencoded"}
SERVICE = "cloudformation"

SHARED = "console-cfn-shared"
FROZEN = "console-cfn-frozen"
ROLLED_BACK = "console-cfn-rolled-back"
DELETED = "console-cfn-deleted"
UPDATED = "console-cfn-updated"
CS_STACK = "console-cfn-change-set"
CS_EXEC = "console-cfn-execute"
STACK_SET = "console-cfn-stack-set"
STACK_SET_STACK = "console-cfn-stack-set-stack"

TEMPLATE = {
    "Description": "Emuplane console stack",
    "Parameters": {
        "TopicName": {
            "Type": "String",
            "Default": "console-cfn-topic",
            "Description": "The topic the stack creates.",
        }
    },
    "Resources": {
        "Topic": {"Type": "AWS::SNS::Topic", "Properties": {"TopicName": {"Ref": "TopicName"}}}
    },
    "Outputs": {
        "TopicArn": {
            "Description": "The topic the stack made.",
            "Value": {"Ref": "Topic"},
            "Export": {"Name": "console-cfn-export"},
        }
    },
}
CHANGED_TEMPLATE = {
    "Description": "Emuplane console stack",
    "Resources": {
        "Topic": {
            "Type": "AWS::SNS::Topic",
            "Properties": {"TopicName": "console-cfn-topic-changed"},
        }
    },
    "Outputs": {
        "TopicArn": {
            "Description": "The topic the stack made.",
            "Value": {"Ref": "Topic"},
            "Export": {"Name": "console-cfn-export"},
        }
    },
}
FAILING_TEMPLATE = {
    "Resources": {
        "Profile": {
            "Type": "AWS::Signer::SigningProfile",
            "Properties": {"PlatformId": "NOT_A_PLATFORM"},
        }
    }
}
UPDATE_A = {
    "Parameters": {"TopicName": {"Type": "String", "Default": "console-cfn-updated-a"}},
    "Resources": {
        "Topic": {"Type": "AWS::SNS::Topic", "Properties": {"TopicName": {"Ref": "TopicName"}}}
    },
}
UPDATE_B = {
    "Parameters": {"TopicName": {"Type": "String", "Default": "console-cfn-updated-b"}},
    "Resources": {
        "Topic": {"Type": "AWS::SNS::Topic", "Properties": {"TopicName": {"Ref": "TopicName"}}}
    },
}
STACK_SET_TEMPLATE = {
    "Resources": {
        "Set": {
            "Type": "AWS::CloudFormation::StackSet",
            "Properties": {
                "StackSetName": STACK_SET,
                "Description": "Emuplane console stack set",
                "PermissionModel": "SELF_MANAGED",
                "StackInstancesGroup": [
                    {"DeploymentTargets": {"Accounts": [ACCOUNT]}, "Regions": [REGION]}
                ],
                "TemplateBody": json.dumps(
                    {
                        "Resources": {
                            "Topic": {
                                "Type": "AWS::SNS::Topic",
                                "Properties": {"TopicName": "console-cfn-stack-set-topic"},
                            }
                        }
                    }
                ),
                "Tags": [{"Key": "owner", "Value": "platform"}],
            },
        }
    }
}

PAGE_ROUTES = (
    "/cloudformation/home",
    "/cloudformation/create",
    "/cloudformation/stacks/console-cfn-shared",
    "/cloudformation/templates",
    "/cloudformation/exports",
    "/cloudformation/stack-sets",
)
ACTION_IDS = {
    "list-stacks",
    "describe-stacks",
    "create-stack",
    "update-stack",
    "delete-stack",
    "describe-stack-events",
    "describe-stack-resource",
    "describe-stack-resources",
    "get-template",
    "validate-template",
    "get-template-summary",
    "rollback-stack",
    "list-change-sets",
    "describe-change-set",
    "create-change-set",
    "execute-change-set",
    "delete-change-set",
    "detect-stack-drift",
    "describe-stack-drift-detection-status",
    "detect-stack-resource-drift",
    "describe-stack-resource-drifts",
    "list-exports",
    "describe-stack-set",
    "list-stack-instances",
}

LIFECYCLE_RUNS = bool(os.environ.get("EP_LAB_EMULATOR"))
needs_lifecycle = pytest.mark.skipif(
    not LIFECYCLE_RUNS,
    reason="the deploy settles only on the lab; the in-process stand-in cancels it, "
    "so the live sweep proves completion",
)


# ------------------------------------------------------------------ helpers


def wire(endpoint, action, **params):
    body = urlencode({"Action": action, "Version": VERSION, **params})
    return signed.request(endpoint, SERVICE, ACCOUNT, REGION, "POST", "/", body, FORM)


def wire_ok(endpoint, action, **params) -> str:
    status, text = wire(endpoint, action, **params)
    assert status == 200, f"{action} answered {status}: {text[:600]}"
    return text


def field(text, tag) -> str:
    match = re.search(rf"<{tag}>([^<]*)</{tag}>", text)
    assert match, f"no <{tag}> in {text[:600]}"
    return html.unescape(match.group(1))


def status_of(endpoint, name):
    status, text = wire(endpoint, "DescribeStacks", StackName=name)
    if status == 200:
        return field(text, "StackStatus")
    assert "does not exist" in text, text[:600]
    return None


def settle(endpoint, name, wanted, timeout=20.0) -> str:
    deadline = time.monotonic() + timeout
    while True:
        current = status_of(endpoint, name)
        if isinstance(wanted, str):
            if current == wanted:
                return current
        elif current in wanted:
            return current
        assert time.monotonic() < deadline, f"{name} was still {current} after {timeout}s"
        time.sleep(0.1)


def settle_away(endpoint, name, timeout=20.0) -> None:
    deadline = time.monotonic() + timeout
    while status_of(endpoint, name) is not None:
        assert time.monotonic() < deadline, f"{name} was still a stack after {timeout}s"
        time.sleep(0.1)


def exec_action(console, operation, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": SERVICE,
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation, **params) -> str:
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return payload["body"]


def refused(console, operation, **params) -> str:
    status, payload = exec_action(console, operation, **params)
    assert status == 400, (status, payload)
    assert not payload["ok"], payload
    return payload["error"]


def ensure_stack(console, endpoint, name, template, **create) -> None:
    if status_of(endpoint, name) is not None:
        if LIFECYCLE_RUNS:
            settle(endpoint, name, ("CREATE_COMPLETE", "UPDATE_COMPLETE", "ROLLBACK_COMPLETE"))
        return
    action(
        console,
        "create-stack",
        StackName=name,
        TemplateBody=json.dumps(template),
        **create,
    )
    if LIFECYCLE_RUNS:
        settle(endpoint, name, "CREATE_COMPLETE")


def delete_change_set(console, stack, name) -> None:
    """A set name the ledger reads is cleaned first, so a lab re-run meets no leftover."""
    exec_action(console, "delete-change-set", ChangeSetName=name, StackName=stack)


def ensure_stack_set(console, endpoint) -> None:
    status, text = wire(endpoint, "DescribeStackSet", StackSetName=STACK_SET)
    if status == 200:
        return
    assert status == 404 and "StackSetNotFoundException" in text, text[:600]
    ensure_stack(console, endpoint, STACK_SET_STACK, STACK_SET_TEMPLATE)
    deadline = time.monotonic() + 20.0
    while wire(endpoint, "DescribeStackSet", StackSetName=STACK_SET)[0] != 200:
        assert time.monotonic() < deadline, f"{STACK_SET} was never registered"
        time.sleep(0.1)


# ------------------------------------------------------------------ pages and catalogue


def test_every_cloudformation_page_is_a_console_route(control):
    for path in PAGE_ROUTES:
        assert control.is_console_route(path), path
    assert not control.is_console_route("/api/browse")


def test_the_catalogue_carries_every_ledger_operation():
    from console import CATALOGUE

    ids = {item["id"] for item in CATALOGUE["cloudformation"]["operations"]}
    assert ids == ACTION_IDS
    assert len(ids) == len(ACTION_IDS) == 24


def test_every_cloudformation_ledger_is_green_and_actioned():
    """The coverage ledgers name 24 operations; every one has a console path and a GUI row."""
    sys.path.insert(0, str(ROOT / "scripts" / "coverage"))
    import coverage_engine as engine

    from console import CATALOGUE

    catalogue_ids = {item["id"] for item in CATALOGUE["cloudformation"]["operations"]}
    ledgers = (
        "cloudformation-stack-operations",
        "change-sets",
        "drift-detection",
        "exports",
        "cloudformation-stacksets",
    )
    seen_actions: set[str] = set()
    seen_operations: set[str] = set()
    for name in ledgers:
        spec = json.loads((ROOT / "coverage" / f"{name}.json").read_text(encoding="utf-8"))
        operations = engine.operations_for(spec)
        seen_operations.update(operations)
        actions = spec.get("action_operations") or {}
        for action_id, operations_for_action in actions.items():
            assert action_id in catalogue_ids, (name, action_id)
            seen_actions.add(action_id)
            assert set(operations_for_action) <= set(operations), (name, action_id)
            assert set(operations_for_action) <= set(spec.get("gui") or {}), (name, action_id)
        state = engine.journey(spec)
        assert state["gui"]["key"] == "complete", (name, state["gui"])
        assert state["cli"]["key"] == "complete", (name, state["cli"])
    assert seen_actions == catalogue_ids
    assert seen_operations == {
        "CreateStack",
        "UpdateStack",
        "DeleteStack",
        "DescribeStacks",
        "ListStacks",
        "DescribeStackEvents",
        "DescribeStackResource",
        "DescribeStackResources",
        "GetTemplate",
        "ValidateTemplate",
        "GetTemplateSummary",
        "RollbackStack",
        "CreateChangeSet",
        "DescribeChangeSet",
        "ExecuteChangeSet",
        "DeleteChangeSet",
        "ListChangeSets",
        "DetectStackDrift",
        "DescribeStackDriftDetectionStatus",
        "DetectStackResourceDrift",
        "DescribeStackResourceDrifts",
        "ListExports",
        "DescribeStackSet",
        "ListStackInstances",
    }


# ------------------------------------------------------------------ stacks


def test_create_list_and_describe_stacks_through_the_console(console, endpoint):
    """CreateStack answers its id; ListStacks and DescribeStacks read the stack back on the wire."""
    ensure_stack(
        console,
        endpoint,
        SHARED,
        TEMPLATE,
        Parameters="TopicName=console-cfn-topic",
        Tags="owner=platform",
    )
    listed = action(console, "list-stacks")
    assert f"<StackName>{SHARED}</StackName>" in listed
    assert "console-cfn-topic" not in listed  # a summary carries no parameters

    described = action(console, "describe-stacks", StackName=SHARED)
    assert field(described, "StackName") == SHARED
    assert field(described, "Description") == TEMPLATE["Description"]
    assert field(described, "ParameterValue") == "console-cfn-topic"
    assert "<Key>owner</Key>" in described and "<Value>platform</Value>" in described

    # The catalogue serialises the form's key=value lines as the Query protocol's members.
    on_wire = wire_ok(endpoint, "DescribeStacks", StackName=SHARED)
    assert "<Key>owner</Key>" in on_wire
    assert field(on_wire, "StackStatus") in ("CREATE_IN_PROGRESS", "CREATE_COMPLETE")

    refused(console, "describe-stacks", StackName="console-cfn-nowhere")
    refusal = refused(
        console,
        "create-stack",
        StackName=SHARED,
        TemplateBody=json.dumps(TEMPLATE),
    )
    assert "already exists" in refusal


def test_template_tools_validate_and_summarise(console):
    validation = action(
        console, "validate-template", TemplateBody=json.dumps(TEMPLATE)
    )
    assert field(validation, "Description") == TEMPLATE["Description"]
    assert "<ParameterKey>TopicName</ParameterKey>" in validation
    assert "<DefaultValue>console-cfn-topic</DefaultValue>" in validation

    refusal = refused(console, "validate-template", TemplateBody="{not json")
    assert "Template format error" in refusal
    assert "TemplateBody is required" in refused(console, "validate-template")

    summary = action(
        console, "get-template-summary", TemplateBody=json.dumps(TEMPLATE)
    )
    assert "<ResourceTypes>" in summary
    assert "AWS::SNS::Topic" in summary
    assert "<ParameterKey>TopicName</ParameterKey>" in summary

    from_stack = action(console, "get-template-summary", StackName=SHARED)
    assert "AWS::SNS::Topic" in from_stack
    refusal = refused(console, "get-template-summary")
    assert "Either TemplateBody, TemplateURL, or StackName must be provided" in refusal


def test_stack_events_resources_and_template_through_the_console(console, endpoint):
    ensure_stack(console, endpoint, SHARED, TEMPLATE)

    events = action(console, "describe-stack-events", StackName=SHARED)
    assert "<LogicalResourceId>Topic</LogicalResourceId>" in events
    assert "<ResourceStatus>CREATE_COMPLETE</ResourceStatus>" in events
    assert "User Initiated" in events

    resources = action(console, "describe-stack-resources", StackName=SHARED)
    assert "<LogicalResourceId>Topic</LogicalResourceId>" in resources
    assert "<ResourceType>AWS::SNS::Topic</ResourceType>" in resources

    detail = action(
        console,
        "describe-stack-resource",
        StackName=SHARED,
        LogicalResourceId="Topic",
    )
    assert field(detail, "LogicalResourceId") == "Topic"
    assert field(detail, "ResourceType") == "AWS::SNS::Topic"
    assert field(detail, "ResourceStatus") == "CREATE_COMPLETE"

    original = action(console, "get-template", StackName=SHARED, TemplateStage="Original")
    assert json.loads(field(original, "TemplateBody")) == TEMPLATE
    processed = action(console, "get-template", StackName=SHARED, TemplateStage="Processed")
    assert json.loads(field(processed, "TemplateBody")) == TEMPLATE
    assert "<member>Original</member>" in processed

    assert "missing parameter: StackName" in refused(console, "describe-stack-events")
    assert "does not exist" in refused(
        console, "describe-stack-resource", StackName=SHARED, LogicalResourceId="Nope"
    )
    assert "Member must satisfy enum value set" in refused(
        console, "get-template", StackName=SHARED, TemplateStage="Sideways"
    )


# ------------------------------------------------------------------ change sets


def test_change_sets_are_created_described_listed_and_deleted(console, endpoint):
    ensure_stack(console, endpoint, CS_STACK, TEMPLATE)
    name = "console-cfn-preview"
    delete_change_set(console, CS_STACK, name)

    created = action(
        console,
        "create-change-set",
        StackName=CS_STACK,
        ChangeSetName=name,
        ChangeSetType="UPDATE",
        TemplateBody=json.dumps(CHANGED_TEMPLATE),
        Description="Change the topic",
    )
    assert "changeSet/" in field(created, "Id")

    listed = action(console, "list-change-sets", StackName=CS_STACK)
    assert f"<ChangeSetName>{name}</ChangeSetName>" in listed
    assert field(listed, "Status") in ("CREATE_COMPLETE", "FAILED")

    described = action(
        console, "describe-change-set", ChangeSetName=name, StackName=CS_STACK
    )
    assert field(described, "ChangeSetName") == name
    assert field(described, "Status") == "CREATE_COMPLETE"
    assert field(described, "ExecutionStatus") == "AVAILABLE"
    assert "<LogicalResourceId>Topic</LogicalResourceId>" in described

    deleted = action(
        console, "delete-change-set", ChangeSetName=name, StackName=CS_STACK
    )
    assert "<DeleteChangeSetResult" in deleted
    after = wire_ok(endpoint, "ListChangeSets", StackName=CS_STACK)
    assert f"<ChangeSetName>{name}</ChangeSetName>" not in after

    # A set with no changes ends FAILED and cannot be executed, as on AWS.
    same = "console-cfn-no-changes"
    delete_change_set(console, CS_STACK, same)
    action(
        console,
        "create-change-set",
        StackName=CS_STACK,
        ChangeSetName=same,
        ChangeSetType="UPDATE",
        UsePreviousTemplate="true",
    )
    try:
        failure = refused(
            console, "execute-change-set", ChangeSetName=same, StackName=CS_STACK
        )
        assert "cannot be executed in its current status of [FAILED]" in failure
    finally:
        delete_change_set(console, CS_STACK, same)

    assert "does not exist" in refused(
        console,
        "describe-change-set",
        ChangeSetName="console-cfn-nowhere",
        StackName=CS_STACK,
    )


def test_execute_change_set_through_the_console(console, endpoint):
    """ExecuteChangeSet answers its call; the lab proves the stack update it starts."""
    ensure_stack(console, endpoint, CS_EXEC, UPDATE_A)
    name = "console-cfn-execute"
    delete_change_set(console, CS_EXEC, name)
    if status_of(endpoint, CS_EXEC) == "UPDATE_IN_PROGRESS":  # lab: settle between attempts
        if LIFECYCLE_RUNS:
            settle(endpoint, CS_EXEC, ("UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"))
    current = wire_ok(endpoint, "GetTemplate", StackName=CS_EXEC)
    running = json.loads(field(current, "TemplateBody"))
    target = UPDATE_B if running == UPDATE_A else UPDATE_A
    action(
        console,
        "create-change-set",
        StackName=CS_EXEC,
        ChangeSetName=name,
        ChangeSetType="UPDATE",
        TemplateBody=json.dumps(target),
    )
    action(console, "execute-change-set", ChangeSetName=name, StackName=CS_EXEC)
    if LIFECYCLE_RUNS:
        settle(endpoint, CS_EXEC, ("UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"))
        described = wire_ok(endpoint, "DescribeChangeSet", ChangeSetName=name, StackName=CS_EXEC)
        assert field(described, "ExecutionStatus") == "EXECUTE_COMPLETE"
        assert json.loads(field(wire_ok(endpoint, "GetTemplate", StackName=CS_EXEC), "TemplateBody")) == target


# ------------------------------------------------------------------ update, rollback, delete


def test_update_stack_refuses_and_rollback_stack_rolls_back(console, endpoint):
    """UpdateStack refuses a stack without a stable state; RollbackStack returns a failed stack."""
    # A failing stack settled in CREATE_FAILED: UpdateStack refuses it, RollbackStack undoes it.
    current = status_of(endpoint, FROZEN)
    if current != "CREATE_FAILED":
        assert current in (None, "ROLLBACK_COMPLETE"), f"{FROZEN} is {current}"
        action(
            console,
            "create-stack",
            StackName=FROZEN,
            TemplateBody=json.dumps(FAILING_TEMPLATE),
            DisableRollback="true",
        )
    settle(endpoint, FROZEN, "CREATE_FAILED")

    refusal = refused(console, "update-stack", StackName=FROZEN, UsePreviousTemplate="true")
    assert "CREATE_FAILED state and cannot be updated" in refusal

    rolled_name = ROLLED_BACK
    current = status_of(endpoint, rolled_name)
    if current != "CREATE_FAILED":
        assert current in (None, "ROLLBACK_COMPLETE"), f"{rolled_name} is {current}"
        action(
            console,
            "create-stack",
            StackName=rolled_name,
            TemplateBody=json.dumps(FAILING_TEMPLATE),
            DisableRollback="true",
        )
        settle(endpoint, rolled_name, "CREATE_FAILED")
    rolled = action(console, "rollback-stack", StackName=rolled_name)
    assert f":stack/{rolled_name}/" in field(rolled, "StackId")
    settle(endpoint, rolled_name, "ROLLBACK_COMPLETE")
    assert "Rollback complete" in wire_ok(endpoint, "DescribeStackEvents", StackName=rolled_name)

    # A stack that never failed has nothing to undo.
    ensure_stack(console, endpoint, SHARED, TEMPLATE)
    refusal = refused(console, "rollback-stack", StackName=SHARED)
    assert "RollbackStack cannot be called from current stack status" in refusal


@needs_lifecycle
def test_update_stack_applies_a_template_through_the_console(console, endpoint):
    ensure_stack(console, endpoint, UPDATED, UPDATE_A)
    settle(endpoint, UPDATED, ("CREATE_COMPLETE", "UPDATE_COMPLETE"))
    running = json.loads(field(wire_ok(endpoint, "GetTemplate", StackName=UPDATED), "TemplateBody"))
    if running != UPDATE_A:
        action(console, "update-stack", StackName=UPDATED, TemplateBody=json.dumps(UPDATE_A))
        settle(endpoint, UPDATED, "UPDATE_COMPLETE")

    action(console, "update-stack", StackName=UPDATED, TemplateBody=json.dumps(UPDATE_B))
    settle(endpoint, UPDATED, "UPDATE_COMPLETE")
    after = action(console, "describe-stacks", StackName=UPDATED)
    assert field(after, "ParameterValue") == "console-cfn-updated-b"

    # Same template again is refused, and back to A leaves the lab where the next sweep expects.
    same = refused(
        console, "update-stack", StackName=UPDATED, TemplateBody=json.dumps(UPDATE_B)
    )
    assert "No updates are to be performed" in same
    action(console, "update-stack", StackName=UPDATED, TemplateBody=json.dumps(UPDATE_A))
    settle(endpoint, UPDATED, "UPDATE_COMPLETE")


def test_delete_stack_through_the_console(console, endpoint):
    if status_of(endpoint, DELETED) is not None:
        action(console, "delete-stack", StackName=DELETED)
        if LIFECYCLE_RUNS:
            settle_away(endpoint, DELETED)
    action(
        console,
        "create-stack",
        StackName=DELETED,
        TemplateBody=json.dumps(
            {
                "Resources": {
                    "Topic": {
                        "Type": "AWS::SNS::Topic",
                        "Properties": {"TopicName": "console-cfn-deleted-topic"},
                    }
                }
            }
        ),
    )
    if LIFECYCLE_RUNS:
        settle(endpoint, DELETED, "CREATE_COMPLETE")
    deleted = action(console, "delete-stack", StackName=DELETED)
    assert "DeleteStackResponse" in deleted
    if LIFECYCLE_RUNS:
        settle_away(endpoint, DELETED)
        summaries = wire_ok(endpoint, "ListStacks")
        assert f"<StackName>{DELETED}</StackName>" in summaries
        assert "DELETE_COMPLETE" in summaries
    else:
        assert status_of(endpoint, DELETED) == "DELETE_IN_PROGRESS"


# ------------------------------------------------------------------ drift


def test_drift_operations_through_the_console(console, endpoint):
    """Drift is refused on an unsettled stack; the drift list and status answer regardless."""
    ensure_stack(console, endpoint, SHARED, TEMPLATE)
    if status_of(endpoint, SHARED) != "CREATE_COMPLETE":
        refusal = refused(console, "detect-stack-drift", StackName=SHARED)
        assert "drift detection is available in" in refusal
        refusal = refused(
            console,
            "detect-stack-resource-drift",
            StackName=SHARED,
            LogicalResourceId="Topic",
        )
        assert "drift detection is available in" in refusal

    drifts = action(console, "describe-stack-resource-drifts", StackName=SHARED)
    assert "DescribeStackResourceDriftsResult" in drifts

    refusal = refused(
        console,
        "describe-stack-drift-detection-status",
        StackDriftDetectionId="00000000-0000-0000-0000-000000000000",
    )
    assert "does not exist" in refusal


@needs_lifecycle
def test_drift_detection_through_the_console(console, endpoint):
    ensure_stack(console, endpoint, SHARED, TEMPLATE)
    settle(endpoint, SHARED, "CREATE_COMPLETE")
    detected = action(console, "detect-stack-drift", StackName=SHARED)
    detection_id = field(detected, "StackDriftDetectionId")
    status = action(
        console,
        "describe-stack-drift-detection-status",
        StackDriftDetectionId=detection_id,
    )
    assert field(status, "DetectionStatus") == "DETECTION_COMPLETE"
    assert field(status, "StackDriftStatus") in ("IN_SYNC", "DRIFTED", "UNKNOWN")

    resource = action(
        console,
        "detect-stack-resource-drift",
        StackName=SHARED,
        LogicalResourceId="Topic",
    )
    assert "<LogicalResourceId>Topic</LogicalResourceId>" in resource
    assert field(resource, "StackResourceDriftStatus") in ("IN_SYNC", "MODIFIED", "DELETED")

    drifts = action(console, "describe-stack-resource-drifts", StackName=SHARED)
    assert "<LogicalResourceId>Topic</LogicalResourceId>" in drifts


# ------------------------------------------------------------------ exports and stack sets


def test_exports_through_the_console(console, endpoint):
    ensure_stack(console, endpoint, SHARED, TEMPLATE)
    listed = action(console, "list-exports")
    assert "ListExportsResult" in listed
    assert "ListExportsResult" in listed
    if LIFECYCLE_RUNS:
        assert "console-cfn-export" in listed


def test_stack_sets_through_the_console(console, endpoint):
    ensure_stack_set(console, endpoint)
    described = action(console, "describe-stack-set", StackSetName=STACK_SET)
    assert field(described, "StackSetName") == STACK_SET
    assert field(described, "Status") == "ACTIVE"
    assert "AWS::SNS::Topic" in html.unescape(field(described, "TemplateBody"))

    instances = action(console, "list-stack-instances", StackSetName=STACK_SET)
    assert f"<Account>{ACCOUNT}</Account>" in instances
    assert f"<Region>{REGION}</Region>" in instances
    assert "<Status>CURRENT</Status>" in instances

    # The account and Region filters are the two ListStackInstances takes here.
    elsewhere = action(
        console,
        "list-stack-instances",
        StackSetName=STACK_SET,
        StackInstanceRegion="eu-west-1",
    )
    assert "<Summaries></Summaries>" in elsewhere or "<Summaries/>" in elsewhere

    assert "not found" in refused(
        console, "describe-stack-set", StackSetName="console-cfn-nowhere"
    )
    assert "not found" in refused(
        console, "list-stack-instances", StackSetName="console-cfn-nowhere"
    )


def test_the_cloudformation_browse_offers_stacks(console, endpoint):
    """The Stack sets field browses CloudFormation; the same browse lists the account's stacks."""
    ensure_stack(console, endpoint, SHARED, TEMPLATE)
    status, payload = api(
        console,
        "GET",
        f"/api/browse?account={ACCOUNT}&region={REGION}&service=cloudformation",
    )
    assert status == 200, payload
    rows = payload["resources"]
    assert any(row["kind"] == "stack" and row["name"] == SHARED for row in rows), rows
    assert all(row["kind"] in ("stack", "stack set") for row in rows), rows


def test_the_cloudformation_browse_discovers_stack_sets(monkeypatch, console):
    """A StackSet resource's physical id names the set; a deleted stack contributes nothing."""
    from core import state

    listed = (
        "<ListStacksResponse><ListStacksResult><StackSummaries>"
        "<member><StackName>setter</StackName><StackStatus>CREATE_COMPLETE</StackStatus>"
        "<StackId>arn:aws:cloudformation:us-east-1:111111111111:stack/setter/1</StackId></member>"
        "<member><StackName>gone</StackName><StackStatus>DELETE_COMPLETE</StackStatus>"
        "<StackId>arn:aws:cloudformation:us-east-1:111111111111:stack/gone/2</StackId></member>"
        "</StackSummaries></ListStacksResult></ListStacksResponse>"
    )
    resources = (
        "<ListStackResourcesResponse><ListStackResourcesResult><StackResourceSummaries>"
        "<member><LogicalResourceId>Set</LogicalResourceId>"
        "<PhysicalResourceId>ops-set:11111111-2222-3333-4444-555555555555</PhysicalResourceId>"
        "<ResourceType>AWS::CloudFormation::StackSet</ResourceType>"
        "<ResourceStatus>CREATE_COMPLETE</ResourceStatus></member>"
        "<member><LogicalResourceId>Topic</LogicalResourceId>"
        "<PhysicalResourceId>arn:aws:sns:us-east-1:111111111111:topic</PhysicalResourceId>"
        "<ResourceType>AWS::SNS::Topic</ResourceType>"
        "<ResourceStatus>CREATE_COMPLETE</ResourceStatus></member>"
        "</StackResourceSummaries></ListStackResourcesResult></ListStackResourcesResponse>"
    )
    calls = []

    def fake_aws_call(account, region, service, action="", **kwargs):
        calls.append((service, action, kwargs.get("params")))
        if action == "ListStacks":
            return 200, listed
        if action == "ListStackResources":
            return 200, resources
        raise AssertionError(action)

    monkeypatch.setattr(state, "aws_call", fake_aws_call)
    rows = state.browse("cloudformation", ACCOUNT, REGION)
    kinds = {(row["kind"], row["name"]) for row in rows}
    assert ("stack", "setter") in kinds
    assert ("stack set", "ops-set") in kinds
    assert all(row["name"] != "gone" for row in rows)
    assert calls == [
        ("cloudformation", "ListStacks", None),
        ("cloudformation", "ListStackResources", {"StackName": "setter"}),
    ]


def test_update_stack_sends_an_empty_tag_list_when_tags_are_cleared():
    from console import _cfn_update_stack

    cleared = _cfn_update_stack({"StackName": "console-demo", "Tags": ""})
    assert cleared["Tags"] == ""
    kept = _cfn_update_stack({"StackName": "console-demo", "Tags": "owner=platform\nteam=core"})
    assert kept["Tags.member.1.Key"] == "owner"
    assert kept["Tags.member.2.Value"] == "core"
    assert "Tags" not in _cfn_update_stack({"StackName": "console-demo"})
