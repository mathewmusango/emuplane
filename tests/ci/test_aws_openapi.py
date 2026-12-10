"""The emulated AWS spec is generated from the coverage ledger, so it cannot drift."""

from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "docs"))

import aws_openapi  # noqa: E402


def test_the_path_is_namespaced_by_service_and_slugged():
    assert aws_openapi.path("s3", "ListBuckets") == "/s3/list-buckets"
    assert aws_openapi.path("dynamodb", "PutItem") == "/dynamodb/put-item"


def test_the_method_is_derived_from_the_operation_name():
    assert aws_openapi.method("ListBuckets") == "get"
    assert aws_openapi.method("HeadBucket") == "head"
    assert aws_openapi.method("PutObject") == "put"
    assert aws_openapi.method("DeleteBucket") == "delete"
    assert aws_openapi.method("CreateBucket") == "post"


def test_an_excluded_entry_is_not_an_operation():
    spec = {
        "service": "AppSync",
        "exclude": ["HTTP Publish"],
        "covered": {"CreateGraphQLApi": "test", "HTTP Publish": "not callable"},
    }
    assert aws_openapi.advertised(spec) == ["CreateGraphQLApi"]


def test_every_advertised_operation_appears():
    document = json.loads(aws_openapi.render())
    summaries = {
        operation["summary"]
        for entry in document["paths"].values()
        for operation in entry.values()
    }
    for service, spec in aws_openapi.ledger():
        for operation in aws_openapi.advertised(spec):
            assert f"{spec['service']} {operation}" in summaries, (service, operation)


def test_the_checked_in_document_is_current():
    assert aws_openapi.SPEC.read_text(encoding="utf-8") == aws_openapi.render()


def test_the_document_has_paths_and_a_known_operation():
    document = json.loads(aws_openapi.render())
    assert document["openapi"] == "3.0.3"
    assert document["paths"]
    assert document["paths"]["/s3/list-buckets"]["get"]["summary"] == "S3 ListBuckets"
