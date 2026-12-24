"""Public data-plane requests through the gateway, and the URLs it hands back."""

from __future__ import annotations

import http.client
import importlib
import json
import sys

from conftest import ACCOUNT

BASE = "http://gateway.test"


def _gateway_module():
    # The control fixture rebuilds `gateway` against the stand-in endpoint, so read it fresh.
    if "gateway" in sys.modules:
        return sys.modules["gateway"]
    return importlib.import_module("gateway")


def _request(host, gateway, method, path, headers=None, body=b""):
    name, _, port = gateway.partition(":")
    sent = {"Host": host}
    sent.update(headers or {})
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    try:
        connection.request(method, path, body=body or None, headers=sent)
        response = connection.getresponse()
        return response.status, dict(response.getheaders()), response.read()
    finally:
        connection.close()


def _signed(service, account=ACCOUNT, region="us-east-1"):
    return {
        "Authorization": (
            f"AWS4-HMAC-SHA256 Credential={account}/20261116/{region}/{service}"
            "/aws4_request, SignedHeaders=host, Signature=test"
        ),
        "x-amz-date": "20261116T120000Z",
    }


def _upstream(monkeypatch, status=200, payload=b"", content_type="application/json"):
    calls = []

    def fake(node, method, path, headers, body):
        calls.append({"node": node, "method": method, "path": path, "headers": headers, "body": body})
        return status, [("Content-Type", content_type)], payload

    monkeypatch.setattr(_gateway_module(), "proxy", fake)
    return calls


def _rewritten(monkeypatch, gateway, service, method, path, payload, content_type="application/json"):
    _upstream(monkeypatch, payload=payload, content_type=content_type)
    status, _headers, body = _request(
        "gateway.test", gateway, method, path, headers=_signed(service), body=b"{}"
    )
    assert status == 200, body
    return body


def test_public_data_plane_shapes_are_recognised(control):
    cases = [
        ("/_emuplane/execute-api/abc123/prod/orders", "gateway.test", "execute-api", None),
        ("/_emuplane/lambda-url/abcdef/orders", "gateway.test", "lambda", None),
        ("/_emuplane/lambda-web/abcdef/tasks", "gateway.test", "lambda", None),
        ("/_emuplane/appsync/abc123/graphql", "gateway.test", "appsync", None),
        ("/_emuplane/alb/app-lb/orders", "gateway.test", "elasticloadbalancing", None),
        ("/_emuplane/cloudfront/d123/index.html", "gateway.test", "cloudfront", None),
        ("/_emuplane/aoss/coll1/us-east-1/_search", "gateway.test", "aoss", "us-east-1"),
        ("/_aws/execute-api/abc123/prod/orders", "gateway.test", "execute-api", None),
        ("/restapis/abc123/prod/_user_request_/orders", "gateway.test", "execute-api", None),
        ("/_aws/lambda-url/abcdef/orders", "gateway.test", "lambda", None),
        ("/v1/apis/abc123/graphql", "gateway.test", "appsync", None),
        ("/_alb/app-lb/orders", "gateway.test", "elasticloadbalancing", None),
        ("/prod/orders", "abcdef12.execute-api.us-east-1.emuplane.example.com", "execute-api", "us-east-1"),
        ("/orders", "abc.lambda-url.us-east-1.emuplane.example.com", "lambda", "us-east-1"),
        ("/graphql", "abc.appsync-api.us-east-1.emuplane.example.com", "appsync", "us-east-1"),
        ("/index.html", "d123.cloudfront.emuplane.example.com", "cloudfront", None),
        ("/_search", "coll1.us-east-1.aoss.emuplane.example.com", "aoss", "us-east-1"),
        ("/orders", "app-lb-1234.us-east-1.elb.amazonaws.com", "elasticloadbalancing", "us-east-1"),
    ]
    for path, host, service, region in cases:
        found = _gateway_module().public_data_plane(path, host)
        assert found is not None, (path, host)
        assert found["service"] == service, (path, host, found)
        assert found["region"] == region, (path, host, found)


def test_management_requests_are_not_public_data_plane(control):
    for path, host in [
        ("/", "gateway.test"),
        ("/2015-03-31/functions/", "gateway.test"),
        ("/v1/apis/abc123", "gateway.test"),
        ("/v1/apis/abc123/datasources", "gateway.test"),
        ("/_emuplane/traffic", "gateway.test"),
        ("/_emuplane/console", "gateway.test"),
        ("/111111111111/orders", "gateway.test"),
        ("/", "sqs.us-east-1.amazonaws.com"),
    ]:
        assert _gateway_module().public_data_plane(path, host) is None, (path, host)


def test_an_unsigned_function_url_passes_the_sigv4_gate(monkeypatch, gateway):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    calls = _upstream(monkeypatch, payload=b'{"ok":true}')
    status, _headers, body = _request(
        "emuplane.example.com", gateway, "GET", "/_emuplane/lambda-url/abc123/orders/42"
    )
    assert status == 200, body
    assert calls[0]["path"] == "/_aws/lambda-url/abc123/orders/42"
    assert calls[0]["headers"]["Host"] == "emuplane.example.com"


def test_the_emulator_path_aliases_still_reach_the_emulator(monkeypatch, gateway):
    calls = _upstream(monkeypatch, payload=b'{"ok":true}')
    for path, forwarded in [
        ("/_aws/lambda-url/abc123/orders/42", "/_aws/lambda-url/abc123/orders/42"),
        ("/_emuplane/execute-api/abc123/prod/orders?q=1", "/_aws/execute-api/abc123/prod/orders?q=1"),
        ("/_emuplane/appsync/abc123/graphql", "/v1/apis/abc123/graphql"),
        ("/_emuplane/alb/app-lb/orders", "/_alb/app-lb/orders"),
    ]:
        status, _headers, body = _request("emuplane.example.com", gateway, "GET", path)
        assert status == 200, (path, body)
        assert calls[-1]["path"] == forwarded


def test_an_unsigned_execute_api_call_passes_the_sigv4_gate(monkeypatch, gateway):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    calls = _upstream(monkeypatch, payload=b'{"ok":true}')
    status, _headers, _body = _request(
        "emuplane.example.com", gateway, "GET", "/_emuplane/execute-api/abc123/prod/orders"
    )
    assert status == 200
    assert calls[0]["path"] == "/_aws/execute-api/abc123/prod/orders"


def test_an_unsigned_host_shaped_request_passes_the_sigv4_gate(monkeypatch, gateway):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    calls = _upstream(monkeypatch, payload=b"[]")
    host = "abcdef12.execute-api.us-east-1.emuplane.example.com"
    status, _headers, _body = _request(host, gateway, "GET", "/prod/orders")
    assert status == 200
    assert calls[0]["path"] == "/prod/orders"
    assert calls[0]["headers"]["Host"] == host


def test_an_unsigned_management_call_is_still_refused(monkeypatch, gateway):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    calls = _upstream(monkeypatch)
    status, _headers, body = _request(
        "emuplane.example.com", gateway, "GET", "/2015-03-31/functions/"
    )
    assert status == 403
    assert b"AccessDenied" in body
    assert calls == []


def test_an_unknown_key_on_a_public_path_is_still_refused(monkeypatch, gateway):
    monkeypatch.setenv("EP_GATEWAY_AUTH", "on")
    calls = _upstream(monkeypatch)
    status, _headers, body = _request(
        "emuplane.example.com",
        gateway,
        "GET",
        "/_aws/lambda-url/abc123/orders",
        headers=_signed("lambda", account="AKIUNKNOWNKEY"),
    )
    assert status == 403
    assert b"InvalidAccessKeyId" in body
    assert calls == []


def test_cloudfront_viewer_path_maps_to_the_distribution_host(monkeypatch, gateway):
    calls = _upstream(monkeypatch, payload=b"hello", content_type="text/plain")
    status, _headers, body = _request(
        "emuplane.example.com", gateway, "GET", "/_emuplane/cloudfront/d123/assets/app.js?v=1"
    )
    assert status == 200
    assert body == b"hello"
    assert calls[0]["path"] == "/assets/app.js?v=1"
    assert calls[0]["headers"]["Host"] == "d123.cloudfront.net"


def test_aoss_path_maps_to_the_collection_host(monkeypatch, gateway):
    calls = _upstream(monkeypatch, payload=b"{}")
    status, _headers, _body = _request(
        "emuplane.example.com", gateway, "GET", "/_emuplane/aoss/coll1/us-east-1/_search?q=1"
    )
    assert status == 200
    assert calls[0]["path"] == "/_search?q=1"
    assert calls[0]["headers"]["Host"].startswith("coll1.us-east-1.aoss.")


def test_the_gateway_address_falls_back_to_the_request_host(monkeypatch, gateway):
    monkeypatch.setattr(_gateway_module(), "GATEWAY_URL", "")
    _upstream(monkeypatch, payload=b"<ListQueuesResponse><ListQueuesResult><QueueUrl>http://ministack:4566/111111111111/orders</QueueUrl></ListQueuesResult></ListQueuesResponse>", content_type="application/xml")
    status, _headers, body = _request(
        "gateway.test", gateway, "POST", "/", headers=_signed("sqs"), body=b"{}"
    )
    assert status == 200
    assert b"<QueueUrl>http://gateway.test/111111111111/orders</QueueUrl>" in body


def test_sqs_queue_urls_are_rewritten_in_xml_and_json(monkeypatch, gateway):
    xml = (
        b"<ListQueuesResponse><ListQueuesResult>"
        b"<QueueUrl>http://ministack:4566/111111111111/orders</QueueUrl>"
        b"<QueueUrl>http://ministack:4566/111111111111/events</QueueUrl>"
        b"</ListQueuesResult></ListQueuesResponse>"
    )
    body = _rewritten(monkeypatch, gateway, "sqs", "POST", "/", xml, "application/xml")
    assert b"<QueueUrl>http://gateway.test/111111111111/orders</QueueUrl>" in body
    assert b"<QueueUrl>http://gateway.test/111111111111/events</QueueUrl>" in body

    payload = json.dumps(
        {
            "QueueUrl": "http://ministack:4566/111111111111/orders",
            "QueueUrls": ["http://ministack:4566/111111111111/orders"],
        }
    ).encode()
    data = json.loads(_rewritten(monkeypatch, gateway, "sqs", "POST", "/", payload))
    assert data["QueueUrl"] == f"{BASE}/111111111111/orders"
    assert data["QueueUrls"] == [f"{BASE}/111111111111/orders"]


def test_ecr_urls_are_rewritten_to_the_path_addressed_registry(monkeypatch, gateway):
    payload = json.dumps(
        {
            "repositories": [
                {
                    "repositoryUri": "111111111111.dkr.ecr.us-east-1.amazonaws.com/team/api",
                }
            ],
            "authorizationData": [
                {"proxyEndpoint": "https://111111111111.dkr.ecr.us-east-1.amazonaws.com"}
            ],
            "downloadUrl": "https://111111111111.dkr.ecr.us-east-1.amazonaws.com/v2/team/api/blobs/sha256:abc",
        }
    ).encode()
    data = json.loads(_rewritten(monkeypatch, gateway, "ecr", "POST", "/", payload))
    assert data["repositories"][0]["repositoryUri"] == "gateway.test/111111111111/us-east-1/team/api"
    assert data["authorizationData"][0]["proxyEndpoint"] == BASE
    assert data["downloadUrl"] == f"{BASE}/v2/111111111111/us-east-1/team/api/blobs/sha256:abc"


def test_api_gateway_lambda_and_appsync_urls_are_rewritten(monkeypatch, gateway):
    api = json.dumps(
        {"apiId": "abcdef12", "apiEndpoint": "https://abcdef12.execute-api.ministack:4566"}
    ).encode()
    data = json.loads(_rewritten(monkeypatch, gateway, "apigateway", "GET", "/v2/apis", api))
    assert data["apiEndpoint"] == f"{BASE}/_emuplane/execute-api/abcdef12"

    function = json.dumps(
        {
            "FunctionUrl": "https://abc123.lambda-url.us-east-1.on.aws/",
            "FunctionArn": "arn:aws:lambda:us-east-1:111111111111:function:orders",
        }
    ).encode()
    data = json.loads(_rewritten(monkeypatch, gateway, "lambda", "GET", "/2015-03-31/functions", function))
    assert data["FunctionUrl"] == f"{BASE}/_emuplane/lambda-url/abc123/"
    assert data["FunctionArn"] == "arn:aws:lambda:us-east-1:111111111111:function:orders"

    appsync = json.dumps(
        {
            "apiId": "abc123",
            "uris": {
                "GRAPHQL": "https://abc123.appsync-api.us-east-1.amazonaws.com/graphql",
                "REALTIME": "wss://abc123.appsync-realtime-api.us-east-1.amazonaws.com/graphql",
            },
        }
    ).encode()
    data = json.loads(_rewritten(monkeypatch, gateway, "appsync", "GET", "/v1/apis/abc123", appsync))
    assert data["uris"]["GRAPHQL"] == f"{BASE}/_emuplane/appsync/abc123/graphql"
    assert data["uris"]["REALTIME"].startswith("wss://abc123.appsync-realtime-api.")


def test_aoss_endpoints_are_rewritten_to_the_gateway_path(monkeypatch, gateway):
    payload = json.dumps(
        {
            "collectionDetail": {
                "collectionEndpoint": "https://coll1.us-east-1.aoss.ministack:4566",
                "dashboardEndpoint": "https://coll1.us-east-1.aoss.ministack:4566/_dashboards",
            }
        }
    ).encode()
    data = json.loads(_rewritten(monkeypatch, gateway, "aoss", "POST", "/", payload))
    endpoint = f"{BASE}/_emuplane/aoss/coll1/us-east-1"
    assert data["collectionDetail"]["collectionEndpoint"] == endpoint
    assert data["collectionDetail"]["dashboardEndpoint"] == f"{endpoint}/_dashboards"


def test_alb_dns_names_are_rewritten_with_their_load_balancer_name(monkeypatch, gateway):
    payload = (
        b"<DescribeLoadBalancersResponse><DescribeLoadBalancersResult><LoadBalancers>"
        b"<member><LoadBalancerArn>arn:aws:elasticloadbalancing:us-east-1:111111111111:"
        b"loadbalancer/app/app-lb/1234</LoadBalancerArn>"
        b"<LoadBalancerName>app-lb</LoadBalancerName>"
        b"<DNSName>app-lb-1234.us-east-1.elb.amazonaws.com</DNSName>"
        b"<AvailabilityZones><member><ZoneName>us-east-1a</ZoneName></member></AvailabilityZones>"
        b"</member></LoadBalancers></DescribeLoadBalancersResult></DescribeLoadBalancersResponse>"
    )
    body = _rewritten(
        monkeypatch, gateway, "elasticloadbalancing", "POST", "/", payload, "application/xml"
    )
    assert b"<DNSName>gateway.test/_emuplane/alb/app-lb</DNSName>" in body
    assert b"<LoadBalancerName>app-lb</LoadBalancerName>" in body
