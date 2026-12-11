---
sidebar_position: 3
title: Emulated AWS API
---

The control API has a spec generated from its own routes. The emulated AWS surface
has one too, but it describes a contract Emuplane did not design: the operations
are the ones the emulator advertises, and AWS's service models are not OpenAPI.
The document is deliberately coarse.

## What it covers

[`aws-openapi.json`](https://github.com/mathewmusango/emuplane/blob/main/aws-openapi.json)
is an OpenAPI 3.0.3 document with one path and method per operation the coverage
ledger advertises. It is generated from [`coverage/*.json`](https://github.com/mathewmusango/emuplane/tree/main/coverage),
the same files the [coverage pages](../coverage/index.md) read, so the spec and the
tables cannot disagree.

Every operation carries the service name as its tag and the service and operation
name as its summary, for example `S3 ListBuckets`. Grouping by tag is therefore the
same grouping the coverage map uses.

## What it does not cover

- **Not wire paths.** Most AWS services are JSON or query protocols: every call is
  a `POST /` with an `X-Amz-Target` or `Action`, so a real path per operation does
  not exist. The spec namespaces each operation under its service
  (`/s3/list-buckets`) so every advertised operation has a stable entry; the path and
  method are a coarse index, not an address a client should call.
- **No schemas.** Request and response shapes are not described. The emulator's
  answers are defined upstream and proved by the parity tests, not by this document.
- **Advertised only.** The ledger is the source, never botocore: the pinned model
  advertises operations the emulator does not route.
- **Not served by the gateway.** The file is a repository artifact for generators,
  scanners and readers. The gateway does not publish it.

## Regenerating it

```bash
python3 scripts/docs/aws_openapi.py           # rewrite aws-openapi.json
python3 scripts/docs/aws_openapi.py --check   # fail when it is stale
```

The check is part of `scripts/checks/qa_check.py`, so a ledger change that is not
regenerated fails the gate.
