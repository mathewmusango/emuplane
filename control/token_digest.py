#!/usr/bin/env python3
"""One keyed digest for the API bearer token, shared by the CLI and the request path."""

from __future__ import annotations

import hashlib
import hmac

# The token is the HMAC key and this label is the message: a keyed one-way function,
# not a bare hash of the secret. The token is 256-bit random, so a password KDF's work
# factor buys nothing; domain separation is the property the store needs.
LABEL = b"emuplane-api-token"


def digest(token: str) -> str:
    return hmac.new(token.encode(), LABEL, hashlib.sha256).hexdigest()
