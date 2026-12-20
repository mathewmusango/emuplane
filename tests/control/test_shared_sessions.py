"""Sessions and pending sign-in steps are store-backed, so replicas share them."""

from __future__ import annotations

import http.client

ACCOUNT_A = "333333333333"
ACCOUNT_B = "444444444444"


def _clear_replica(state) -> None:
    state.SESSIONS.clear()
    state.SESSIONS_SEEN.clear()


def test_a_session_minted_on_one_replica_resolves_on_another(state):
    token = state.new_session("alice", ACCOUNT_A, "root", "a")
    _clear_replica(state)
    info = state.session_info(token)
    assert info is not None
    assert info["user"] == "alice"
    assert info["account"] == ACCOUNT_A


def test_a_deleted_session_stops_resolving_after_the_cache_window(state, monkeypatch):
    token = state.new_session("bob", ACCOUNT_A, "root", "a")
    assert state.session_info(token) is not None
    state.DB.delete("sessions", state.session_key(token))
    monkeypatch.setattr(state, "SESSION_CACHE_SECONDS", 0)
    assert state.session_info(token) is None


def test_delete_session_removes_the_store_row(state):
    token = state.new_session("bob", ACCOUNT_A, "root", "a")
    state.delete_session(token)
    _clear_replica(state)
    assert state.session_info(token) is None


def test_purge_sessions_scans_the_store(state):
    first = state.new_session("alice", ACCOUNT_A, "root", "a")
    second = state.new_session("alice", ACCOUNT_A, "iam", "a")
    other = state.new_session("carol", ACCOUNT_B, "root", "b")
    _clear_replica(state)
    state.purge_sessions(ACCOUNT_A)
    assert state.session_info(first) is None
    assert state.session_info(second) is None
    assert state.session_info(other) is not None


def test_purge_user_sessions_scans_the_store(state):
    keep = state.new_session("alice", ACCOUNT_A, "root", "a")
    drop = state.new_session("bob", ACCOUNT_A, "iam", "a")
    _clear_replica(state)
    state.purge_user_sessions(ACCOUNT_A, "bob")
    assert state.session_info(drop) is None
    assert state.session_info(keep) is not None


def test_mfa_pending_is_shared_and_consumed_once(state):
    token = state.mint_mfa_pending(
        {"user": "alice", "account": ACCOUNT_A, "role": "root"}
    )
    _clear_replica(state)
    pending = state.read_mfa_pending(token)
    assert pending is not None
    assert pending["user"] == "alice"
    state.drop_mfa_pending(token)
    assert state.read_mfa_pending(token) is None


def test_expired_pending_mfa_is_refused(state, monkeypatch):
    monkeypatch.setattr(state, "MFA_PENDING_SECONDS", -1)
    token = state.mint_mfa_pending(
        {"user": "alice", "account": ACCOUNT_A, "role": "root"}
    )
    assert state.read_mfa_pending(token) is None


def test_password_reset_pending_is_shared_and_consumed_once(state):
    token = state.mint_password_reset(ACCOUNT_A, "alice", "a")
    _clear_replica(state)
    pending = state.read_password_reset(token)
    assert pending is not None
    assert pending["user"] == "alice"
    assert state.consume_password_reset(token) == pending
    assert state.read_password_reset(token) is None


def test_logout_deletes_the_store_row(console, state):
    token = state.new_session("carol", ACCOUNT_A, "root", "a")
    key = state.session_key(token)
    assert state.DB.get("sessions", key)
    name, _, port = console.partition(":")
    connection = http.client.HTTPConnection(name, int(port), timeout=15)
    try:
        connection.request(
            "GET", "/logout", headers={"Cookie": f"emuplane_session={token}"}
        )
        response = connection.getresponse()
        response.read()
        assert response.status == 302
    finally:
        connection.close()
    assert state.DB.get("sessions", key) is None
    assert state.session_info(token) is None
