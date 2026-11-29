"""Image sizes, read from the manifests rather than guessed at.

ECR's own `imageSizeInBytes` is the length of the manifest document, so the console
adds the config and the layers itself. That sum is only right while every descriptor
carries a size: a client that shifts a layer the registry already holds writes
`"size": 0`, and a docker-format push writes zeros for every layer.

A layer's size is a property of its bytes, and the bytes are addressed by digest, so a
digest that reports a size in any manifest of the same repository reports the same
size here. The repository is therefore read as a whole and the zeros are filled from
that index — no blob request, no second source of truth.

`EP_IMAGE_SIZE_CACHE_SECONDS` caches the answer per repository. It is off by default:
a push then shows its size on the next page load, and a cached answer shows it when the
entry expires.
"""

from __future__ import annotations

import json
import os
import threading
import time

# ECR's BatchGetImage takes at most 100 image ids per call.
BATCH = 100
# Far past what a console lists; a repository larger than this is read in part.
PAGES = 10
TARGET = "AmazonEC2ContainerRegistry_V20150921."

# (account, region, repository) -> (expires, {digest: size or None})
CACHE: dict[tuple[str, str, str], tuple[float, dict[str, int | None]]] = {}
LOCK = threading.Lock()


def cache_seconds() -> int:
    """How long a repository's sizes are reused; 0 (the default) means recomputed every read."""
    try:
        return max(int(os.environ.get("EP_IMAGE_SIZE_CACHE_SECONDS") or 0), 0)
    except ValueError:
        return 0


def _ecr(call, account: str, region: str, operation: str, body: dict) -> dict | None:
    status, text = call(
        account, region, "ecr", target=TARGET + operation, body=body
    )
    if status != 200:
        return None
    try:
        payload = json.loads(text)
    except json.JSONDecodeError:
        return None
    return payload if isinstance(payload, dict) else None


def _manifests(call, account: str, region: str, repository: str) -> dict[str, dict]:
    """Every manifest in the repository, keyed by digest."""
    digests: list[str] = []
    token = ""
    for _page in range(PAGES):
        body = {"repositoryName": repository, "maxResults": 1000}
        if token:
            body["nextToken"] = token
        answer = _ecr(call, account, region, "DescribeImages", body)
        if answer is None:
            break
        for image in answer.get("imageIds") or answer.get("imageDetails") or []:
            digest = str(image.get("imageDigest") or "")
            if digest and digest not in digests:
                digests.append(digest)
        token = str(answer.get("nextToken") or "")
        if not token:
            break
    found: dict[str, dict] = {}
    for start in range(0, len(digests), BATCH):
        chunk = digests[start : start + BATCH]
        answer = _ecr(
            call,
            account,
            region,
            "BatchGetImage",
            {
                "repositoryName": repository,
                "imageIds": [{"imageDigest": digest} for digest in chunk],
            },
        )
        if answer is None:
            continue
        for image in answer.get("images") or []:
            digest = str((image.get("imageId") or {}).get("imageDigest") or "")
            try:
                manifest = json.loads(image.get("imageManifest") or "")
            except (TypeError, json.JSONDecodeError):
                continue
            if digest and isinstance(manifest, dict):
                found[digest] = manifest
    return found


def _layer_sizes(found: dict[str, dict]) -> dict[str, int]:
    """digest -> size for every layer any manifest reports a size for."""
    index: dict[str, int] = {}
    for manifest in found.values():
        for layer in manifest.get("layers") or []:
            digest = str(layer.get("digest") or "")
            size = int(layer.get("size") or 0)
            if digest and size:
                index[digest] = size
    return index


def _size(digest: str, found: dict[str, dict], index: dict[str, int], seen: frozenset = frozenset()) -> int | None:
    """One image's size, or None when a layer it needs reports nothing anywhere."""
    manifest = found.get(digest)
    if manifest is None or digest in seen:
        return None
    layers = manifest.get("layers")
    if isinstance(layers, list):
        total = int((manifest.get("config") or {}).get("size") or 0)
        for layer in layers:
            size = int(layer.get("size") or 0) or index.get(str(layer.get("digest") or ""), 0)
            if not size:
                return None
            total += size
        return total
    # An index is a list of platform manifests: it has a size only when its children do.
    children = manifest.get("manifests")
    if not isinstance(children, list) or not children:
        return None
    total = 0
    for child in children:
        size = _size(str(child.get("digest") or ""), found, index, seen | {digest})
        if size is None:
            return None
        total += size
    return total


def image_sizes(
    call,
    account: str,
    region: str,
    repository: str,
    digests: list[str] | None = None,
) -> dict[str, int | None]:
    """{digest: bytes or None} for the requested digests, or for the whole repository."""
    ttl = cache_seconds()
    key = (account, region, repository)
    wanted = list(digests or [])
    if ttl:
        with LOCK:
            held = CACHE.get(key)
        if held and held[0] > time.time() and all(item in held[1] for item in wanted):
            sizes = held[1]
            return {item: sizes[item] for item in wanted} if wanted else dict(sizes)

    found = _manifests(call, account, region, repository)
    index = _layer_sizes(found)
    sizes = {digest: _size(digest, found, index) for digest in found}
    if ttl:
        with LOCK:
            CACHE[key] = (time.time() + ttl, sizes)
    return {item: sizes.get(item) for item in wanted} if wanted else sizes


def clear_cache() -> None:
    """Forget every cached repository (a test hook, and what a restart does anyway)."""
    with LOCK:
        CACHE.clear()
