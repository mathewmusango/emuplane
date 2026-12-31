"""CloudShell: a browser terminal that acts as the signed-in account through the gateway."""

from __future__ import annotations

import hashlib
import os
import pty
import resource
import select
import shutil
import signal
import struct
import subprocess
import tempfile
import threading
import time
import uuid

from core.state import aws_call, client_endpoint, xml_value

SHELL_TTL_SECONDS = 3600
SHELL_IDLE_SECONDS = 900
MAX_OWNER_SESSIONS = 2
MAX_SESSIONS = 16
MAX_INPUT = 8192
MAX_READ = 256 * 1024
MAX_FILE_BYTES = 64 * 1024 * 1024


class ShellError(RuntimeError):
    """A session could not start or was not found."""


class Session:
    def __init__(self, session_id, account, region, owner, principal, home, endpoint, proc, master, expires):
        self.id = session_id
        self.account = account
        self.region = region
        self.owner = owner
        self.principal = principal
        self.home = home
        self.endpoint = endpoint
        self.proc = proc
        self.master = master
        self.created = time.time()
        self.last_active = self.created
        self.expires = expires
        self.io_lock = threading.Lock()


SESSIONS: dict[str, Session] = {}
LOCK = threading.RLock()
_REAPER: threading.Thread | None = None


def owner_key(token: str, account: str = "") -> str:
    """Who owns a shell session: the console session token, or the bearer-token caller's account."""
    if token:
        return "session:" + hashlib.sha256(token.encode()).hexdigest()[:24]
    return "bearer:" + account


def _mint_credentials(account: str, region: str, principal: str) -> dict:
    """A short-lived session for the signed-in principal, minted through the gateway."""
    status, body = aws_call(
        account,
        region,
        "sts",
        action="GetSessionToken",
        params={"DurationSeconds": str(SHELL_TTL_SECONDS)},
        version="2011-06-15",
        principal=principal,
    )
    fields = {
        "key": xml_value(body, "AccessKeyId"),
        "secret": xml_value(body, "SecretAccessKey"),
        "token": xml_value(body, "SessionToken"),
    }
    if status != 200 or not all(fields.values()):
        message = xml_value(body, "Message") or f"status {status}"
        raise ShellError(f"could not mint a session credential: {message}")
    return fields


def _limits() -> None:
    for limit, value in (
        (resource.RLIMIT_CORE, 0),
        (resource.RLIMIT_NOFILE, 64),
        (resource.RLIMIT_FSIZE, MAX_FILE_BYTES),
    ):
        try:
            soft, hard = resource.getrlimit(limit)
            ceiling = value if hard == resource.RLIM_INFINITY else min(value, hard)
            resource.setrlimit(limit, (ceiling, hard))
        except (OSError, ValueError):
            continue


def _shell_program() -> str:
    return shutil.which("bash") or shutil.which("sh") or "/bin/sh"


def _child_setup() -> None:
    _limits()
    # Claim the pty as the child's controlling terminal so job control works and ash does not warn.
    try:
        import fcntl
        import termios

        fcntl.ioctl(0, termios.TIOCSCTTY, 0)
    except (ImportError, OSError):
        pass


def _spawn(account: str, region: str, credentials: dict, endpoint: str, home: str):
    master, slave = pty.openpty()
    env = {
        "PATH": "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
        "HOME": home,
        "TERM": "dumb",
        "LANG": "C.UTF-8",
        "TZ": "UTC",
        "AWS_ACCESS_KEY_ID": credentials["key"],
        "AWS_SECRET_ACCESS_KEY": credentials["secret"],
        "AWS_SESSION_TOKEN": credentials["token"],
        "AWS_DEFAULT_REGION": region,
        "AWS_REGION": region,
        "AWS_ENDPOINT_URL": endpoint,
        "AWS_EC2_METADATA_DISABLED": "true",
        "AWS_PAGER": "",
        "EP_CLOUD_SHELL": "1",
    }
    try:
        proc = subprocess.Popen(
            [_shell_program(), "-i"],
            stdin=slave,
            stdout=slave,
            stderr=slave,
            cwd=home,
            env=env,
            close_fds=True,
            start_new_session=True,
            preexec_fn=_child_setup,
        )
    except OSError as exc:
        os.close(master)
        os.close(slave)
        raise ShellError(f"could not start the shell: {exc}") from exc
    os.close(slave)
    # A window size keeps line editors and pagers from dividing by zero.
    try:
        import fcntl
        import termios

        fcntl.ioctl(master, termios.TIOCSWINSZ, struct.pack("HHHH", 30, 110, 0, 0))
    except (ImportError, OSError):
        pass
    os.set_blocking(master, False)
    return proc, master


def _end(session: Session) -> None:
    try:
        os.killpg(session.proc.pid, signal.SIGTERM)
    except (OSError, ProcessLookupError):
        pass
    try:
        session.proc.wait(timeout=1)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(session.proc.pid, signal.SIGKILL)
        except (OSError, ProcessLookupError):
            pass
        try:
            session.proc.wait(timeout=1)
        except subprocess.TimeoutExpired:
            pass
    try:
        os.close(session.master)
    except OSError:
        pass
    shutil.rmtree(session.home, ignore_errors=True)


def _expired(session: Session, now: float | None = None) -> bool:
    now = time.time() if now is None else now
    return now > session.expires or now - session.last_active > SHELL_IDLE_SECONDS


def _reap() -> None:
    with LOCK:
        sessions = list(SESSIONS.values())
    for session in sessions:
        if _expired(session) or session.proc.poll() is not None:
            _remove(session)


def _remove(session: Session) -> None:
    with LOCK:
        if SESSIONS.get(session.id) is session:
            SESSIONS.pop(session.id, None)
    _end(session)


def _ensure_reaper() -> None:
    global _REAPER
    if _REAPER is not None:
        return
    def loop() -> None:
        while True:
            time.sleep(30)
            try:
                _reap()
            except Exception:  # keep the reaper alive
                pass
    _REAPER = threading.Thread(target=loop, name="cloudshell-reaper", daemon=True)
    _REAPER.start()


def purge() -> None:
    _reap()


def start(account: str, region: str, owner: str, principal: str = "") -> dict:
    """Start one PTY session signed as the account; return its summary, never its credentials."""
    _ensure_reaper()
    _reap()
    with LOCK:
        mine = sorted(
            (s for s in SESSIONS.values() if s.owner == owner), key=lambda s: s.created
        )
        doomed = []
        while len(mine) >= MAX_OWNER_SESSIONS:
            oldest = mine.pop(0)
            SESSIONS.pop(oldest.id, None)
            doomed.append(oldest)
        if len(SESSIONS) >= MAX_SESSIONS:
            raise ShellError("CloudShell is at capacity; try again shortly")
    # A stale session from a closed tab is ended rather than blocking the new one.
    for session in doomed:
        _end(session)
    credentials = _mint_credentials(account, region, principal)
    endpoint = client_endpoint()
    home = tempfile.mkdtemp(prefix="emuplane-shell-")
    os.chmod(home, 0o700)
    try:
        proc, master = _spawn(account, region, credentials, endpoint, home)
    except ShellError:
        shutil.rmtree(home, ignore_errors=True)
        raise
    session = Session(
        uuid.uuid4().hex,
        account,
        region,
        owner,
        principal or "root",
        home,
        endpoint,
        proc,
        master,
        time.time() + SHELL_TTL_SECONDS,
    )
    with LOCK:
        SESSIONS[session.id] = session
    return {
        "id": session.id,
        "account": session.account,
        "region": session.region,
        "endpoint": session.endpoint,
        "principal": session.principal,
        "ttl": SHELL_TTL_SECONDS,
        "idle_timeout": SHELL_IDLE_SECONDS,
    }


def _drain(session: Session, wait: float) -> bytes:
    output = bytearray()
    deadline = time.time() + wait
    while True:
        timeout = max(0.0, deadline - time.time()) if wait else 0.0
        try:
            ready, _, _ = select.select([session.master], [], [], timeout)
        except (OSError, ValueError):
            break
        if not ready:
            if not wait or time.time() >= deadline:
                break
            continue
        try:
            chunk = os.read(session.master, 65536)
        except BlockingIOError:
            break
        except OSError:
            chunk = b""
        if not chunk:
            break
        output.extend(chunk)
        wait = 0.0
        if len(output) >= MAX_READ:
            break
    return bytes(output)


def _file_name(name: str) -> str:
    """A plain file name inside the session home, never a path."""
    name = str(name or "").strip()
    if not name or name in (".", "..") or len(name) > 255:
        raise ShellError("a file name is required")
    if any(ch in name for ch in ("/", "\\", "\x00")):
        raise ShellError("a file name cannot contain a path")
    return name


def _live_session(session_id: str, owner: str) -> Session:
    with LOCK:
        session = SESSIONS.get(session_id)
    if session is None or session.owner != owner:
        raise ShellError("no such CloudShell session")
    if _expired(session) or session.proc.poll() is not None:
        _remove(session)
        raise ShellError("no such CloudShell session")
    return session


def _session_path(session: Session, name: str) -> tuple[str, str]:
    clean = _file_name(name)
    home = os.path.realpath(session.home)
    path = os.path.realpath(os.path.join(home, clean))
    if not path.startswith(home + os.sep):
        raise ShellError("a file name cannot leave the session home")
    return clean, path


def write_file(session_id: str, owner: str, name: str, data: bytes) -> dict:
    """Write one uploaded file into the session home."""
    session = _live_session(session_id, owner)
    clean, path = _session_path(session, name)
    if len(data) > MAX_FILE_BYTES:
        raise ShellError(f"file is larger than {MAX_FILE_BYTES // (1024 * 1024)} MB")
    session.last_active = time.time()
    with open(path, "wb") as handle:
        handle.write(data)
    return {"ok": True, "name": clean, "size": len(data)}


def read_file(session_id: str, owner: str, name: str) -> tuple[str, bytes]:
    """Serve one file from the session home back to the console."""
    session = _live_session(session_id, owner)
    clean, path = _session_path(session, name)
    if not os.path.isfile(path):
        raise ShellError("no such file in this CloudShell session")
    if os.path.getsize(path) > MAX_FILE_BYTES:
        raise ShellError(f"file is larger than {MAX_FILE_BYTES // (1024 * 1024)} MB")
    session.last_active = time.time()
    with open(path, "rb") as handle:
        return clean, handle.read()


def io(session_id: str, owner: str, data: str = "") -> dict:
    """Write keystrokes to the PTY and return what it printed since the last read."""
    with LOCK:
        session = SESSIONS.get(session_id)
    if session is None or session.owner != owner:
        raise ShellError("no such CloudShell session")
    with session.io_lock:
        if _expired(session):
            _remove(session)
            return {"output": "", "alive": False, "exit": None, "error": "session expired"}
        session.last_active = time.time()
        if data:
            try:
                os.write(session.master, data[:MAX_INPUT].encode("utf-8", "replace"))
            except OSError:
                pass
        output = _drain(session, 0.12 if data else 0.0)
        status = session.proc.poll()
        if status is not None:
            output += _drain(session, 0.0)
            _remove(session)
            return {
                "output": output.decode("utf-8", "replace"),
                "alive": False,
                "exit": status,
                "error": "",
            }
    return {"output": output.decode("utf-8", "replace"), "alive": True, "exit": None, "error": ""}


def stop(session_id: str, owner: str) -> bool:
    with LOCK:
        session = SESSIONS.get(session_id)
    if session is None or session.owner != owner:
        return False
    _remove(session)
    return True


def end_owner(owner: str) -> int:
    """Tear down every session a sign-in owns, e.g. on sign-out."""
    with LOCK:
        ended = [s for s in SESSIONS.values() if s.owner == owner]
    for session in ended:
        _remove(session)
    return len(ended)


def end_token(token: str) -> int:
    if not token:
        return 0
    return end_owner(owner_key(token))
