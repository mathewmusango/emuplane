#!/usr/bin/env python3
"""Reset a principal's password from the host: `password.py <principal> [--account REF] [--password VALUE | --link]`."""

from __future__ import annotations

import os
import secrets
import sys
import tempfile

import app  # the live stores and the same revocation the API uses


def resolve(name: str, account_ref: str) -> tuple[str, dict] | None:
    """`(account, record)`: the account named, or the only one holding that principal."""
    accounts = []
    if account_ref:
        account = app.ACCOUNTS.by_ref(account_ref)
        accounts = [account] if account is not None else []
    else:
        accounts = [
            account
            for account in app.ACCOUNTS.accounts.values()
            if app.ACCOUNTS._key(name) in (account.get("users") or {})
        ]
    for account in accounts:
        record = app.USERS.get(account["account_id"], name)
        if record is not None:
            return account["account_id"], record
    return None


def write_generated(password: str) -> str:
    """Write the generated password to a fresh `0600` file and return the path."""
    handle, path = tempfile.mkstemp(prefix="emuplane-password-", suffix=".txt")
    try:
        with os.fdopen(handle, "w", encoding="utf-8") as stream:
            stream.write(password + "\n")
    except OSError:
        os.unlink(path)
        raise
    return path


def main() -> int:
    args = sys.argv[1:]
    if not args or args[0].startswith("-"):
        print(__doc__, file=sys.stderr)
        return 2
    username = args[0]
    account_ref = ""
    if "--account" in args:
        index = args.index("--account")
        account_ref = args[index + 1] if index + 1 < len(args) else ""
        if not account_ref:
            print("--account needs an account id or name", file=sys.stderr)
            return 2

    supplied = ""
    if "--password" in args:
        index = args.index("--password")
        supplied = args[index + 1] if index + 1 < len(args) else ""
        if not supplied:
            print("--password needs a value", file=sys.stderr)
            return 2
    if supplied and len(supplied) < 8:
        print("the password must be at least 8 characters", file=sys.stderr)
        return 1

    found = resolve(username, account_ref)
    if found is None:
        hint = (
            "no such principal in that account"
            if account_ref
            else f"no such principal: {username} (name the account with --account)"
        )
        print(hint, file=sys.stderr)
        return 1
    account_id, record = found

    if "--link" in args:
        token = app.mint_reset(record["username"], account_id)
        base = app.console_address(app.CONSOLE_URL)
        print(f"{base}/reset?token={token}")
        print(
            f"one-time link for {record['username']} in {account_id}, valid "
            f"{app.RESET_SECONDS // 60} min — it is not retrievable again",
            file=sys.stderr,
        )
        return 0

    password = supplied or secrets.token_urlsafe(12)
    was_suspended = bool((app.ACCOUNTS.by_ref(account_id) or {}).get("status") == "suspended")
    app.reset_password(account_id, record["username"], password)
    if was_suspended:
        print(f"account {account_id} reopened by the root password reset")
    print(f"password reset for {record['username']} in {account_id}")
    if not supplied:
        path = write_generated(password)
        print(f"new password written to {path} (mode 0600; delete it after use)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
