"""The CloudFront console actions: every one is tested from `/api/exec` and a signed client.

The console's surface is `/api/exec`; the wire surface is the emulator's REST/XML API
under the `cloudfront` scope. A write made from the console is proven by a signed read
and the other way round.
"""

from __future__ import annotations

import base64
import secrets
from urllib.parse import urlencode
from xml.etree import ElementTree as ET

import signed
from conftest import ACCOUNT, api

REGION = "us-east-1"
RUN = secrets.token_hex(4)
_STATE: dict = {}
_FUNCTION_CODE = b"function handler(event) { return event.request; }\n"


def call(endpoint, method, path, body=b"", query=None, headers=None):
    if query:
        path = f"{path}?{urlencode(query)}"
    if isinstance(body, str):
        body = body.encode()
    return signed.request_bytes(
        endpoint, "cloudfront", ACCOUNT, REGION, method, path, body, headers
    )


def wire(endpoint, method, path, body=b"", query=None, headers=None, statuses=(200, 201, 204)):
    status, response_headers, payload = call(endpoint, method, path, body, query, headers)
    assert status in statuses, f"{method} {path} answered {status}: {payload[:400]!r}"
    return status, payload.decode(errors="replace"), response_headers


def status_of(endpoint, method, path, body=b"", query=None, headers=None):
    return call(endpoint, method, path, body, query, headers)


def etag_of(headers: dict) -> str:
    for key, value in headers.items():
        if key.lower() == "etag":
            return value.strip('"')
    return ""


def child_text(element, tag: str) -> str:
    if element is None:
        return ""
    for item in element:
        if item.tag.split("}")[-1] == tag:
            return item.text or ""
    return ""


def exec_action(console, operation: str, **params):
    return api(
        console,
        "POST",
        "/api/exec",
        {
            "account": ACCOUNT,
            "region": REGION,
            "service": "cloudfront",
            "operation": operation,
            "params": params,
        },
    )


def console_action(console, operation: str, **params) -> str:
    status, payload = exec_action(console, operation, **params)
    assert status == 200, payload
    assert payload["ok"], payload
    return payload["body"]


def console_refused(console, operation: str, **params):
    status, payload = exec_action(console, operation, **params)
    assert status == 400, payload
    assert not payload["ok"], payload
    return payload


def distribution_config(
    caller_reference: str,
    comment: str = "console distribution",
    enabled: bool = True,
) -> str:
    return f"""<DistributionConfig>
  <CallerReference>{caller_reference}</CallerReference>
  <Comment>{comment}</Comment>
  <Enabled>{"true" if enabled else "false"}</Enabled>
  <Origins>
    <Quantity>1</Quantity>
    <Items>
      <Origin>
        <Id>console-origin</Id>
        <DomainName>origin.console.example.com</DomainName>
        <CustomOriginConfig>
          <HTTPPort>80</HTTPPort>
          <HTTPSPort>443</HTTPSPort>
          <OriginProtocolPolicy>https-only</OriginProtocolPolicy>
        </CustomOriginConfig>
      </Origin>
    </Items>
  </Origins>
  <DefaultCacheBehavior>
    <TargetOriginId>console-origin</TargetOriginId>
    <ViewerProtocolPolicy>redirect-to-https</ViewerProtocolPolicy>
  </DefaultCacheBehavior>
</DistributionConfig>"""


def create_distribution(endpoint, caller_reference: str, enabled: bool = True, comment: str = "console distribution"):
    _status, text, _headers = wire(
        endpoint,
        "POST",
        "/2020-05-31/distribution",
        distribution_config(caller_reference, comment=comment, enabled=enabled),
    )
    return child_text(ET.fromstring(text), "Id")


def ensure_distribution(console, endpoint):
    if "distribution" not in _STATE:
        dist_id = create_distribution(endpoint, f"console-cf-stable-{RUN}")
        console_action(console, "get-distribution", Id=dist_id)
        _STATE["distribution"] = dist_id
    return _STATE["distribution"]


def oac_body(name: str, description: str = "console oac") -> str:
    return f"""<OriginAccessControlConfig>
  <Name>{name}</Name>
  <Description>{description}</Description>
  <OriginAccessControlOriginType>s3</OriginAccessControlOriginType>
  <SigningBehavior>always</SigningBehavior>
  <SigningProtocol>sigv4</SigningProtocol>
</OriginAccessControlConfig>"""


def orp_body(name: str) -> str:
    return f"""<OriginRequestPolicyConfig>
  <Name>{name}</Name>
  <Comment>console origin request policy</Comment>
  <HeadersConfig><HeaderBehavior>none</HeaderBehavior></HeadersConfig>
  <CookiesConfig><CookieBehavior>none</CookieBehavior></CookiesConfig>
  <QueryStringsConfig><QueryStringBehavior>none</QueryStringBehavior></QueryStringsConfig>
</OriginRequestPolicyConfig>"""


def rhp_body(name: str) -> str:
    return f"""<ResponseHeadersPolicyConfig>
  <Name>{name}</Name>
  <Comment>console response headers policy</Comment>
  <SecurityHeadersConfig>
    <ContentTypeOptions><Override>true</Override></ContentTypeOptions>
    <FrameOptions><FrameOption>DENY</FrameOption><Override>true</Override></FrameOptions>
  </SecurityHeadersConfig>
</ResponseHeadersPolicyConfig>"""


def cache_policy_body(name: str, comment: str = "console cache policy") -> str:
    return f"""<CachePolicyConfig>
  <Name>{name}</Name>
  <Comment>{comment}</Comment>
  <MinTTL>60</MinTTL>
  <DefaultTTL>300</DefaultTTL>
  <MaxTTL>3600</MaxTTL>
  <ParametersInCacheKeyAndForwardedToOrigin>
    <EnableAcceptEncodingGzip>true</EnableAcceptEncodingGzip>
    <EnableAcceptEncodingBrotli>false</EnableAcceptEncodingBrotli>
    <HeadersConfig><HeaderBehavior>none</HeaderBehavior><Headers><Quantity>0</Quantity></Headers></HeadersConfig>
    <CookiesConfig><CookieBehavior>none</CookieBehavior><Cookies><Quantity>0</Quantity></Cookies></CookiesConfig>
    <QueryStringsConfig><QueryStringBehavior>whitelist</QueryStringBehavior><QueryStrings><Quantity>1</Quantity><Items><Name>q</Name></Items></QueryStrings></QueryStringsConfig>
  </ParametersInCacheKeyAndForwardedToOrigin>
</CachePolicyConfig>"""


def function_body(name: str, comment: str = "console function") -> str:
    code = base64.b64encode(_FUNCTION_CODE).decode()
    return f"""<Function>
  <Name>{name}</Name>
  <FunctionConfig><Comment>{comment}</Comment><Runtime>cloudfront-js-2.0</Runtime></FunctionConfig>
  <FunctionCode>{code}</FunctionCode>
</Function>"""


def test_distributions_read_and_update_on_both_surfaces(console, s3_endpoint):
    dist_id = create_distribution(s3_endpoint, f"console-cf-read-{RUN}", comment="signed description")
    listed = console_action(console, "list-distributions")
    ids = {
        child_text(item, "Id")
        for item in ET.fromstring(listed).iter()
        if item.tag.split("}")[-1] == "DistributionSummary"
    }
    assert dist_id in ids

    detail = ET.fromstring(console_action(console, "get-distribution", Id=dist_id))
    assert child_text(detail, "Id") == dist_id
    assert child_text(detail, "DomainName")

    config = ET.fromstring(console_action(console, "get-distribution-config", Id=dist_id))
    assert child_text(config, "Comment") == "signed description"

    updated = console_action(console, "update-distribution", Id=dist_id, Enabled="false", Comment="console description")
    assert updated
    _status, text, _headers = wire(s3_endpoint, "GET", f"/2020-05-31/distribution/{dist_id}/config")
    signed_config = ET.fromstring(text)
    assert child_text(signed_config, "Enabled") == "false"
    assert child_text(signed_config, "Comment") == "console description"

    # A signed update is visible to the console too.
    _status, _text, headers = wire(s3_endpoint, "GET", f"/2020-05-31/distribution/{dist_id}")
    wire(
        s3_endpoint,
        "PUT",
        f"/2020-05-31/distribution/{dist_id}/config",
        distribution_config(f"console-cf-read-{RUN}", comment="signed again", enabled=False),
        headers={"If-Match": etag_of(headers)},
    )
    reread = ET.fromstring(console_action(console, "get-distribution-config", Id=dist_id))
    assert child_text(reread, "Comment") == "signed again"


def test_delete_distribution_on_both_surfaces(console, s3_endpoint):
    dist_id = create_distribution(s3_endpoint, f"console-cf-delete-{RUN}", enabled=True)
    refused = console_refused(console, "delete-distribution", Id=dist_id)
    assert refused["error"]
    assert status_of(s3_endpoint, "GET", f"/2020-05-31/distribution/{dist_id}")[0] == 200

    console_action(console, "update-distribution", Id=dist_id, Enabled="false")
    console_action(console, "delete-distribution", Id=dist_id)
    assert status_of(s3_endpoint, "GET", f"/2020-05-31/distribution/{dist_id}")[0] == 404


def test_invalidations_on_both_surfaces(console, s3_endpoint):
    dist_id = ensure_distribution(console, s3_endpoint)
    created = console_action(
        console,
        "create-invalidation",
        DistributionId=dist_id,
        Paths=f"/console-{RUN}/index.html\n/console-{RUN}/images/*",
        CallerReference=f"console-inv-{RUN}",
    )
    inv_id = child_text(ET.fromstring(created), "Id")
    assert inv_id

    _status, text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/distribution/{dist_id}/invalidation/{inv_id}"
    )
    signed_inv = ET.fromstring(text)
    assert child_text(signed_inv, "Id") == inv_id
    paths = {
        item.text
        for item in signed_inv.iter()
        if item.tag.split("}")[-1] == "Path"
    }
    assert paths == {f"/console-{RUN}/index.html", f"/console-{RUN}/images/*"}

    listed = console_action(console, "list-invalidations", DistributionId=dist_id)
    inv_ids = {
        child_text(item, "Id")
        for item in ET.fromstring(listed).iter()
        if item.tag.split("}")[-1] == "InvalidationSummary"
    }
    assert inv_id in inv_ids

    detail = ET.fromstring(
        console_action(console, "get-invalidation", DistributionId=dist_id, Id=inv_id)
    )
    assert child_text(detail, "Id") == inv_id
    assert child_text(detail, "Status") == "Completed"

    # A signed invalidation is visible to the console.
    _status, signed_text, _headers = wire(
        s3_endpoint,
        "POST",
        f"/2020-05-31/distribution/{dist_id}/invalidation",
        f"""<InvalidationBatch>
  <Paths><Quantity>1</Quantity><Items><Path>/signed-{RUN}/app.js</Path></Items></Paths>
  <CallerReference>signed-inv-{RUN}</CallerReference>
</InvalidationBatch>""",
        statuses=(201,),
    )
    signed_id = child_text(ET.fromstring(signed_text), "Id")
    console_inv = ET.fromstring(
        console_action(console, "get-invalidation", DistributionId=dist_id, Id=signed_id)
    )
    assert child_text(console_inv, "Id") == signed_id


def test_origin_access_control_on_both_surfaces(console, s3_endpoint):
    name = f"console-oac-{RUN}"
    created = console_action(
        console,
        "create-origin-access-control",
        Name=name,
        Description="console oac",
        OriginType="s3",
        SigningBehavior="always",
        SigningProtocol="sigv4",
    )
    oac_id = child_text(ET.fromstring(created), "Id")
    assert oac_id

    _status, signed_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/origin-access-control/{oac_id}"
    )
    signed_oac = ET.fromstring(signed_text)
    assert child_text(signed_oac, "Id") == oac_id
    config = next(
        item for item in signed_oac if item.tag.split("}")[-1] == "OriginAccessControlConfig"
    )
    assert child_text(config, "Name") == name
    assert child_text(config, "SigningBehavior") == "always"

    listed = console_action(console, "list-origin-access-controls")
    ids = {
        child_text(item, "Id")
        for item in ET.fromstring(listed).iter()
        if item.tag.split("}")[-1] == "OriginAccessControlSummary"
    }
    assert oac_id in ids

    detail = ET.fromstring(console_action(console, "get-origin-access-control", Id=oac_id))
    assert child_text(detail, "Id") == oac_id
    console_config = ET.fromstring(
        console_action(console, "get-origin-access-control-config", Id=oac_id)
    )
    assert child_text(console_config, "Name") == name

    console_action(
        console,
        "update-origin-access-control",
        Id=oac_id,
        Description="updated description",
        SigningBehavior="never",
    )
    _status, updated_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/origin-access-control/{oac_id}"
    )
    updated = ET.fromstring(updated_text)
    updated_config = next(
        item for item in updated if item.tag.split("}")[-1] == "OriginAccessControlConfig"
    )
    assert child_text(updated_config, "Description") == "updated description"
    assert child_text(updated_config, "SigningBehavior") == "never"

    # A signed update is visible to the console.
    _status, _text, headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/origin-access-control/{oac_id}"
    )
    wire(
        s3_endpoint,
        "PUT",
        f"/2020-05-31/origin-access-control/{oac_id}/config",
        oac_body(name, "signed description"),
        headers={"If-Match": etag_of(headers)},
    )
    await_console = ET.fromstring(
        console_action(console, "get-origin-access-control-config", Id=oac_id)
    )
    assert child_text(await_console, "Description") == "signed description"

    console_action(console, "delete-origin-access-control", Id=oac_id)
    assert status_of(s3_endpoint, "GET", f"/2020-05-31/origin-access-control/{oac_id}")[0] == 404


def test_policies_on_both_surfaces(console, s3_endpoint):
    orp_name = f"console-orp-{RUN}"
    _status, orp_text, _headers = wire(
        s3_endpoint, "POST", "/2020-05-31/origin-request-policy", orp_body(orp_name), statuses=(201,)
    )
    orp_id = child_text(ET.fromstring(orp_text), "Id")
    assert orp_id

    listed = console_action(console, "list-origin-request-policies")
    names = {
        element.text
        for element in ET.fromstring(listed).iter()
        if element.tag.split("}")[-1] == "Name"
    }
    assert orp_name in names
    assert "Managed-AllViewer" in names

    detail = ET.fromstring(
        console_action(console, "get-origin-request-policy", Id=orp_id)
    )
    assert child_text(detail, "Id") == orp_id
    config = ET.fromstring(
        console_action(console, "get-origin-request-policy-config", Id=orp_id)
    )
    assert child_text(config, "Name") == orp_name

    _status, signed_list, _headers = wire(
        s3_endpoint, "GET", "/2020-05-31/origin-request-policy"
    )
    signed_ids = {
        item.text
        for item in ET.fromstring(signed_list).iter()
        if item.tag.split("}")[-1] == "Id"
    }
    console_ids = {
        item.text
        for item in ET.fromstring(listed).iter()
        if item.tag.split("}")[-1] == "Id"
    }
    assert orp_id in signed_ids and console_ids <= signed_ids

    rhp_name = f"console-rhp-{RUN}"
    _status, rhp_text, _headers = wire(
        s3_endpoint, "POST", "/2020-05-31/response-headers-policy", rhp_body(rhp_name), statuses=(201,)
    )
    rhp_id = child_text(ET.fromstring(rhp_text), "Id")
    assert rhp_id

    rhp_listed = console_action(console, "list-response-headers-policies")
    rhp_names = {
        element.text
        for element in ET.fromstring(rhp_listed).iter()
        if element.tag.split("}")[-1] == "Name"
    }
    assert rhp_name in rhp_names
    assert "Managed-SecurityHeadersPolicy" in rhp_names

    rhp_detail = ET.fromstring(
        console_action(console, "get-response-headers-policy", Id=rhp_id)
    )
    assert child_text(rhp_detail, "Id") == rhp_id
    rhp_config = ET.fromstring(
        console_action(console, "get-response-headers-policy-config", Id=rhp_id)
    )
    assert child_text(rhp_config, "Name") == rhp_name
    # The emulator can read back empty CustomHeadersConfig / RemoveHeadersConfig blocks
    # (#633); these assertions name the fields that are present rather than the empty blocks.
    frame = next(
        (item for item in rhp_config.iter() if item.tag.split("}")[-1] == "FrameOptions"),
        None,
    )
    assert frame is not None
    assert child_text(frame, "FrameOption") == "DENY"


def test_functions_on_both_surfaces(console, s3_endpoint):
    name = f"console_function_{RUN}"
    wire(s3_endpoint, "POST", "/2020-05-31/function", function_body(name), statuses=(201,))

    listed = console_action(console, "list-functions")
    names = {
        child_text(item, "Name")
        for item in ET.fromstring(listed).iter()
        if item.tag.split("}")[-1] == "FunctionSummary"
    }
    assert name in names

    described = ET.fromstring(
        console_action(console, "describe-function", Name=name, Stage="DEVELOPMENT")
    )
    assert child_text(described, "Name") == name
    metadata = next(
        item for item in described if item.tag.split("}")[-1] == "FunctionMetadata"
    )
    assert child_text(metadata, "Stage") == "DEVELOPMENT"

    code = console_action(console, "get-function", Name=name, Stage="DEVELOPMENT")
    assert code == _FUNCTION_CODE.decode()

    console_action(console, "publish-function", Name=name)
    _status, signed_text, _headers = wire(
        s3_endpoint,
        "GET",
        f"/2020-05-31/function/{name}/describe",
        query={"Stage": "LIVE"},
    )
    live = ET.fromstring(signed_text)
    live_metadata = next(
        item for item in live if item.tag.split("}")[-1] == "FunctionMetadata"
    )
    assert child_text(live_metadata, "Stage") == "LIVE"

    _status, live_code, _headers = wire(
        s3_endpoint,
        "GET",
        f"/2020-05-31/function/{name}",
        query={"Stage": "LIVE"},
    )
    assert live_code == _FUNCTION_CODE.decode()


def test_tags_on_both_surfaces(console, s3_endpoint):
    dist_id = ensure_distribution(console, s3_endpoint)
    arn = f"arn:aws:cloudfront::{ACCOUNT}:distribution/{dist_id}"

    console_action(
        console,
        "tag-resource",
        Resource=arn,
        Tags="ops=cloudfront, keep=yes",
    )
    _status, text, _headers = wire(
        s3_endpoint, "GET", "/2020-05-31/tagging", query={"Resource": arn}
    )
    tags = {
        child_text(tag, "Key"): child_text(tag, "Value")
        for tag in ET.fromstring(text).iter()
        if tag.tag.split("}")[-1] == "Tag"
    }
    assert tags["ops"] == "cloudfront"
    assert tags["keep"] == "yes"

    wire(
        s3_endpoint,
        "POST",
        "/2020-05-31/tagging",
        "<Tags><Items><Tag><Key>signed</Key><Value>yes</Value></Tag></Items></Tags>",
        query={"Resource": arn, "Operation": "Tag"},
        statuses=(200, 204),
    )
    listed = ET.fromstring(console_action(console, "list-tags", Resource=arn))
    console_tags = {
        child_text(tag, "Key"): child_text(tag, "Value")
        for tag in listed.iter()
        if tag.tag.split("}")[-1] == "Tag"
    }
    assert console_tags.get("signed") == "yes"

    console_action(console, "untag-resource", Resource=arn, Keys="ops")
    _status, text, _headers = wire(
        s3_endpoint, "GET", "/2020-05-31/tagging", query={"Resource": arn}
    )
    remaining = {
        child_text(tag, "Key"): child_text(tag, "Value")
        for tag in ET.fromstring(text).iter()
        if tag.tag.split("}")[-1] == "Tag"
    }
    assert "ops" not in remaining
    assert remaining.get("keep") == "yes"


def test_origin_request_and_response_headers_policy_lifecycle_on_both_surfaces(console, s3_endpoint):
    orp_name = f"console-orp-crud-{RUN}"
    created = console_action(
        console,
        "create-origin-request-policy",
        Name=orp_name,
        Comment="console policy",
        HeaderBehavior="whitelist",
        Headers="Host, Origin",
        CookieBehavior="none",
        QueryStringBehavior="all",
    )
    orp_id = child_text(ET.fromstring(created), "Id")
    assert orp_id
    _status, signed_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/origin-request-policy/{orp_id}"
    )
    signed_config = next(
        item for item in ET.fromstring(signed_text) if item.tag.split("}")[-1] == "OriginRequestPolicyConfig"
    )
    assert child_text(signed_config, "Name") == orp_name
    headers_block = next(
        item for item in signed_config if item.tag.split("}")[-1] == "HeadersConfig"
    )
    assert child_text(headers_block, "HeaderBehavior") == "whitelist"
    assert {item.text for item in headers_block.iter() if item.tag.split("}")[-1] == "Name"} == {"Host", "Origin"}

    console_action(
        console,
        "update-origin-request-policy",
        Id=orp_id,
        Comment="console updated",
        QueryStringBehavior="whitelist",
        QueryStrings="q, v",
    )
    _status, updated_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/origin-request-policy/{orp_id}/config"
    )
    updated = ET.fromstring(updated_text)
    assert child_text(updated, "Comment") == "console updated"
    assert any(item.text == "q" for item in updated.iter() if item.tag.split("}")[-1] == "Name")

    _status, _text, headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/origin-request-policy/{orp_id}/config"
    )
    wire(
        s3_endpoint,
        "PUT",
        f"/2020-05-31/origin-request-policy/{orp_id}",
        orp_body(orp_name),
        headers={"If-Match": etag_of(headers)},
    )
    reread = ET.fromstring(
        console_action(console, "get-origin-request-policy-config", Id=orp_id)
    )
    assert child_text(reread, "Comment") == "console origin request policy"

    console_action(console, "delete-origin-request-policy", Id=orp_id)
    assert status_of(s3_endpoint, "GET", f"/2020-05-31/origin-request-policy/{orp_id}")[0] == 404

    rhp_name = f"console-rhp-crud-{RUN}"
    _status, rhp_text, _headers = wire(
        s3_endpoint, "POST", "/2020-05-31/response-headers-policy", rhp_body(rhp_name), statuses=(201,)
    )
    rhp_id = child_text(ET.fromstring(rhp_text), "Id")
    assert rhp_id
    console_action(console, "update-response-headers-policy", Id=rhp_id, Comment="console comment")
    _status, rhp_config_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/response-headers-policy/{rhp_id}/config"
    )
    rhp_config = ET.fromstring(rhp_config_text)
    assert child_text(rhp_config, "Comment") == "console comment"
    # Updating the name and comment must preserve the existing security headers.
    frame = next(
        (item for item in rhp_config.iter() if item.tag.split("}")[-1] == "FrameOptions"), None
    )
    assert frame is not None and child_text(frame, "FrameOption") == "DENY"

    created_rhp = console_action(
        console,
        "create-response-headers-policy",
        Name=f"console-rhp-new-{RUN}",
        Comment="new headers policy",
    )
    new_rhp_id = child_text(ET.fromstring(created_rhp), "Id")
    assert new_rhp_id
    listed = ET.fromstring(console_action(console, "list-response-headers-policies"))
    listed_ids = {item.text for item in listed.iter() if item.tag.split("}")[-1] == "Id"}
    assert new_rhp_id in listed_ids
    console_action(console, "delete-response-headers-policy", Id=new_rhp_id)
    assert status_of(s3_endpoint, "GET", f"/2020-05-31/response-headers-policy/{new_rhp_id}")[0] == 404


def test_cache_policy_lifecycle_on_both_surfaces(console, s3_endpoint):
    name = f"console-cache-crud-{RUN}"
    created = console_action(
        console,
        "create-cache-policy",
        Name=name,
        Comment="console cache policy",
        MinTTL="60",
        DefaultTTL="300",
        MaxTTL="3600",
        HeaderBehavior="none",
        CookieBehavior="none",
        QueryStringBehavior="whitelist",
        QueryStrings="q, v",
        EnableAcceptEncodingGzip="true",
    )
    policy_id = child_text(ET.fromstring(created), "Id")
    assert policy_id

    listed = ET.fromstring(console_action(console, "list-cache-policies"))
    names = {item.text for item in listed.iter() if item.tag.split("}")[-1] == "Name"}
    assert name in names
    assert "Managed-CachingOptimized" in names

    _status, signed_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/cache-policy/{policy_id}"
    )
    signed_policy = ET.fromstring(signed_text)
    signed_config = next(
        item for item in signed_policy if item.tag.split("}")[-1] == "CachePolicyConfig"
    )
    assert child_text(signed_config, "Name") == name
    assert child_text(signed_config, "MinTTL") == "60"
    assert child_text(signed_config, "MaxTTL") == "3600"
    assert any(
        item.text == "true"
        for item in signed_config.iter()
        if item.tag.split("}")[-1] == "EnableAcceptEncodingGzip"
    )

    console_action(
        console,
        "update-cache-policy",
        Id=policy_id,
        Comment="console cache updated",
        MaxTTL="7200",
        HeaderBehavior="whitelist",
        Headers="Host",
    )
    _status, updated_text, _headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/cache-policy/{policy_id}/config"
    )
    updated = ET.fromstring(updated_text)
    assert child_text(updated, "Comment") == "console cache updated"
    assert child_text(updated, "MaxTTL") == "7200"
    assert any(item.text == "Host" for item in updated.iter() if item.tag.split("}")[-1] == "Name")

    _status, _text, headers = wire(
        s3_endpoint, "GET", f"/2020-05-31/cache-policy/{policy_id}/config"
    )
    wire(
        s3_endpoint,
        "PUT",
        f"/2020-05-31/cache-policy/{policy_id}",
        cache_policy_body(name),
        headers={"If-Match": etag_of(headers)},
    )
    reread = ET.fromstring(console_action(console, "get-cache-policy-config", Id=policy_id))
    assert child_text(reread, "Comment") == "console cache policy"

    detail = ET.fromstring(console_action(console, "get-cache-policy", Id=policy_id))
    assert child_text(detail, "Id") == policy_id

    console_action(console, "delete-cache-policy", Id=policy_id)
    assert status_of(s3_endpoint, "GET", f"/2020-05-31/cache-policy/{policy_id}")[0] == 404


def test_cloudfront_deep_links_are_console_routes(control):
    assert control.is_console_route("/cloudfront/home")
    assert control.is_console_route("/cloudfront/distributions/E1234567890ABC")
    assert control.is_console_route("/cloudfront/policies")
    assert control.is_console_route("/cloudfront/functions/my-function")
    assert control.is_console_route("/cloudfront/origin-access")
    assert not control.is_console_route("/api/exec")
