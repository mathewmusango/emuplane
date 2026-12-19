"""SageMaker Feature Store on the wire: all 17 advertised operations.

The control plane is JSON 1.1 with `X-Amz-Target: SageMaker.<Action>`; records use
the REST-JSON paths under `/FeatureGroup/...`, `/BatchGetRecord` and
`/BatchWriteRecord`. Both sign with the `sagemaker` credential scope. The online
store keeps the newest event time, TTLs are stored, and `DeleteRecord` supports
`SoftDelete` and `HardDelete`; the offline configuration is kept without writing to
S3. Stable names carry the read, update, tag and metadata rows, the delete test
makes its own feature group, and records use fresh identifiers per run.
"""

from __future__ import annotations

import json
import secrets
import time
from urllib.parse import urlencode

import signed
from conftest import ACCOUNT, requires

REGION = "us-east-1"
TARGET = "SageMaker."
JSON_1_1 = {"Content-Type": "application/x-amz-json-1.1"}
JSON_TYPE = {"Content-Type": "application/json"}

GROUP = "ops-sagemaker-fg"
DELETE_GROUP = "ops-sagemaker-delete-fg"

ID_FEATURE = "id"
EVENT_TIME_FEATURE = "event_time"
DEFINITIONS = [
    {"FeatureName": ID_FEATURE, "FeatureType": "Integral"},
    {"FeatureName": EVENT_TIME_FEATURE, "FeatureType": "Fractional"},
    {"FeatureName": "name", "FeatureType": "String"},
    {"FeatureName": "score", "FeatureType": "Fractional"},
]

RUN = secrets.token_hex(4)
BASE_ID = 10**12 + int(RUN, 16)


def rid(offset: int) -> str:
    return str(BASE_ID + offset)


_STATE: dict = {}


def group_payload(name: str = GROUP, definitions=None, record_id: str = ID_FEATURE,
                  event_time: str = EVENT_TIME_FEATURE) -> dict:
    return {
        "FeatureGroupName": name,
        "Description": "ops sagemaker feature group",
        "RecordIdentifierFeatureName": record_id,
        "EventTimeFeatureName": event_time,
        "FeatureDefinitions": [dict(d) for d in (definitions or DEFINITIONS)],
        "OnlineStoreConfig": {"EnableOnlineStore": True},
    }


def call(endpoint, action: str, **payload):
    headers = {"X-Amz-Target": TARGET + action, **JSON_1_1}
    return signed.request(
        endpoint, "sagemaker", ACCOUNT, REGION, "POST", "/", json.dumps(payload or {}), headers
    )


def ok(endpoint, action: str, **payload) -> dict:
    status, text = call(endpoint, action, **payload)
    assert status == 200, f"{action} answered {status}: {text[:500]}"
    return json.loads(text or "{}")


def runtime_call(endpoint, method: str, path: str, payload: dict | None = None):
    body = json.dumps(payload) if payload is not None else ""
    return signed.request(
        endpoint, "sagemaker", ACCOUNT, REGION, method, path, body, JSON_TYPE
    )


def runtime_ok(endpoint, method: str, path: str, payload: dict | None = None) -> dict:
    status, text = runtime_call(endpoint, method, path, payload)
    assert status == 200, f"{method} {path} answered {status}: {text[:500]}"
    return json.loads(text or "{}")


def ensure_group(endpoint, name: str = GROUP) -> str:
    key = f"group:{name}"
    if key not in _STATE:
        status, text = call(endpoint, "CreateFeatureGroup", **group_payload(name))
        if status == 200:
            arn = json.loads(text)["FeatureGroupArn"]
        else:
            assert "already exists" in text.lower(), (
                f"CreateFeatureGroup answered {status}: {text[:500]}"
            )
            arn = ok(endpoint, "DescribeFeatureGroup", FeatureGroupName=name)["FeatureGroupArn"]
        _STATE[key] = arn
    return _STATE[key]


def record(identifier: str, event_time: str, name: str = "alpha",
           score: str = "0.5") -> list[dict]:
    return [
        {"FeatureName": ID_FEATURE, "ValueAsString": identifier},
        {"FeatureName": EVENT_TIME_FEATURE, "ValueAsString": event_time},
        {"FeatureName": "name", "ValueAsString": name},
        {"FeatureName": "score", "ValueAsString": score},
    ]


def put(endpoint, identifier: str, event_time: str, name: str = "alpha",
        score: str = "0.5") -> dict:
    return runtime_ok(
        endpoint, "PUT", f"/FeatureGroup/{GROUP}",
        {"Record": record(identifier, event_time, name, score)},
    )


def get(endpoint, identifier: str, **query) -> dict:
    params = [("RecordIdentifierValueAsString", identifier)]
    for key, value in query.items():
        if isinstance(value, list):
            params.extend((key, item) for item in value)
        else:
            params.append((key, value))
    return runtime_ok(endpoint, "GET", f"/FeatureGroup/{GROUP}?{urlencode(params)}")


def values(answer: dict) -> dict:
    return {item["FeatureName"]: item["ValueAsString"] for item in answer.get("Record", [])}


# --- Feature groups ---------------------------------------------------------


def test_create_feature_group_answers_arn(endpoint):
    requires("sagemaker", "CreateFeatureGroup")
    arn = ensure_group(endpoint)
    assert arn.endswith(f":feature-group/{GROUP}")

    reserved = group_payload(
        "ops-sagemaker-bad-reserved",
        definitions=DEFINITIONS + [{"FeatureName": "is_deleted", "FeatureType": "String"}],
    )
    status, text = call(endpoint, "CreateFeatureGroup", **reserved)
    assert status == 400 and "ValidationException" in text, (
        f"reserved feature answered {status}: {text[:300]}"
    )

    integral = group_payload(
        "ops-sagemaker-bad-time",
        definitions=[
            {"FeatureName": ID_FEATURE, "FeatureType": "Integral"},
            {"FeatureName": EVENT_TIME_FEATURE, "FeatureType": "Integral"},
            {"FeatureName": "name", "FeatureType": "String"},
        ],
    )
    status, text = call(endpoint, "CreateFeatureGroup", **integral)
    assert status == 400 and "ValidationException" in text, (
        f"integral event time answered {status}: {text[:300]}"
    )


def test_describe_feature_group_reads_it(endpoint):
    requires("sagemaker", "DescribeFeatureGroup")
    arn = ensure_group(endpoint)
    answer = ok(endpoint, "DescribeFeatureGroup", FeatureGroupName=GROUP)
    assert answer["FeatureGroupArn"] == arn
    assert answer["FeatureGroupName"] == GROUP
    assert answer["RecordIdentifierFeatureName"] == ID_FEATURE
    assert answer["EventTimeFeatureName"] == EVENT_TIME_FEATURE
    assert answer["FeatureGroupStatus"] in ("Creating", "Created")
    names = {d["FeatureName"] for d in answer["FeatureDefinitions"]}
    assert {ID_FEATURE, EVENT_TIME_FEATURE, "name", "score"} <= names
    assert answer["OnlineStoreConfig"]["EnableOnlineStore"] is True


def test_list_feature_groups_lists_it(endpoint):
    requires("sagemaker", "ListFeatureGroups")
    ensure_group(endpoint)
    answer = ok(endpoint, "ListFeatureGroups", NameContains=GROUP)
    names = {item["FeatureGroupName"] for item in answer["FeatureGroupSummaries"]}
    assert GROUP in names


def test_update_feature_group_adds_feature(endpoint):
    requires("sagemaker", "UpdateFeatureGroup")
    arn = ensure_group(endpoint)
    described = ok(endpoint, "DescribeFeatureGroup", FeatureGroupName=GROUP)
    existing = {d["FeatureName"] for d in described["FeatureDefinitions"]}
    additions = [] if "tier" in existing else [{"FeatureName": "tier", "FeatureType": "String"}]
    answer = ok(
        endpoint,
        "UpdateFeatureGroup",
        FeatureGroupName=GROUP,
        FeatureAdditions=additions,
        ThroughputConfig={"ThroughputMode": "OnDemand"},
    )
    assert answer["FeatureGroupArn"] == arn
    answer = ok(endpoint, "DescribeFeatureGroup", FeatureGroupName=GROUP)
    assert "tier" in {d["FeatureName"] for d in answer["FeatureDefinitions"]}
    assert answer.get("LastUpdateStatus", {}).get("Status") == "Successful"


def test_describe_feature_metadata_reads_it(endpoint):
    requires("sagemaker", "DescribeFeatureMetadata")
    ensure_group(endpoint)
    answer = ok(endpoint, "DescribeFeatureMetadata", FeatureGroupName=GROUP, FeatureName="name")
    assert answer["FeatureGroupName"] == GROUP
    assert answer["FeatureName"] == "name"
    assert answer["FeatureType"] == "String"
    assert "CreationTime" in answer
    assert isinstance(answer["Parameters"], list)


def test_update_feature_metadata_updates_it(endpoint):
    requires("sagemaker", "UpdateFeatureMetadata")
    ensure_group(endpoint)
    ok(
        endpoint,
        "UpdateFeatureMetadata",
        FeatureGroupName=GROUP,
        FeatureName="name",
        Description="ops feature description",
        ParameterAdditions=[{"Key": "unit", "Value": "none"}],
    )
    answer = ok(endpoint, "DescribeFeatureMetadata", FeatureGroupName=GROUP, FeatureName="name")
    assert answer["Description"] == "ops feature description"
    params = {p["Key"]: p["Value"] for p in answer["Parameters"]}
    assert params.get("unit") == "none"
    ok(
        endpoint,
        "UpdateFeatureMetadata",
        FeatureGroupName=GROUP,
        FeatureName="name",
        ParameterRemovals=["unit"],
    )
    answer = ok(endpoint, "DescribeFeatureMetadata", FeatureGroupName=GROUP, FeatureName="name")
    assert "unit" not in {p["Key"] for p in answer["Parameters"]}


def test_delete_feature_group_removes_it(endpoint):
    requires("sagemaker", "DeleteFeatureGroup")
    status, _text = call(endpoint, "DescribeFeatureGroup", FeatureGroupName=DELETE_GROUP)
    if status != 200:
        ok(endpoint, "CreateFeatureGroup", **group_payload(DELETE_GROUP))
    deadline = time.time() + 5
    while time.time() < deadline:
        status, text = call(endpoint, "DescribeFeatureGroup", FeatureGroupName=DELETE_GROUP)
        assert status == 200, f"DescribeFeatureGroup answered {status}: {text[:300]}"
        if json.loads(text)["FeatureGroupStatus"] == "Created":
            break
        time.sleep(0.05)
    else:
        raise AssertionError("feature group stayed Creating")
    assert ok(endpoint, "DeleteFeatureGroup", FeatureGroupName=DELETE_GROUP) == {}
    status, text = call(endpoint, "DescribeFeatureGroup", FeatureGroupName=DELETE_GROUP)
    assert status == 400 and "ResourceNotFound" in text, (
        f"deleted feature group answered {status}: {text[:300]}"
    )


# --- Tags -------------------------------------------------------------------


def test_add_tags_adds_tags(endpoint):
    requires("sagemaker", "AddTags")
    arn = ensure_group(endpoint)
    answer = ok(endpoint, "AddTags", ResourceArn=arn, Tags=[{"Key": "ops", "Value": "sagemaker"}])
    assert {"Key": "ops", "Value": "sagemaker"} in answer["Tags"]


def test_list_tags_reads_them(endpoint):
    requires("sagemaker", "ListTags")
    arn = ensure_group(endpoint)
    ok(endpoint, "AddTags", ResourceArn=arn, Tags=[{"Key": "ops", "Value": "sagemaker"}])
    answer = ok(endpoint, "ListTags", ResourceArn=arn)
    tags = {t["Key"]: t["Value"] for t in answer["Tags"]}
    assert tags.get("ops") == "sagemaker"


def test_delete_tags_removes_them(endpoint):
    requires("sagemaker", "DeleteTags")
    arn = ensure_group(endpoint)
    ok(endpoint, "AddTags", ResourceArn=arn, Tags=[{"Key": "ops-remove", "Value": "sagemaker"}])
    assert ok(endpoint, "DeleteTags", ResourceArn=arn, TagKeys=["ops-remove"]) == {}
    answer = ok(endpoint, "ListTags", ResourceArn=arn)
    assert "ops-remove" not in {t["Key"] for t in answer["Tags"]}


# --- Records ----------------------------------------------------------------


def test_put_record_stores_it(endpoint):
    requires("sagemaker", "PutRecord")
    ensure_group(endpoint)
    identifier = rid(1)
    assert put(endpoint, identifier, "100.0", name="first") == {}
    assert values(get(endpoint, identifier)) == {
        ID_FEATURE: identifier,
        EVENT_TIME_FEATURE: "100.0",
        "name": "first",
        "score": "0.5",
    }


def test_get_record_reads_it(endpoint):
    requires("sagemaker", "GetRecord")
    ensure_group(endpoint)
    identifier = rid(2)
    put(endpoint, identifier, "100.0", name="second", score="0.75")
    answer = get(endpoint, identifier, FeatureName=["name", "score"])
    assert values(answer) == {"name": "second", "score": "0.75"}
    assert answer["ExpiresAt"] is None


def test_list_records_lists_identifiers(endpoint):
    requires("sagemaker", "ListRecords")
    ensure_group(endpoint)
    first, second = rid(3), rid(4)
    put(endpoint, first, "100.0", name="one")
    put(endpoint, second, "100.0", name="two")
    answer = runtime_ok(
        endpoint, "POST", f"/FeatureGroup/{GROUP}/ListRecords", {"MaxResults": 100}
    )
    assert {first, second} <= set(answer["RecordIdentifiers"])


def test_newest_event_time_wins(endpoint):
    requires("sagemaker", "PutRecord")
    ensure_group(endpoint)
    identifier = rid(5)
    put(endpoint, identifier, "200.0", name="newest")
    put(endpoint, identifier, "100.0", name="older")
    answer = get(endpoint, identifier, FeatureName=["name", EVENT_TIME_FEATURE])
    assert values(answer) == {"name": "newest", EVENT_TIME_FEATURE: "200.0"}


def test_update_record_updates_features(endpoint):
    requires("sagemaker", "UpdateRecord")
    ensure_group(endpoint)
    identifier = rid(6)
    put(endpoint, identifier, "100.0", name="before", score="0.1")
    assert runtime_ok(
        endpoint,
        "POST",
        f"/FeatureGroup/{GROUP}/Record",
        {
            "RecordIdentifierValueAsString": identifier,
            "Features": [
                {"FeatureName": "name", "ValueAsString": "after"},
                {"FeatureName": EVENT_TIME_FEATURE, "ValueAsString": "150.0"},
            ],
        },
    ) == {}
    assert values(get(endpoint, identifier)) == {
        ID_FEATURE: identifier,
        EVENT_TIME_FEATURE: "150.0",
        "name": "after",
        "score": "0.1",
    }


def test_delete_record_soft_and_hard(endpoint):
    requires("sagemaker", "DeleteRecord")
    ensure_group(endpoint)
    soft, hard = rid(7), rid(8)
    put(endpoint, soft, "50.0", name="soft")
    assert values(get(endpoint, soft))["name"] == "soft"
    query = urlencode(
        [
            ("RecordIdentifierValueAsString", soft),
            ("EventTime", "60.0"),
            ("DeletionMode", "SoftDelete"),
        ]
    )
    runtime_ok(endpoint, "DELETE", f"/FeatureGroup/{GROUP}?{query}")
    assert get(endpoint, soft) == {}
    listed = runtime_ok(
        endpoint,
        "POST",
        f"/FeatureGroup/{GROUP}/ListRecords",
        {"IncludeSoftDeletedRecords": True},
    )
    assert soft in listed["RecordIdentifiers"]

    put(endpoint, hard, "50.0", name="hard")
    query = urlencode(
        [
            ("RecordIdentifierValueAsString", hard),
            ("EventTime", "60.0"),
            ("DeletionMode", "HardDelete"),
        ]
    )
    runtime_ok(endpoint, "DELETE", f"/FeatureGroup/{GROUP}?{query}")
    assert get(endpoint, hard) == {}
    listed = runtime_ok(
        endpoint,
        "POST",
        f"/FeatureGroup/{GROUP}/ListRecords",
        {"IncludeSoftDeletedRecords": True},
    )
    assert hard not in listed["RecordIdentifiers"]


def test_batch_write_record_writes_entries(endpoint):
    requires("sagemaker", "BatchWriteRecord")
    ensure_group(endpoint)
    first, second = rid(9), rid(10)
    answer = runtime_ok(
        endpoint,
        "POST",
        "/BatchWriteRecord",
        {
            "Entries": [
                {"FeatureGroupName": GROUP, "Record": record(first, "100.0", name="batch-one")},
                {"FeatureGroupName": GROUP, "Record": record(second, "100.0", name="batch-two")},
            ]
        },
    )
    assert answer["Errors"] == []
    assert answer["UnprocessedEntries"] == []
    assert values(get(endpoint, first))["name"] == "batch-one"
    assert values(get(endpoint, second))["name"] == "batch-two"


def test_batch_get_record_reads_identifiers(endpoint):
    requires("sagemaker", "BatchGetRecord")
    ensure_group(endpoint)
    first, second = rid(11), rid(12)
    put(endpoint, first, "100.0", name="lookup-one")
    put(endpoint, second, "100.0", name="lookup-two")
    answer = runtime_ok(
        endpoint,
        "POST",
        "/BatchGetRecord",
        {
            "Identifiers": [
                {
                    "FeatureGroupName": GROUP,
                    "RecordIdentifiersValueAsString": [first, second, rid(999)],
                    "FeatureNames": ["name"],
                }
            ]
        },
    )
    assert answer["Errors"] == []
    assert answer["UnprocessedIdentifiers"] == []
    found = {
        item["RecordIdentifierValueAsString"]: values(item) for item in answer["Records"]
    }
    assert found[first] == {"name": "lookup-one"}
    assert found[second] == {"name": "lookup-two"}
    assert rid(999) not in found
