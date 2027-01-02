"""The Organizations console actions: /api/exec on one side, the signed JSON wire on the other.

Every console action is exercised once. Accounts and units are find-or-create by name
or email so a second sweep meets the graph the first one made; the destructive cases
(close-account, delete-organizational-unit, delete-policy) mint their own resources.
"""

from __future__ import annotations

import json
import uuid

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
TARGET = "AWSOrganizationsV20161128."
HEADERS = {"Content-Type": "application/x-amz-json-1.1"}
POLICY_TYPE = "SERVICE_CONTROL_POLICY"
POLICY_CONTENT = json.dumps(
    {"Version": "2012-10-17", "Statement": [{"Effect": "Allow", "Action": "s3:*", "Resource": "*"}]}
)


def wire(endpoint, action, **payload):
    headers = dict(HEADERS, **{"X-Amz-Target": TARGET + action})
    return signed.request(
        endpoint, "organizations", ACCOUNT, REGION, "POST", "/", json.dumps(payload), headers
    )


def wire_ok(endpoint, action, **payload):
    status, body = wire(endpoint, action, **payload)
    assert status == 200, f"{action} answered {status}: {body[:400]}"
    return json.loads(body or "{}")


def exec_action(console, operation, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "organizations",
            "operation": operation,
            "params": params,
        },
    )


def action(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return json.loads(payload["body"] or "{}")


def refused(console, operation, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 400, (status, payload)
    assert not payload["ok"], payload
    return payload


def unique(prefix):
    return f"console-org-{prefix}-{uuid.uuid4().hex[:8]}"


def root_id(console):
    return action(console, "list-roots")["Roots"][0]["Id"]


def ensure_ou(console, name, parent=None):
    parent = parent or root_id(console)
    units = action(console, "list-organizational-units-for-parent", ParentId=parent)[
        "OrganizationalUnits"
    ]
    for unit in units:
        if unit["Name"] == name:
            return unit["Id"]
    return action(console, "create-organizational-unit", ParentId=parent, Name=name)[
        "OrganizationalUnit"
    ]["Id"]


def ensure_account(console, email, name):
    for entry in action(console, "list-accounts")["Accounts"]:
        if entry["Email"] == email:
            return entry["Id"]
    return action(console, "create-account", Email=email, AccountName=name)[
        "CreateAccountStatus"
    ]["AccountId"]


def ensure_policy(console, name):
    for policy in action(console, "list-policies", Filter=POLICY_TYPE)["Policies"]:
        if policy["Name"] == name:
            return policy["Id"]
    return action(
        console,
        "create-policy",
        Name=name,
        Description="Emuplane console sweep",
        Content=POLICY_CONTENT,
        Type=POLICY_TYPE,
    )["Policy"]["PolicySummary"]["Id"]


def organization_of(console):
    """The organization the shared account records, creating it once when it has none."""
    status, meta = api(console, "GET", "/api/meta")
    assert status == 200, meta
    if meta["me"].get("organization"):
        return meta["me"]["organization"]
    status, view = api(console, "POST", "/api/organizations", {"account": ACCOUNT})
    assert status == 200, view
    return view["organization"]


def leave_organization(console, organization):
    status, view = api(
        console,
        "POST",
        "/api/organizations/leave",
        {"account": ACCOUNT, "confirm": organization["id"]},
    )
    assert status == 200, view


def test_an_account_starts_with_no_organization(console):
    status, meta = api(console, "GET", "/api/meta")
    assert status == 200, meta
    assert meta["me"].get("organization") is None


def test_creating_and_deleting_the_organization_is_recorded_on_the_account(console):
    status, view = api(console, "POST", "/api/organizations", {"account": ACCOUNT})
    assert status == 200, view
    organization = view["organization"]
    assert organization["id"].startswith("o-")
    assert organization["arn"].startswith("arn:aws:organizations::")
    assert organization["created_at"]
    # The management account's email is the account's own, not the emulator's placeholder.
    assert "email" in organization
    assert not organization["email"].startswith("master+")

    status, meta = api(console, "GET", "/api/meta")
    assert meta["me"]["organization"]["id"] == organization["id"]
    status, again = api(console, "POST", "/api/organizations", {"account": ACCOUNT})
    assert status == 409, again

    status, wrong = api(
        console,
        "POST",
        "/api/organizations/leave",
        {"account": ACCOUNT, "confirm": "o-not-the-id"},
    )
    assert status == 400, wrong
    status, left = api(
        console,
        "POST",
        "/api/organizations/leave",
        {"account": ACCOUNT, "confirm": organization["id"]},
    )
    assert status == 200, left
    assert left["organization"] is None
    status, meta = api(console, "GET", "/api/meta")
    assert meta["me"].get("organization") is None


def test_the_organization_records_the_root_users_email(console, state):
    account, _principal = state.ACCOUNTS.create("root", "org-email")
    account_id = account["account_id"]
    state.USERS.create(
        "root", "org-owner@example.com", "org-email-password", account_id, "root"
    )

    status, view = api(console, "POST", "/api/organizations", {"account": account_id})
    assert status == 200, view
    assert view["organization"]["email"] == "org-owner@example.com"

    status, left = api(
        console,
        "POST",
        "/api/organizations/leave",
        {"account": account_id, "confirm": view["organization"]["id"]},
    )
    assert status == 200, left


def test_the_management_account_sets_a_member_accounts_root_password(console):
    organization = organization_of(console)
    member_email = f"{unique('memberpw')}@example.com"
    member = action(
        console, "create-account", Email=member_email, AccountName=unique("memberpw")
    )["CreateAccountStatus"]["AccountId"]

    status, reset = api(
        console,
        "POST",
        "/api/organizations/accounts/password",
        {
            "account": ACCOUNT,
            "target": member,
            "generate": True,
            "reset_required": False,
        },
    )
    assert status == 200, reset
    assert reset["created"] is True
    assert reset["email"] == member_email
    assert len(reset["password"]) >= 8

    # Emuplane's own addition: the member account signs in as its root user with that password.
    status, body = api(
        console,
        "POST",
        "/api/auth/login",
        {"mode": "root", "email": member_email, "password": reset["password"]},
    )
    assert status == 200, body
    assert not body.get("password_reset_required")

    # A second reset reuses the tenancy instead of creating another.
    status, again = api(
        console,
        "POST",
        "/api/organizations/accounts/password",
        {"account": ACCOUNT, "target": member, "password": "another-strong-password"},
    )
    assert status == 200, again
    assert again["created"] is False

    status, missing = api(
        console,
        "POST",
        "/api/organizations/accounts/password",
        {"account": ACCOUNT, "target": "999999999999"},
    )
    assert status == 400, missing

    status, closed = api(
        console,
        "POST",
        "/api/organizations/accounts/close",
        {"account": ACCOUNT, "accounts": [member]},
    )
    assert status == 200, closed
    leave_organization(console, organization)


def test_the_management_account_cannot_be_closed_while_member_accounts_remain(console):
    organization = organization_of(console)
    member = action(
        console,
        "create-account",
        Email=f"{unique('manageclose')}@example.com",
        AccountName=unique("member"),
    )["CreateAccountStatus"]["AccountId"]

    status, refused = api(
        console, "POST", "/api/account/close", {"account": ACCOUNT, "confirm": "test"}
    )
    assert status == 400, refused
    assert "member account" in refused["error"]

    # Closing the member accounts clears the way, and the account still exists afterwards.
    status, closed = api(
        console,
        "POST",
        "/api/organizations/accounts/close",
        {"account": ACCOUNT, "accounts": [member]},
    )
    assert status == 200, closed
    assert closed["closed"] == [member]
    leave_organization(console, organization)


def test_closing_a_member_account_removes_it_from_the_organization(console, s3_endpoint):
    organization = organization_of(console)
    account_id = action(
        console, "create-account", Email=f"{unique('orgclose')}@example.com", AccountName=unique("closing")
    )["CreateAccountStatus"]["AccountId"]

    status, closed = api(
        console,
        "POST",
        "/api/organizations/accounts/close",
        {"account": ACCOUNT, "accounts": [account_id]},
    )
    assert status == 200, closed
    assert closed["closed"] == [account_id]
    assert closed["deleted"] is False
    assert account_id in closed["organization"]["closed"]
    assert wire_ok(s3_endpoint, "DescribeAccount", AccountId=account_id)["Account"][
        "Status"
    ] == "SUSPENDED"

    # The emulator refuses a second CloseAccount, so the console refuses too.
    status, again = api(
        console,
        "POST",
        "/api/organizations/accounts/close",
        {"account": ACCOUNT, "accounts": [account_id]},
    )
    assert status == 400, again
    leave_organization(console, organization)


def test_closing_the_management_account_from_the_organization_deletes_it(console, control):
    account, _principal = control.ACCOUNTS.create("root", "org-self")
    self_id = account["account_id"]
    control.ACCOUNTS.set_organization(
        self_id, {"id": "o-selftest01", "arn": "arn:aws:organizations::1:organization/o-selftest01"}
    )
    status, closed = api(
        console,
        "POST",
        "/api/organizations/accounts/close",
        {"account": self_id, "accounts": [self_id]},
    )
    assert status == 200, closed
    assert closed["deleted"] is True
    assert control.ACCOUNTS.by_ref(self_id) is None


def test_every_organizations_page_is_a_console_route(control):
    for path in (
        "/organizations/home",
        "/organizations/account",
        "/organizations/invitations",
        "/organizations/accounts",
        "/organizations/accounts/add",
        "/organizations/policies",
        "/organizations/policies/service_control_policy",
        "/organizations/policies/service_control_policy/p-1234abcd",
        "/organizations/settings",
    ):
        assert control.is_console_route(path), path
    assert not control.is_console_route("/api/exec")


def test_organization_and_roots_from_the_console(console, s3_endpoint):
    organization = action(console, "describe-organization")["Organization"]
    assert organization["FeatureSet"] == "ALL"
    assert organization["MasterAccountId"] == ACCOUNT
    assert organization["Id"].startswith("o-")

    roots = action(console, "list-roots")["Roots"]
    assert roots and roots[0]["Id"].startswith("r-")
    assert any(entry["Type"] == POLICY_TYPE for entry in roots[0]["PolicyTypes"])
    assert wire_ok(s3_endpoint, "DescribeOrganization")["Organization"]["Id"] == organization["Id"]


def test_organizational_unit_lifecycle_from_the_console(console, s3_endpoint):
    root = root_id(console)
    name = unique("ou")
    created = action(
        console,
        "create-organizational-unit",
        ParentId=root,
        Name=name,
        Tags="origin=console, team=platform",
    )["OrganizationalUnit"]
    ou_id = created["Id"]
    assert created["Name"] == name
    assert created["Arn"].startswith("arn:aws:organizations::")

    listed = action(console, "list-organizational-units-for-parent", ParentId=root)[
        "OrganizationalUnits"
    ]
    assert ou_id in [unit["Id"] for unit in listed]

    described = action(console, "describe-organizational-unit", OrganizationalUnitId=ou_id)[
        "OrganizationalUnit"
    ]
    assert described["Path"] == f"/{name}/"
    parents = action(console, "list-parents", ChildId=ou_id)["Parents"]
    assert parents[0]["Id"] == root and parents[0]["Type"] == "ROOT"

    tags = action(console, "list-tags-for-resource", ResourceId=ou_id)["Tags"]
    assert {"Key": "origin", "Value": "console"} in tags
    action(console, "untag-resource", ResourceId=ou_id, TagKeys="origin")
    tags = wire_ok(s3_endpoint, "ListTagsForResource", ResourceId=ou_id)["Tags"]
    assert "origin" not in {tag["Key"] for tag in tags}
    action(console, "tag-resource", ResourceId=ou_id, Tags="stage=test")
    tags = wire_ok(s3_endpoint, "ListTagsForResource", ResourceId=ou_id)["Tags"]
    assert {"Key": "stage", "Value": "test"} in tags

    empty = action(console, "create-organizational-unit", ParentId=root, Name=unique("drop"))[
        "OrganizationalUnit"
    ]["Id"]
    action(console, "delete-organizational-unit", OrganizationalUnitId=empty)
    listed = action(console, "list-organizational-units-for-parent", ParentId=root)[
        "OrganizationalUnits"
    ]
    assert empty not in [unit["Id"] for unit in listed]


def test_account_from_the_console_is_read_back_on_the_wire(console, s3_endpoint):
    email = f"{unique('acct')}@example.com"
    name = unique("account")
    status = action(
        console,
        "create-account",
        Email=email,
        AccountName=name,
        RoleName="OrganizationAccountAccessRole",
        Tags="team=platform",
    )["CreateAccountStatus"]
    assert status["State"] == "SUCCEEDED"
    account_id = status["AccountId"]

    read_back = action(
        console, "describe-create-account-status", CreateAccountRequestId=status["Id"]
    )["CreateAccountStatus"]
    assert read_back["AccountId"] == account_id

    described = action(console, "describe-account", AccountId=account_id)["Account"]
    assert described["Email"] == email
    assert described["JoinedMethod"] == "CREATED"
    assert wire_ok(s3_endpoint, "DescribeAccount", AccountId=account_id)["Account"]["Name"] == name

    accounts = action(console, "list-accounts")["Accounts"]
    assert account_id in [entry["Id"] for entry in accounts]

    root = root_id(console)
    children = action(console, "list-accounts-for-parent", ParentId=root)["Accounts"]
    assert account_id in [entry["Id"] for entry in children]

    unit = ensure_ou(console, unique("move-target"))
    action(
        console,
        "move-account",
        AccountId=account_id,
        SourceParentId=root,
        DestinationParentId=unit,
    )
    parents = action(console, "list-parents", ChildId=account_id)["Parents"]
    assert parents[0]["Id"] == unit
    moved = wire_ok(s3_endpoint, "ListAccountsForParent", ParentId=unit)["Accounts"]
    assert account_id in [entry["Id"] for entry in moved]


def test_close_account_from_the_console_closes_its_own_account(console, s3_endpoint):
    email = f"{unique('closed')}@example.com"
    account_id = action(
        console, "create-account", Email=email, AccountName=unique("closing")
    )["CreateAccountStatus"]["AccountId"]
    action(console, "close-account", AccountId=account_id)
    assert wire_ok(s3_endpoint, "DescribeAccount", AccountId=account_id)["Account"][
        "Status"
    ] == "SUSPENDED"


def test_policy_lifecycle_from_the_console(console, s3_endpoint):
    name = unique("policy")
    created = action(
        console,
        "create-policy",
        Name=name,
        Description="Emuplane console sweep",
        Content=POLICY_CONTENT,
        Type=POLICY_TYPE,
        Tags="origin=console",
    )["Policy"]
    policy_id = created["PolicySummary"]["Id"]
    assert created["Content"] == POLICY_CONTENT

    described = action(console, "describe-policy", PolicyId=policy_id)["Policy"]
    assert described["PolicySummary"]["Name"] == name
    assert described["PolicySummary"]["AwsManaged"] is False

    updated = json.dumps(
        {"Version": "2012-10-17", "Statement": [{"Effect": "Deny", "Action": "s3:*", "Resource": "*"}]}
    )
    action(console, "update-policy", PolicyId=policy_id, Content=updated, Description="updated")
    described = wire_ok(s3_endpoint, "DescribePolicy", PolicyId=policy_id)["Policy"]
    assert described["Content"] == updated
    assert described["PolicySummary"]["Description"] == "updated"

    listed = action(console, "list-policies", Filter=POLICY_TYPE)["Policies"]
    assert policy_id in [policy["Id"] for policy in listed]

    unit = ensure_ou(console, unique("policy-target"))
    action(console, "attach-policy", PolicyId=policy_id, TargetId=unit)
    attached = action(
        console, "list-policies-for-target", TargetId=unit, Filter=POLICY_TYPE
    )["Policies"]
    assert policy_id in [policy["Id"] for policy in attached]
    targets = action(console, "list-targets-for-policy", PolicyId=policy_id)["Targets"]
    assert unit in [target["TargetId"] for target in targets]
    assert wire_ok(s3_endpoint, "ListTargetsForPolicy", PolicyId=policy_id)["Targets"]

    tags = action(console, "tag-resource", ResourceId=policy_id, Tags="env=console")
    assert tags == {}
    assert {"Key": "env", "Value": "console"} in action(
        console, "list-tags-for-resource", ResourceId=policy_id
    )["Tags"]
    action(console, "untag-resource", ResourceId=policy_id, TagKeys="env")
    tags = action(console, "list-tags-for-resource", ResourceId=policy_id)["Tags"]
    assert "env" not in {tag["Key"] for tag in tags}
    assert {"Key": "origin", "Value": "console"} in tags

    action(console, "detach-policy", PolicyId=policy_id, TargetId=unit)
    targets = action(console, "list-targets-for-policy", PolicyId=policy_id)["Targets"]
    assert unit not in [target["TargetId"] for target in targets]

    throwaway = action(
        console, "create-policy", Name=unique("drop"), Description="", Content=POLICY_CONTENT, Type=POLICY_TYPE
    )["Policy"]["PolicySummary"]["Id"]
    action(console, "delete-policy", PolicyId=throwaway)
    listed = action(console, "list-policies", Filter=POLICY_TYPE)["Policies"]
    assert throwaway not in [policy["Id"] for policy in listed]


def test_policy_type_enable_disable_from_the_console(console, s3_endpoint):
    root = root_id(console)
    policy_type = "BACKUP_POLICY"
    enabled_types = [
        entry["Type"] for entry in action(console, "list-roots")["Roots"][0]["PolicyTypes"]
    ]
    if policy_type not in enabled_types:
        action(console, "enable-policy-type", RootId=root, PolicyType=policy_type)
    types = wire_ok(s3_endpoint, "ListRoots")["Roots"][0]["PolicyTypes"]
    assert any(entry["Type"] == policy_type and entry["Status"] == "ENABLED" for entry in types)

    action(console, "disable-policy-type", RootId=root, PolicyType=policy_type)
    types = wire_ok(s3_endpoint, "ListRoots")["Roots"][0]["PolicyTypes"]
    assert policy_type not in {entry["Type"] for entry in types}

    if policy_type in enabled_types:
        action(console, "enable-policy-type", RootId=root, PolicyType=policy_type)


def test_attach_refuses_a_policy_type_the_root_disabled(console):
    root = root_id(console)
    name = unique("typed")
    policy_id = action(
        console,
        "create-policy",
        Name=name,
        Description="tag policy",
        Content=json.dumps({"Version": "2012-10-17", "Statement": []}),
        Type="TAG_POLICY",
    )["Policy"]["PolicySummary"]["Id"]
    payload = refused(console, "attach-policy", PolicyId=policy_id, TargetId=root)
    assert "TAG_POLICY" in payload["error"] or "not enabled" in payload["error"]
    action(console, "delete-policy", PolicyId=policy_id)


def test_console_refuses_a_missing_required_parameter(console):
    payload = refused(console, "describe-account")
    assert "AccountId" in payload["error"]
    payload = refused(console, "create-organizational-unit", Name=unique("orphan"))
    assert "ParentId" in payload["error"]


def test_every_organizations_catalogue_action_is_mapped_to_an_operation():
    from pathlib import Path

    from console import CATALOGUE

    coverage_path = Path(__file__).resolve().parents[2] / "coverage" / "organizations.json"
    with coverage_path.open(encoding="utf-8") as handle:
        coverage = json.load(handle)
    mapped = coverage["action_operations"]
    for operation in CATALOGUE["organizations"]["operations"]:
        assert operation["id"] in mapped, operation["id"]
    shown = coverage["gui"]
    for operation in coverage["covered"]:
        assert operation in shown, operation
