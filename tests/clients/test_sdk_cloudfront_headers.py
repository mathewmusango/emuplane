"""The CloudFront SDK client: a response-headers policy created and read back by Id.

my-portfolio's site and metrics stacks both create this policy (security headers, no
CSP) and attach it to a distribution. The emulator answers with empty
`CustomHeadersConfig` and `RemoveHeadersConfig` blocks even when they were not
requested; the gateway omits them to match AWS (#633). This in-process client talks
to the emulator directly, so the empty blocks are deliberately not asserted here.
"""

from __future__ import annotations

import uuid


def test_the_cloudfront_client_round_trips_a_response_headers_policy(sdk):
    cloudfront = sdk("cloudfront")
    name = f"ops-sdk-cloudfront-headers-{uuid.uuid4().hex[:8]}"
    security_headers = {
        "ContentTypeOptions": {"Override": True},
        "FrameOptions": {"FrameOption": "DENY", "Override": True},
        "ReferrerPolicy": {
            "ReferrerPolicy": "strict-origin-when-cross-origin",
            "Override": True,
        },
        "StrictTransportSecurity": {
            "AccessControlMaxAgeSec": 31536000,
            "IncludeSubdomains": True,
            "Preload": True,
            "Override": True,
        },
    }

    created = cloudfront.create_response_headers_policy(
        ResponseHeadersPolicyConfig={
            "Name": name,
            "SecurityHeadersConfig": security_headers,
        }
    )["ResponseHeadersPolicy"]

    assert created["Id"]
    assert created["ResponseHeadersPolicyConfig"]["Name"] == name

    read = cloudfront.get_response_headers_policy(Id=created["Id"])
    config = read["ResponseHeadersPolicy"]["ResponseHeadersPolicyConfig"]
    assert config["Name"] == name

    found = config["SecurityHeadersConfig"]
    assert found["ContentTypeOptions"]["Override"] is True
    assert found["FrameOptions"]["FrameOption"] == "DENY"
    assert found["FrameOptions"]["Override"] is True
    referrer = found["ReferrerPolicy"]
    assert referrer["ReferrerPolicy"] == "strict-origin-when-cross-origin"
    assert referrer["Override"] is True
    assert found["StrictTransportSecurity"]["AccessControlMaxAgeSec"] == 31536000
    assert found["StrictTransportSecurity"]["IncludeSubdomains"] is True
    assert found["StrictTransportSecurity"]["Preload"] is True
    assert found["StrictTransportSecurity"]["Override"] is True
