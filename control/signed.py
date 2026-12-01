"""Compatibility shim: the implementation moved to `core/signed.py`.

Flat imports (`import signed`) stay working until every caller moves to `control.core`.
"""

from core.signed import *  # noqa: F401,F403
