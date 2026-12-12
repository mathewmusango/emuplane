"""The shared bits of the client surface tests: one account, one path-style S3 config."""

from __future__ import annotations

from botocore.config import Config

# The account the in-process suite signs as; a lab sweep signs as its own.
ACCOUNT = "111111111111"


def path_style() -> Config:
    """S3's path addressing: the bucket is a path segment, which is what this deployment serves."""
    return Config(
        retries={"max_attempts": 0},
        connect_timeout=5,
        read_timeout=60,
        s3={"addressing_style": "path"},
    )
