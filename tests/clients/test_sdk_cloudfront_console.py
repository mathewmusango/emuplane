"""The CloudFront surfaces the console drives, called through a real botocore client.

The emulator serves CloudFront as a global REST/XML service, so the endpoint rules,
the `If-Match`/`ETag` round trip and the XML shapes are all the client's. Each kind of
resource is created, read, updated and deleted here the way the console does it.
"""

from __future__ import annotations

import uuid
from urllib.parse import urlencode

SOURCE = b"function handler(event) { return event.request; }\n"


def unique(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:8]}"


def distribution_config(caller_reference: str, comment: str = "sdk distribution") -> dict:
    return {
        "CallerReference": caller_reference,
        "Comment": comment,
        "Enabled": True,
        "Origins": {
            "Quantity": 1,
            "Items": [
                {
                    "Id": "origin-1",
                    "DomainName": "origin.sdk.example.com",
                    "CustomOriginConfig": {
                        "HTTPPort": 80,
                        "HTTPSPort": 443,
                        "OriginProtocolPolicy": "https-only",
                    },
                }
            ],
        },
        "DefaultCacheBehavior": {
            "TargetOriginId": "origin-1",
            "ViewerProtocolPolicy": "redirect-to-https",
        },
    }


def test_distribution_lifecycle_and_invalidation_through_the_client(sdk):
    cloudfront = sdk("cloudfront")
    created = cloudfront.create_distribution(
        DistributionConfig=distribution_config(unique("sdk-cf-ref"))
    )
    distribution = created["Distribution"]
    dist_id = distribution["Id"]
    assert distribution["DomainName"]

    listed = cloudfront.list_distributions()["DistributionList"]
    ids = {item["Id"] for item in listed.get("Items", [])}
    assert dist_id in ids

    fetched = cloudfront.get_distribution(Id=dist_id)
    assert fetched["Distribution"]["Id"] == dist_id
    assert fetched["ETag"]

    config = cloudfront.get_distribution_config(Id=dist_id)
    updated_config = dict(config["DistributionConfig"])
    updated_config["Enabled"] = False
    updated_config["Comment"] = "sdk disabled"
    updated = cloudfront.update_distribution(
        Id=dist_id,
        IfMatch=config["ETag"],
        DistributionConfig=updated_config,
    )
    assert updated["Distribution"]["DistributionConfig"]["Enabled"] is False
    assert updated["Distribution"]["DistributionConfig"]["Comment"] == "sdk disabled"

    invalidation = cloudfront.create_invalidation(
        DistributionId=dist_id,
        InvalidationBatch={
            "Paths": {"Quantity": 1, "Items": ["/sdk/*"]},
            "CallerReference": unique("sdk-inv"),
        },
    )["Invalidation"]
    inv_id = invalidation["Id"]
    assert inv_id
    assert invalidation["InvalidationBatch"]["Paths"]["Items"] == ["/sdk/*"]

    fetched_inv = cloudfront.get_invalidation(DistributionId=dist_id, Id=inv_id)["Invalidation"]
    assert fetched_inv["Id"] == inv_id
    listed_inv = cloudfront.list_invalidations(DistributionId=dist_id)["InvalidationList"]
    assert inv_id in {item["Id"] for item in listed_inv.get("Items", [])}

    cloudfront.delete_distribution(Id=dist_id, IfMatch=updated["ETag"])
    try:
        cloudfront.get_distribution(Id=dist_id)
    except cloudfront.exceptions.NoSuchDistribution:
        pass
    else:
        raise AssertionError("the deleted distribution is still readable")


def test_origin_access_control_through_the_client(sdk):
    cloudfront = sdk("cloudfront")
    name = unique("sdk-oac")
    created = cloudfront.create_origin_access_control(
        OriginAccessControlConfig={
            "Name": name,
            "Description": "sdk oac",
            "OriginAccessControlOriginType": "s3",
            "SigningBehavior": "always",
            "SigningProtocol": "sigv4",
        }
    )
    oac = created["OriginAccessControl"]
    oac_id = oac["Id"]
    assert oac["OriginAccessControlConfig"]["Name"] == name

    listed = cloudfront.list_origin_access_controls()["OriginAccessControlList"]
    assert oac_id in {item["Id"] for item in listed.get("Items", [])}

    read = cloudfront.get_origin_access_control(Id=oac_id)
    assert read["OriginAccessControl"]["Id"] == oac_id
    config = cloudfront.get_origin_access_control_config(Id=oac_id)
    assert config["OriginAccessControlConfig"]["Name"] == name

    updated = cloudfront.update_origin_access_control(
        Id=oac_id,
        IfMatch=read["ETag"],
        OriginAccessControlConfig={
            **config["OriginAccessControlConfig"],
            "Description": "sdk updated",
            "SigningBehavior": "never",
        },
    )
    assert updated["OriginAccessControl"]["OriginAccessControlConfig"]["Description"] == "sdk updated"
    assert updated["OriginAccessControl"]["OriginAccessControlConfig"]["SigningBehavior"] == "never"

    cloudfront.delete_origin_access_control(Id=oac_id, IfMatch=updated["ETag"])
    try:
        cloudfront.get_origin_access_control(Id=oac_id)
    except cloudfront.exceptions.NoSuchOriginAccessControl:
        pass
    else:
        raise AssertionError("the deleted origin access control is still readable")


def test_policies_through_the_client(sdk):
    cloudfront = sdk("cloudfront")

    cache_name = unique("sdk-cache")
    cache = cloudfront.create_cache_policy(
        CachePolicyConfig={
            "Name": cache_name,
            "Comment": "sdk cache",
            "MinTTL": 60,
            "DefaultTTL": 300,
            "MaxTTL": 3600,
            "ParametersInCacheKeyAndForwardedToOrigin": {
                "EnableAcceptEncodingGzip": True,
                "HeadersConfig": {"HeaderBehavior": "none"},
                "CookiesConfig": {"CookieBehavior": "none"},
                "QueryStringsConfig": {
                    "QueryStringBehavior": "whitelist",
                    "QueryStrings": {"Quantity": 1, "Items": ["q"]},
                },
            },
        }
    )["CachePolicy"]
    cache_id = cache["Id"]
    assert cache["CachePolicyConfig"]["Name"] == cache_name
    cache_list = cloudfront.list_cache_policies(Type="custom")["CachePolicyList"]
    assert cache_id in {
        summary["CachePolicy"]["Id"] for summary in cache_list.get("Items", [])
    }
    cache_config = cloudfront.get_cache_policy_config(Id=cache_id)
    updated_cache = cloudfront.update_cache_policy(
        Id=cache_id,
        IfMatch=cache_config["ETag"],
        CachePolicyConfig={
            **cache_config["CachePolicyConfig"],
            "Comment": "sdk cache updated",
            "MaxTTL": 7200,
        },
    )
    assert updated_cache["CachePolicy"]["CachePolicyConfig"]["MaxTTL"] == 7200
    cloudfront.delete_cache_policy(Id=cache_id, IfMatch=updated_cache["ETag"])
    try:
        cloudfront.get_cache_policy(Id=cache_id)
    except cloudfront.exceptions.NoSuchCachePolicy:
        pass
    else:
        raise AssertionError("the deleted cache policy is still readable")

    orp_name = unique("sdk-orp")
    orp = cloudfront.create_origin_request_policy(
        OriginRequestPolicyConfig={
            "Name": orp_name,
            "Comment": "sdk orp",
            "HeadersConfig": {
                "HeaderBehavior": "whitelist",
                "Headers": {"Quantity": 1, "Items": ["Host"]},
            },
            "CookiesConfig": {"CookieBehavior": "none"},
            "QueryStringsConfig": {"QueryStringBehavior": "all"},
        }
    )["OriginRequestPolicy"]
    orp_id = orp["Id"]
    orp_list = cloudfront.list_origin_request_policies(Type="custom")["OriginRequestPolicyList"]
    assert orp_id in {
        summary["OriginRequestPolicy"]["Id"] for summary in orp_list.get("Items", [])
    }
    orp_config = cloudfront.get_origin_request_policy_config(Id=orp_id)
    updated_orp = cloudfront.update_origin_request_policy(
        Id=orp_id,
        IfMatch=orp_config["ETag"],
        OriginRequestPolicyConfig={
            **orp_config["OriginRequestPolicyConfig"],
            "Comment": "sdk orp updated",
            "QueryStringsConfig": {"QueryStringBehavior": "whitelist", "QueryStrings": {"Quantity": 1, "Items": ["v"]}},
        },
    )
    assert updated_orp["OriginRequestPolicy"]["OriginRequestPolicyConfig"]["Comment"] == "sdk orp updated"
    cloudfront.delete_origin_request_policy(Id=orp_id, IfMatch=updated_orp["ETag"])
    try:
        cloudfront.get_origin_request_policy(Id=orp_id)
    except cloudfront.exceptions.NoSuchOriginRequestPolicy:
        pass
    else:
        raise AssertionError("the deleted origin request policy is still readable")

    rhp_name = unique("sdk-rhp")
    rhp = cloudfront.create_response_headers_policy(
        ResponseHeadersPolicyConfig={
            "Name": rhp_name,
            "Comment": "sdk rhp",
            "SecurityHeadersConfig": {
                "ContentTypeOptions": {"Override": True},
                "FrameOptions": {"FrameOption": "DENY", "Override": True},
            },
        }
    )["ResponseHeadersPolicy"]
    rhp_id = rhp["Id"]
    rhp_list = cloudfront.list_response_headers_policies(Type="custom")["ResponseHeadersPolicyList"]
    assert rhp_id in {
        summary["ResponseHeadersPolicy"]["Id"] for summary in rhp_list.get("Items", [])
    }
    rhp_config = cloudfront.get_response_headers_policy_config(Id=rhp_id)
    updated_rhp = cloudfront.update_response_headers_policy(
        Id=rhp_id,
        IfMatch=rhp_config["ETag"],
        ResponseHeadersPolicyConfig={
            **rhp_config["ResponseHeadersPolicyConfig"],
            "Comment": "sdk rhp updated",
        },
    )
    updated_config = updated_rhp["ResponseHeadersPolicy"]["ResponseHeadersPolicyConfig"]
    assert updated_config["Comment"] == "sdk rhp updated"
    assert updated_config["SecurityHeadersConfig"]["FrameOptions"]["FrameOption"] == "DENY"
    cloudfront.delete_response_headers_policy(Id=rhp_id, IfMatch=updated_rhp["ETag"])
    try:
        cloudfront.get_response_headers_policy(Id=rhp_id)
    except cloudfront.exceptions.NoSuchResponseHeadersPolicy:
        pass
    else:
        raise AssertionError("the deleted response headers policy is still readable")


def test_functions_and_tags_through_the_client(sdk):
    cloudfront = sdk("cloudfront")
    name = unique("sdk-cf-fn")
    created = cloudfront.create_function(
        Name=name,
        FunctionConfig={"Comment": "sdk function", "Runtime": "cloudfront-js-2.0"},
        FunctionCode=SOURCE,
    )
    assert created["FunctionSummary"]["Name"] == name
    assert created["FunctionSummary"]["FunctionConfig"]["Runtime"] == "cloudfront-js-2.0"

    listed = cloudfront.list_functions()["FunctionList"]
    assert name in {item["Name"] for item in listed.get("Items", [])}

    described = cloudfront.describe_function(Name=name, Stage="DEVELOPMENT")
    assert described["FunctionSummary"]["Name"] == name
    assert described["FunctionSummary"]["FunctionMetadata"]["Stage"] == "DEVELOPMENT"

    code = cloudfront.get_function(Name=name, Stage="DEVELOPMENT")
    assert code["FunctionCode"].read() == SOURCE

    published = cloudfront.publish_function(Name=name, IfMatch=described["ETag"])
    assert published["FunctionSummary"]["FunctionMetadata"]["Stage"] == "LIVE"
    live = cloudfront.describe_function(Name=name, Stage="LIVE")
    assert live["FunctionSummary"]["FunctionMetadata"]["Stage"] == "LIVE"
    live_code = cloudfront.get_function(Name=name, Stage="LIVE")
    assert live_code["FunctionCode"].read() == SOURCE

    arn = described["FunctionSummary"]["FunctionMetadata"]["FunctionARN"]
    cloudfront.tag_resource(Resource=arn, Tags={"Items": [{"Key": "ops", "Value": "sdk"}]})
    tags = cloudfront.list_tags_for_resource(Resource=arn)["Tags"]["Items"]
    assert {"Key": "ops", "Value": "sdk"} in tags
    cloudfront.untag_resource(Resource=arn, TagKeys={"Items": ["ops"]})
    tags = cloudfront.list_tags_for_resource(Resource=arn)["Tags"]["Items"]
    assert "ops" not in {item["Key"] for item in tags}


def test_signed_rest_surface_matches_the_client(sdk, s3_endpoint):
    """The console's REST/XML gateway path answers the same documents a client reads."""
    import signed

    cloudfront = sdk("cloudfront")
    pages = cloudfront.list_cache_policies(Type="managed")["CachePolicyList"]
    signed_status, signed_body = signed.request(
        s3_endpoint,
        "cloudfront",
        "111111111111",
        "us-east-1",
        "GET",
        "/2020-05-31/cache-policy?" + urlencode({"Type": "managed"}),
    )
    assert signed_status == 200
    assert "CachePolicyList" in signed_body
    assert pages["Items"][0]["Type"] == "managed"
