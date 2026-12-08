"""Probe: the S3 surface MiniStack implements beyond its advertised README row.

Run against the lab emulator (127.0.0.1:4566) as the owner account, so the
gateway is out of the picture and the answer is the core's own. Writes a table
to the local evidence directory when `EP_LOCAL_DIR` is set; the bucket it makes is
removed again at the end.
"""

from __future__ import annotations

import os
import re
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(HERE / "control"))
import signed  # noqa: E402

ACCOUNT = "146311215059"
REGION = "us-east-1"
EMULATOR = "http://127.0.0.1:4566"
BUCKET = "emuplane-surface-probe"
OUT = (
    Path(os.environ["EP_LOCAL_DIR"]) / "s3-surface.md"
    if os.environ.get("EP_LOCAL_DIR")
    else None
)

rows: list[tuple[str, str, str, int, str]] = []


def s3(method: str, path: str, body="", headers=None):
    return signed.request(EMULATOR, "s3", ACCOUNT, REGION, method, path, body, headers)


def digest(text: str) -> str:
    """A one-line answer: the error's code, or the document's root and size."""
    if "<Error>" in text:
        code = re.search(r"<Code>([^<]*)</Code>", text)
        message = re.search(r"<Message>([^<]*)</Message>", text)
        said = f"`{code.group(1) if code else '?'}`"
        if message:
            said += f" {message.group(1)}"
        return said
    root = re.search(r"<(?![?!])([A-Za-z][\w:.-]*)", text)
    if not root:
        head = (text or "").strip().replace("|", "\\|")[:80]
        return f"`{head}`" if head else "(empty)"
    name = root.group(1).split(":")[-1]
    facts = []
    for key in ("Status", "Payer", "ObjectOwnership", "IsTruncated"):
        found = re.search(rf"<{key}>([^<]*)</{key}>", text)
        if found:
            facts.append(f"{key}={found.group(1)}")
    return f"`{name}`" + (" · " + ", ".join(facts) if facts else "")


def probe(area: str, operation: str, method: str, path: str, body="", headers=None):
    status, text = s3(method, path, body, headers)
    rows.append((area, operation, f"{method} {path}", status, digest(text)))
    print(f"{operation:<28} {status}  {rows[-1][4]}")
    return status, text


def version_ids():
    _status, text = s3("GET", f"/{BUCKET}?versions")
    return re.findall(r"<VersionId>([^<]+)</VersionId>", text)


def cleanup():
    """A probe leaves nothing behind: every version, every marker, then the bucket."""
    _status, text = s3("GET", f"/{BUCKET}?versions")
    pairs = re.findall(
        r"<(Version|DeleteMarker)>.*?<Key>([^<]+)</Key>.*?<VersionId>([^<]+)</VersionId>",
        text,
        re.S,
    )
    for _kind, key, version in pairs:
        s3("DELETE", f"/{BUCKET}/{key}?versionId={version}")
    s3("DELETE", f"/{BUCKET}")


# ---- a scratch bucket, with the ownership ACLs need ----
cleanup()
probe(
    "Bucket",
    "CreateBucket",
    "PUT",
    f"/{BUCKET}",
    headers={"x-amz-object-ownership": "BucketOwnerPreferred"},
)
probe(
    "Bucket",
    "PutBucketVersioning",
    "PUT",
    f"/{BUCKET}?versioning",
    "<VersioningConfiguration><Status>Enabled</Status></VersioningConfiguration>",
)
s3("PUT", f"/{BUCKET}/src.txt", "one")
s3("PUT", f"/{BUCKET}/v.txt", "one")
s3("PUT", f"/{BUCKET}/v.txt", "two")
probe(
    "Object",
    "PutObject (GLACIER)",
    "PUT",
    f"/{BUCKET}/glacier.txt",
    "cold",
    {"x-amz-storage-class": "GLACIER"},
)

# ---- query areas the README row never names ----
probe("Bucket", "GetBucketLocation", "GET", f"/{BUCKET}?location")
probe("Bucket", "GetBucketAccelerate", "GET", f"/{BUCKET}?accelerate")
probe(
    "Bucket",
    "PutBucketAccelerate",
    "PUT",
    f"/{BUCKET}?accelerate",
    "<AccelerateConfiguration><Status>Suspended</Status></AccelerateConfiguration>",
)
probe("Bucket", "GetBucketRequestPayment", "GET", f"/{BUCKET}?request-payment")
probe(
    "Bucket",
    "PutBucketRequestPayment",
    "PUT",
    f"/{BUCKET}?requestPayment",
    "<RequestPaymentConfiguration><Payer>Requester</Payer></RequestPaymentConfiguration>",
)
probe("Bucket", "GetBucketWebsite", "GET", f"/{BUCKET}?website")
probe(
    "Bucket",
    "PutBucketWebsite",
    "PUT",
    f"/{BUCKET}?website",
    "<WebsiteConfiguration><IndexDocument><Suffix>index.html</Suffix></IndexDocument>"
    "<ErrorDocument><Key>404.html</Key></ErrorDocument></WebsiteConfiguration>",
)
probe("Bucket", "GetBucketWebsite (after put)", "GET", f"/{BUCKET}?website")
probe("Bucket", "DeleteBucketWebsite", "DELETE", f"/{BUCKET}?website")
probe("Bucket", "GetBucketOwnershipControls", "GET", f"/{BUCKET}?ownershipControls")

# ---- does ownership switch after creation? (the console shows it read-only) ----
probe(
    "Ownership",
    "PutBucketOwnershipControls → enforced",
    "PUT",
    f"/{BUCKET}?ownershipControls",
    "<OwnershipControls><Rule><ObjectOwnership>BucketOwnerEnforced</ObjectOwnership>"
    "</Rule></OwnershipControls>",
)
probe(
    "Ownership",
    "GetBucketOwnershipControls (after put)",
    "GET",
    f"/{BUCKET}?ownershipControls",
)
probe(
    "Ownership",
    "PutObjectAcl (ACLs disabled)",
    "PUT",
    f"/{BUCKET}/src.txt?acl",
    headers={"x-amz-acl": "private"},
)
probe(
    "Ownership",
    "PutBucketOwnershipControls → preferred",
    "PUT",
    f"/{BUCKET}?ownershipControls",
    "<OwnershipControls><Rule><ObjectOwnership>BucketOwnerPreferred</ObjectOwnership>"
    "</Rule></OwnershipControls>",
)
probe(
    "Ownership",
    "PutObjectAcl (ACLs enabled again)",
    "PUT",
    f"/{BUCKET}/src.txt?acl",
    headers={"x-amz-acl": "private"},
)

# ---- the gaps limits.md names ----
for area, query in (
    ("policyStatus", "policyStatus"),
    ("abac", "abac"),
    ("metadataTable", "metadataTable"),
    ("inventory", "inventory&id=probe"),
    ("analytics", "analytics&id=probe"),
    ("metrics", "metrics&id=probe"),
    ("intelligent-tiering", "intelligent-tiering&id=probe"),
):
    probe("Gap", f"GetBucket{area}", "GET", f"/{BUCKET}?{query}")
probe("Gap", "GetObjectEncryption", "GET", f"/{BUCKET}/src.txt?encryption")
probe("Gap", "GetObjectTorrent", "GET", f"/{BUCKET}/src.txt?torrent")
probe(
    "Gap",
    "SelectObjectContent",
    "POST",
    f"/{BUCKET}/src.txt?select&select-type=2",
    "<SelectObjectContentRequest><Expression>SELECT * FROM s3object</Expression>"
    "<ExpressionType>SQL</ExpressionType><InputSerialization><CSV/></InputSerialization>"
    "<OutputSerialization><CSV/></OutputSerialization></SelectObjectContentRequest>",
)

# ---- object operations beyond the row ----
probe(
    "Object",
    "GetObjectAttributes",
    "GET",
    f"/{BUCKET}/src.txt?attributes",
    headers={"x-amz-object-attributes": "ETag,ObjectSize,StorageClass"},
)
probe(
    "Object",
    "RestoreObject",
    "POST",
    f"/{BUCKET}/glacier.txt?restore",
    "<RestoreRequest><Days>1</Days><GlacierJobParameters><Tier>Standard</Tier>"
    "</GlacierJobParameters></RestoreRequest>",
)

# ---- per-version ACL: two versions exist, so a versionId must be accepted ----
_status, text = s3("GET", f"/{BUCKET}?versions&prefix=v.txt")
versions = re.findall(r"<VersionId>([^<]+)</VersionId>", text)
print("v.txt versions:", versions)
for version in versions[:2]:
    probe(
        "Object",
        f"GetObjectAcl versionId={version[:10]}",
        "GET",
        f"/{BUCKET}/v.txt?acl&versionId={version}",
    )
if versions:
    probe(
        "Object",
        "PutObjectAcl versionId (older version)",
        "PUT",
        f"/{BUCKET}/v.txt?acl&versionId={versions[-1]}",
        headers={"x-amz-acl": "public-read"},
    )
    probe(
        "Object",
        "GetObjectAcl current (after version grant)",
        "GET",
        f"/{BUCKET}/v.txt?acl",
    )

# ---- does prefix scope the two listings the new cards filter by folder? ----
for name in ("deep/one.bin", "top.bin"):
    s3("POST", f"/{BUCKET}/{name}?uploads")
s3("PUT", f"/{BUCKET}/deep/two.txt", "two")
probe("Filter", "ListMultipartUploads prefix=deep/", "GET", f"/{BUCKET}?uploads&prefix=deep/")
print(
    "   keys:",
    re.findall(r"<Key>([^<]+)</Key>", s3("GET", f"/{BUCKET}?uploads&prefix=deep/")[1]),
)
probe("Filter", "ListObjectVersions prefix=deep/", "GET", f"/{BUCKET}?versions&prefix=deep/")
print(
    "   keys:",
    re.findall(r"<Key>([^<]+)</Key>", s3("GET", f"/{BUCKET}?versions&prefix=deep/")[1]),
)
probe(
    "Filter",
    "ListObjectVersions prefix=deep/ delimiter=/",
    "GET",
    f"/{BUCKET}?versions&prefix=deep/&delimiter=/",
)

# ---- paging: what the three listings answer when the page is full ----
_status, text = s3("GET", f"/{BUCKET}?versions&max-keys=1")
rows.append(
    (
        "Paging",
        "ListObjectVersions max-keys=1",
        f"GET /{BUCKET}?versions&max-keys=1",
        _status,
        digest(text),
    )
)
print(f"{'ListObjectVersions paging':<28} {_status}  {digest(text)}")
print("   markers:", re.findall(r"<Next(?:Key|VersionId)Marker>([^<]*)</Next", text))

# two unfinished uploads, so max-uploads=1 has a second page to point at
for name in ("big.bin", "bigger.bin"):
    s3("POST", f"/{BUCKET}/{name}?uploads")
_status, text = s3("GET", f"/{BUCKET}?uploads&max-uploads=1")
rows.append(
    (
        "Paging",
        "ListMultipartUploads max-uploads=1",
        f"GET /{BUCKET}?uploads&max-uploads=1",
        _status,
        digest(text),
    )
)
print(f"{'ListMultipartUploads paging':<28} {_status}  {digest(text)}")
upload_ids = re.findall(r"<UploadId>([^<]+)</UploadId>", text)
print("   markers:", re.findall(r"<Next(?:Key|UploadId)Marker>([^<]*)</Next", text))

# ---- UploadPartCopy and ListParts paging ----
_status, created = s3("POST", f"/{BUCKET}/parts.bin?uploads")
upload = re.search(r"<UploadId>([^<]+)</UploadId>", created)
if upload:
    upload_id = upload.group(1)
    probe(
        "Object",
        "UploadPartCopy",
        "PUT",
        f"/{BUCKET}/parts.bin?partNumber=1&uploadId={upload_id}",
        headers={"x-amz-copy-source": f"/{BUCKET}/src.txt"},
    )
    s3("PUT", f"/{BUCKET}/parts.bin?partNumber=2&uploadId={upload_id}", "second-part-bytes")
    probe(
        "Paging",
        "ListParts max-parts=1",
        "GET",
        f"/{BUCKET}/parts.bin?uploadId={upload_id}&max-parts=1",
    )
    _status, text = s3(
        "GET", f"/{BUCKET}/parts.bin?uploadId={upload_id}&max-parts=1"
    )
    print("   markers:", re.findall(r"<NextPartNumberMarker>([^<]*)</Next", text))
    s3("DELETE", f"/{BUCKET}/parts.bin?uploadId={upload_id}")

# ---- what the console reads, through the same core ----
probe("Console", "ListMultipartUploads", "GET", f"/{BUCKET}?uploads")
probe("Console", "ListObjectVersions", "GET", f"/{BUCKET}?versions")
upload_ids = re.findall(r"<UploadId>([^<]+)</UploadId>", s3("GET", f"/{BUCKET}?uploads")[1])
for upload_id in upload_ids:
    key = re.search(rf"<Key>([^<]+)</Key>\s*<UploadId>{re.escape(upload_id)}", s3("GET", f"/{BUCKET}?uploads")[1])
    if key:
        s3("DELETE", f"/{BUCKET}/{key.group(1)}?uploadId={upload_id}")

cleanup()

lines = [
    "# S3 surface probe — MiniStack 1.5.40, the lab emulator",
    "",
    "Generated by `scripts/probes/probe_s3_surface.py` against",
    f"`{EMULATOR}` as account `{ACCOUNT}`. The gateway is not in the path, so each",
    "answer is the core's own. The scratch bucket is removed at the end.",
    "",
    "| Area | Operation | Request | Status | Answer |",
    "| --- | --- | --- | ---: | --- |",
]
lines += [f"| {area} | {op} | `{req}` | {status} | {said} |" for area, op, req, status, said in rows]
if OUT is not None:
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print(f"\nwrote {OUT}")
else:
    print(f"\n{len(rows)} rows probed (set EP_LOCAL_DIR to save the table)")
