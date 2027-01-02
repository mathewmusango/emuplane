"""The console and the control API on :4570."""

from __future__ import annotations

from core.state import *  # noqa: F401,F403
from core.state import _bucket_claim  # noqa: F401
from core import metrics, traces
from core.log_gate import emit
from core.observability import debug_line, log_line, request_id_from_headers

# The console's own modules live here, not in the shared layer, so a gateway-only image omits them.
import accesspoints
import buckets
import console
import ecr_sizes
import mail
import roles
import s3extra
import shell
import totp

def _generate_password() -> str:
    """A generated console password with every character class and no ambiguous glyphs."""
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%"
    while True:
        value = "".join(secrets.choice(alphabet) for _ in range(20))
        if (
            any(ch.isupper() for ch in value)
            and any(ch.islower() for ch in value)
            and any(ch.isdigit() for ch in value)
            and any(ch in "!@#$%" for ch in value)
        ):
            return value


def root_email_of(account: dict) -> str:
    """The address on an account's root principal: the account's own email."""
    for entry in (account.get("users") or {}).values():
        if entry.get("role") != "root":
            continue
        record = USERS.get(account["account_id"], entry.get("username", "")) or {}
        if record.get("email"):
            return record["email"]
    return ""


class ControlHandler(SafeHeaders, BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    # Set per request; a keep-alive connection reuses this handler instance.
    _body_buffer = None

    def _console_request_id(self) -> str:
        if not getattr(self, "_amzn_request_id", ""):
            self._amzn_request_id = request_id_from_headers(self.headers)
        return self._amzn_request_id

    def log_message(self, fmt: str, *args) -> None:
        line = fmt % args
        if "/readyz" in line or "/health" in line or "/metrics" in line or "/api/shell/io" in line:
            return
        log_line("control", line, self._console_request_id())

    def _json(self, status: int, payload, cookie: str = "") -> None:
        body = json.dumps(payload, indent=2).encode()
        self.send_response(status)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Content-Type", "application/json")
        if cookie:
            self.send_header("Set-Cookie", cookie.replace("\n", "").replace("\r", ""))
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _page(self, body: str, status: int = 200) -> None:
        payload = body.encode()
        self.send_response(status)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        # These pages carry a form and change with every build, so they are never cached.
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def _bytes(
        self,
        payload: bytes,
        content_type: str,
        status: int = 200,
        filename: str = "",
        inline: bool = False,
    ) -> None:
        """One object's bytes: an attachment when `filename` is given, a bare file when `inline`."""
        self.send_response(status)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Content-Type", content_type or "application/octet-stream")
        self.send_header("Content-Length", str(len(payload)))
        if filename and not inline:
            disposition = "attachment; filename*=UTF-8''" + quote(filename, safe="")
            self.send_header(
                "Content-Disposition",
                disposition.replace("\n", "").replace("\r", ""),
            )
        if inline:
            # A bare file is still a document: no scripts, and no guessing the type.
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("Content-Security-Policy", "sandbox")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def _send_metrics(self) -> None:
        status, headers, payload = metrics.http_response(self.headers.get("Authorization", ""))
        self.send_response(status)
        self.send_header("x-amzn-requestid", self._console_request_id())
        for key, value in headers:
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(payload)

    def _spa(self) -> None:
        payload = spa_index()
        if payload is None:
            return self._page(
                "<!doctype html><meta charset=utf-8><title>Emuplane</title>"
                "<body style='font:15px system-ui;padding:2rem;background:#0f1b2d;color:#e6edf7'>"
                "<h1>Console not built</h1><p>Run <code>npm install &amp;&amp; npm run build</code>"
                " in <code>web/</code>, then restart this container.</p>"
                "<p>The server-rendered pages are still at <a style='color:#7cc4ff' href='"
                + console_path("/classic")
                + "'>/classic</a>.</p>",
                503,
            )
        self.send_response(200)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(payload)

    def _asset(self, url_path: str) -> None:
        found = static_asset(url_path)
        if found is None:
            return self._json(404, {"error": "asset not found"})
        payload, content_type = found
        # Hashed build output is immutable; the brand files keep their name and revalidate.
        brand = url_path in ICON_ASSETS or url_path.startswith("/backends/")
        cache = (
            "public, max-age=86400"
            if brand or url_path == "/emuplane.png"
            else "public, max-age=31536000, immutable"
        )
        self.send_response(200)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(payload)))
        self.send_header("Cache-Control", cache)
        self.end_headers()
        self.wfile.write(payload)

    def _cookies(self) -> dict[str, str]:
        cookies = {}
        for part in self.headers.get("Cookie", "").split(";"):
            key, _, value = part.strip().partition("=")
            if key:
                cookies[key] = value
        return cookies

    def _session_token(self) -> str:
        # A tab pinned to an identity sends its own token; without one the shared cookie decides.
        pinned = (self.headers.get("X-Emuplane-Session") or "").strip()
        if pinned:
            return pinned
        for part in self.headers.get("Cookie", "").split(";"):
            key, _, value = part.strip().partition("=")
            if key == "emuplane_session":
                return value
        return ""

    def _authenticated(self) -> bool:
        token = self._session_token()
        if token and session_ok(token):
            return True
        header = self.headers.get("Authorization", "")
        if not header.lower().startswith("bearer "):
            return False
        return bearer_ok(header[7:].strip())

    def _require_admin(self) -> bool:
        if self._authenticated():
            return True
        self._json(401, {"error": "authentication required"})
        return False

    def _caller(self) -> dict:
        """The signed-in principal, or {} for a bearer-token caller."""
        return session_info(self._session_token()) or {}

    @staticmethod
    def _platform(info: dict) -> bool:
        """Cross-tenant access belongs to the deployment's bearer token, never to a login."""
        return not info

    def _can_touch(self, info: dict, account: str) -> bool:
        return self._platform(info) or account == info.get("account")

    @staticmethod
    def _principal_calls(info: dict):
        """The console's calls wrapped to sign as the signed-in principal."""
        user = info.get("user") or ""

        def call(account, region, service, **kw):
            return aws_call(account, region, service, principal=user, **kw)

        def rest(service, account, region, method, path, body="", headers=None, with_headers=False):
            if with_headers:
                status, reply_headers, payload = signed_rest_raw(
                    service, account, region, method, path, body, headers, principal=user
                )
                return status, payload.decode(errors="replace"), reply_headers
            return signed_rest(
                service, account, region, method, path, body, headers, principal=user
            )

        return call, rest

    @staticmethod
    def _api_path(path: str) -> str:
        prefix = f"/api/{API_VERSION}"
        if path.startswith(prefix):
            return "/api" + path[len(prefix) :]
        return path

    def _redirect(self, location: str) -> None:
        self.send_response(302)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Location", console_path(str(location)).replace("\n", "").replace("\r", ""))
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _logout(self) -> None:
        token = self._session_token()
        if token:
            shell.end_token(token)
            delete_session(token)
        self.send_response(302)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Location", console_path("/login"))
        self.send_header(
            "Set-Cookie",
            "emuplane_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
        )
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _auth_login(self) -> None:
        """JSON sign-in for the console's own screens, minting the same session cookie as before."""
        payload = self._body()
        mode = str(payload.get("mode") or "root").strip().lower()
        password = str(payload.get("password") or "")
        if mode not in {"root", "iam"}:
            return self._json(400, {"error": "user type must be root or iam"})
        if not password:
            return self._json(400, {"error": "Enter your password."})

        if mode == "root":
            identifier = str(payload.get("email") or "").strip()
            if not identifier:
                return self._json(
                    400, {"error": "Enter the email address for the account."}
                )
            user = USERS.find_by_email(identifier)
            if user is None:
                # An account provisioned without an address signs in by its account name.
                account = ACCOUNTS.by_ref(identifier)
                if account is not None:
                    user = USERS.get(account["account_id"], "root")
            if user is None:
                time.sleep(0.4)
                return self._json(
                    401, {"error": "That email address and password do not match."}
                )
            account_id = user.get("account_id", "")
            username = user["username"]
        else:
            reference = str(payload.get("account") or "").strip()
            username = str(payload.get("username") or "").strip()
            if not reference or not username:
                return self._json(
                    400, {"error": "Enter the account and the IAM username."}
                )
            account = ACCOUNTS.by_ref(reference)
            user = USERS.get(account["account_id"], username) if account else None
            if account is None or user is None:
                time.sleep(0.4)
                return self._json(
                    401, {"error": "That account, username and password do not match."}
                )
            account_id = account["account_id"]

        record = USERS.verify(account_id, username, password)
        if record is None:
            time.sleep(0.4)
            return self._json(401, {"error": "That password does not match."})
        account = ACCOUNTS.by_ref(record["account_id"])
        principal = ((account or {}).get("users") or {}).get(ACCOUNTS._key(username))
        if account is not None and principal is None:
            # The account was cached before this principal existed; read the table once more.
            ACCOUNTS._load()
            account = ACCOUNTS.by_ref(record["account_id"])
            principal = ((account or {}).get("users") or {}).get(ACCOUNTS._key(username))
        if account is None or principal is None:
            return self._json(
                500, {"error": "This user has no account record; sign up again."}
            )
        if account.get("disabled"):
            return self._json(403, {"error": "This account is disabled."})
        if principal.get("role") == "root" and not account.get(
            "root_credentials_enabled", True
        ):
            return self._json(
                403, {"error": "Root credentials for this account are disabled."}
            )
        if record.get("console_enabled", True) is False:
            return self._json(
                403, {"error": "Console sign-in is disabled for this user."}
            )
        if principal.get("mfa_enabled"):
            # The password is right; the second factor is a separate, short-lived step.
            mfa_token = mint_mfa_pending(
                {
                    "user": username,
                    "account": account["account_id"],
                    "role": principal["role"],
                    "alias": account["alias"],
                    "multi": bool(payload.get("multi")),
                }
            )
            return self._json(
                200,
                {
                    "ok": True,
                    "mfa_required": True,
                    "mfa_token": mfa_token,
                    "user": username,
                    "account": account["account_id"],
                    "alias": account["alias"],
                    "role": principal["role"],
                },
            )
        if record.get("password_reset_required"):
            return self._json(
                200,
                {
                    "ok": True,
                    "mfa_required": False,
                    "password_reset_required": True,
                    "reset_token": mint_password_reset(
                        account["account_id"],
                        username,
                        account["alias"],
                        principal["role"],
                    ),
                    "user": username,
                    "account": account["account_id"],
                    "alias": account["alias"],
                    "role": principal["role"],
                },
            )

        token = new_session(
            username, account["account_id"], principal["role"], account["alias"]
        )
        answer = {
            "ok": True,
            "mfa_required": False,
            "user": username,
            "account": account["account_id"],
            "alias": account["alias"],
            "role": principal["role"],
        }
        if payload.get("multi"):
            # Opt-in: only ever returned on request, so the browser can switch back without a password.
            answer["token"] = token
        self._json(
            200,
            answer,
            cookie=(
                f"emuplane_session={token}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _auth_mfa(self) -> None:
        """Finish a sign-in that owes a code: verify the TOTP and mint the session."""
        payload = self._body()
        token = str(payload.get("mfa_token") or payload.get("token") or "").strip()
        code = str(payload.get("code") or "").strip()
        pending = read_mfa_pending(token)
        if pending is None:
            return self._json(
                400, {"error": "This sign-in request expired. Sign in again."}
            )
        account = ACCOUNTS.by_ref(pending["account"])
        principal = ((account or {}).get("users") or {}).get(
            ACCOUNTS._key(pending["user"])
        )
        if principal is None or not principal.get("mfa_enabled"):
            drop_mfa_pending(token)
            return self._json(400, {"error": "MFA is not enabled for this user."})
        if not totp.matches(principal.get("mfa_secret", ""), code):
            return self._json(
                401, {"error": "That code is not valid. Try the next one."}
            )
        drop_mfa_pending(token)
        record = USERS.get(account["account_id"], pending["user"]) or {}
        if record.get("password_reset_required"):
            return self._json(
                200,
                {
                    "ok": True,
                    "mfa_required": False,
                    "password_reset_required": True,
                    "reset_token": mint_password_reset(
                        account["account_id"],
                        pending["user"],
                        account["alias"],
                        principal["role"],
                    ),
                    "user": pending["user"],
                    "account": account["account_id"],
                    "alias": account["alias"],
                    "role": principal["role"],
                },
            )
        session = new_session(
            pending["user"], account["account_id"], principal["role"], account["alias"]
        )
        answer = {
            "ok": True,
            "mfa_required": False,
            "user": pending["user"],
            "account": account["account_id"],
            "alias": account["alias"],
            "role": principal["role"],
        }
        if pending.get("multi"):
            answer["token"] = session
        self._json(
            200,
            answer,
            cookie=(
                f"emuplane_session={session}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _auth_reset_password(self) -> None:
        """Finish a required password reset: set the new password, then mint the session."""
        payload = self._body()
        token = str(payload.get("token") or payload.get("reset_token") or "").strip()
        password = str(payload.get("password") or "")
        pending = read_password_reset(token)
        if pending is None:
            return self._json(
                400, {"error": "That password reset request expired. Sign in again."}
            )
        if len(password) < 8:
            return self._json(
                400, {"error": "The new password must be at least 8 characters."}
            )
        account_id = pending["account"]
        username = pending["user"]
        if not USERS.exists(account_id, username):
            return self._json(404, {"error": "That account no longer exists."})
        if USERS.matches(account_id, username, password):
            return self._json(
                400, {"error": "Choose a new password, not the one you just used."}
            )
        reset_password(account_id, username, password, reset_required=False)
        consume_password_reset(token)
        account = ACCOUNTS.by_ref(account_id)
        principal = ((account or {}).get("users") or {}).get(ACCOUNTS._key(username))
        if account is None or principal is None:
            return self._json(
                400, {"error": "This user has no account record; sign up again."}
            )
        session = new_session(
            username, account_id, principal["role"], account["alias"]
        )
        answer = {
            "ok": True,
            "mfa_required": False,
            "user": username,
            "account": account_id,
            "alias": account["alias"],
            "role": principal["role"],
        }
        self._json(
            200,
            answer,
            cookie=(
                f"emuplane_session={session}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _auth_switch(self) -> None:
        """Adopt an identity the browser holds a live session token for; a dead one is refused."""
        payload = self._body()
        token = str(payload.get("token") or "").strip()
        info = session_info(token) if token else None
        if info is None:
            return self._json(401, {"error": "that identity is no longer signed in"})
        # Mint a fresh token for the identity being switched to; the request's token is never echoed.
        switched = new_session(
            str(info.get("user") or ""),
            str(info.get("account") or ""),
            str(info.get("role") or "root"),
            str(info.get("alias") or ""),
            via=str(info.get("via") or "local"),
        )
        answer = {
            "ok": True,
            "user": info.get("user"),
            "account": info.get("account"),
            "alias": info.get("alias"),
            "role": info.get("role"),
        }
        if payload.get("tab"):
            # A pinned tab keeps its own session; the shared cookie stays as the other tabs left it.
            answer["token"] = switched
            return self._json(200, answer)
        return self._json(
            200,
            answer,
            cookie=(
                f"emuplane_session={switched}; Path=/; Max-Age={SESSION_SECONDS}; "
                "HttpOnly; SameSite=Lax"
            ),
        )

    def _auth_logout(self) -> None:
        """End this session, this principal's sessions, or every session in the account."""
        token = self._session_token()
        info = session_info(token) or {} if token else {}
        scope = str(self._body().get("scope") or "session").strip().lower()
        if scope not in {"session", "user", "account"}:
            return self._json(400, {"error": "scope must be session, user or account"})
        if scope == "account" and (info.get("role") or "").lower() != "root":
            return self._json(
                403, {"error": "only the account root can sign out every session in the account"}
            )
        if token:
            shell.end_token(token)
        if scope == "user" and info:
            purge_user_sessions(info.get("account", ""), info.get("user", ""))
        elif scope == "account" and info:
            purge_sessions(info.get("account", ""))
        elif token:
            delete_session(token)
        return self._json(200, {"ok": True, "scope": scope})

    def _signup(self) -> None:
        """Create an account and sign in; the first one becomes the platform owner."""
        if not SETTINGS.get("signup_enabled", True):
            return self._page(
                self._signup_page({"form": "Sign-up is disabled on this lab."}), 403
            )
        form = self._form()
        account_name = (form.get("account") or "").strip()
        email = (form.get("email") or "").strip()
        password = form.get("password") or ""
        confirm = form.get("confirm") or ""
        errors: dict[str, str] = {}
        if not account_name:
            errors["account"] = "An account name is required."
        elif not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", account_name):
            errors["account"] = (
                "An account name is 3-32 characters: letters, digits, dot, dash "
                "or underscore."
            )
        elif ACCOUNTS.alias_taken(account_name):
            errors["account"] = (
                "An account with that name already exists. Choose another account "
                "name."
            )
        if not email:
            errors["email"] = "An email address is required."
        elif not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email):
            errors["email"] = "That email address does not look right."
        elif USERS.all_by_email(email):
            errors["email"] = (
                "That email address already belongs to a principal. One address, one "
                "sign-in."
            )
        if len(password) < 8:
            errors["password"] = "Password must be at least 8 characters."
        elif password != confirm:
            errors["confirm"] = "The passwords do not match."
        if errors:
            return self._page(self._signup_page(errors, email, account_name), 400)

        account, principal = ACCOUNTS.create("root", account_name)
        USERS.create(
            "root",
            email,
            password,
            account["account_id"],
            principal.get("role", "root"),
        )
        try:
            ensure_default_vpc_route(account["account_id"])
        except Exception:  # noqa: BLE001 - a new account must not fail because the emulator is away
            pass
        session = new_session(
            principal["username"],
            account["account_id"],
            principal["role"],
            account["alias"],
        )
        self.send_response(302)
        self.send_header("x-amzn-requestid", self._console_request_id())
        self.send_header("Location", console_path("/").rstrip("/") or "/")
        self.send_header(
            "Set-Cookie",
            f"emuplane_session={session}; Path=/; Max-Age={SESSION_SECONDS}; "
            "HttpOnly; SameSite=Lax",
        )
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _auth_layout(
        self, title: str, body: str, logo: bool | None = None
    ) -> str:
        """The shell every server-rendered auth page sits in."""
        if logo is None:
            logo = True
        mark = (
            f'<img class="brand-mark" src="{console_path("/emuplane.png")}" alt="Emuplane" '
            'width="72" height="72">'
            if logo
            else ""
        )
        return f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)} · Emuplane</title>{ICON_LINKS}<style>{AUTH_STYLE}</style>
</head><body><main class="auth-card">
<div class="theme" id="theme-toggle">
  <button type="button" aria-label="Toggle colour theme" title="Toggle colour theme">
    <span class="icon-sun">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round">
        <circle cx="12" cy="12" r="4"></circle>
        <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>
      </svg>
    </span>
    <span class="icon-moon">
      <svg width="21" height="21" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2" stroke-linecap="round"
           stroke-linejoin="round">
        <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"></path>
      </svg>
    </span>
  </button>
</div>
{mark}
{body}</main><script>{AUTH_THEME_SCRIPT}</script><script>{AUTH_REVEAL_SCRIPT}</script></body></html>"""

    def _signup_page(
        self,
        errors: dict[str, str] | None = None,
        email: str = "",
        account: str = "",
    ) -> str:
        """Step one: the address that identifies the root, and the account's name."""
        errors = errors or {}

        def problem(field: str) -> str:
            message = errors.get(field, "")
            if not message:
                return ""
            return (
                '<p class="field-error"><span class="dot" aria-hidden="true">!</span>'
                f"{html.escape(message)}</p>"
            )

        reveal = reveal_control

        notice = errors.get("form", "")
        notice_html = f'<div class="error">{html.escape(notice)}</div>' if notice else ""
        return self._auth_layout(
            "Create account",
            f"""
    <h1 class="auth-title">Create your account</h1>
    {notice_html}
    <form method="post" action="{console_path('/signup')}">
      <div class="field">
        <label for="email">Email address</label>
        <input id="email" name="email" type="email" value="{html.escape(email)}"
               placeholder="username@example.com" autocomplete="email" required autofocus>
        {problem("email")}
      </div>
      <div class="field">
        <label for="account">Account name</label>
        <p class="hint">The name of your AWS account. You sign in as its root user
          with the email address above.</p>
        <input id="account" name="account" value="{html.escape(account)}"
               placeholder="my-account" required>
        {problem("account")}
      </div>
      <div class="field">
        <label for="password">Password</label>
        <p class="hint">At least 8 characters.</p>
        <div class="pwd">
          <input id="password" name="password" type="password"
                 autocomplete="new-password" required>
          {reveal("password")}
        </div>
        {problem("password")}
      </div>
      <div class="field">
        <label for="confirm">Confirm password</label>
        <p class="hint">The same password again.</p>
        <div class="pwd">
          <input id="confirm" name="confirm" type="password"
                 autocomplete="new-password" required>
          {reveal("confirm")}
        </div>
        {problem("confirm")}
      </div>
      <div class="actions">
        <button type="submit">Create Account</button>
        <span class="or">OR</span>
        <a class="secondary" href="{console_path('/login')}">Sign in to an existing account</a>
      </div>
    </form>
""",
        )

    def _forgot_page(self, sent: bool = False, problem: str = "") -> str:
        """Ask for the address; an address names one principal, root or IAM."""
        minutes = RESET_SECONDS // 60
        notice = f'<div class="error">{html.escape(problem)}</div>' if problem else ""
        if sent:
            return self._auth_layout(
                "Reset password",
                f"""
    <h1 class="auth-title">Check your mail</h1>
    <div class="ok">If that address belongs to an account, a reset link is on its
      way. It expires in {minutes} minutes and works once.</div>
    <div class="actions">
      <a class="secondary" href="{console_path('/login')}">Back to sign in</a>
    </div>
""",
            )

        if not mail.configured():
            return self._auth_layout(
                "Reset password",
                f"""
    <h1 class="auth-title">Reset your password</h1>
    <p class="hint">This server has no mail relay configured, so a reset link
      cannot be emailed. Ask an administrator: they mint a single-use link that
      opens <code>/reset</code>, where you choose the password yourself. It
      expires after {minutes} minutes and stops working once used.</p>
    <div class="field">
      <label>If you can still sign in</label>
      <p class="hint">Change the password yourself under Settings &rarr; Account.
        It asks for the current password first.</p>
    </div>
    <div class="field">
      <label>If you are the platform owner</label>
      <p class="hint">Mint a link from the control container:</p>
      <pre class="code">python /app/password.py &lt;username&gt; --link</pre>
    </div>
    <div class="actions">
      <a class="secondary" href="{console_path('/login')}">Back to sign in</a>
    </div>
""",
            )

        return self._auth_layout(
            "Reset password",
            f"""
    <h1 class="auth-title">Reset your password</h1>
    <p class="hint">Enter the address on the account and we will email a link. It
      belongs to one principal — a root user or an IAM user — so it names the reset
      unambiguously. The link expires in {minutes} minutes and can be used once.</p>
    {notice}
    <form method="post" action="{console_path('/forgot')}">
      <div class="field">
        <label for="email">Email address</label>
        <input id="email" name="email" type="email"
               placeholder="username@example.com" autocomplete="email"
               required autofocus>
      </div>
      <div class="actions">
        <button type="submit">Send reset link</button>
        <a class="secondary" href="{console_path('/login')}">Sign in</a>
      </div>
    </form>
""",
        )

    def _forgot_submit(self) -> None:
        """Mail a reset link. The answer is identical whether or not it exists."""
        form = self._form()
        if not mail.configured():
            return self._page(
                self._forgot_page(problem="No mail relay is configured on this server."),
                400,
            )
        email = (form.get("email") or "").strip()
        if not email:
            return self._page(
                self._forgot_page(problem="An email address is required."),
                400,
            )
        matches = USERS.all_by_email(email)
        if len(matches) > 1:
            # Two principals on one address is a store written before addresses had to be unique.
            emit(
                f"control: {len(matches)} principals share an address; no reset mailed"
            )
        user = matches[0] if len(matches) == 1 else None
        if user is not None:
            token = mint_reset(user["username"], user.get("account_id", ""))
            link = f"{console_address()}/reset?token={token}"
            body = (
                f"A password reset was requested for {user['username']} "
                f"at {console_address()}.\n\n"
                "Open this link to choose a new password. It is single use and "
                f"expires in {RESET_SECONDS // 60} minutes:\n\n"
                f"{link}\n\n"
                "If you did not ask for this, ignore this message - your "
                "password has not changed.\n"
            )
            try:
                mail.send(
                    email,
                    "Reset your Emuplane password",
                    body,
                    html_body=reset_email_html(
                        link, user["username"], RESET_SECONDS // 60
                    ),
                    logo=brand_logo_path(),
                )
            except mail.MailError as exc:
                emit(f"control: could not send a reset mail: {exc}")
                return self._page(
                    self._forgot_page(
                        problem="The mail relay refused the message. Ask an "
                        "administrator for a reset link."
                    ),
                    502,
                )
        return self._page(self._forgot_page(sent=True))

    def _reset_page(
        self, token: str = "", errors: dict[str, str] | None = None
    ) -> str:
        """The page a reset link opens: choose a new password."""
        errors = errors or {}
        if not token:
            token = (parse_qs(urlsplit(self.path).query).get("token") or [""])[0]
        notice = errors.get("form", "")
        notice_html = f'<div class="error">{html.escape(notice)}</div>' if notice else ""
        record = read_reset(token) if token else None
        if record is None:
            return self._auth_layout(
                "Reset password",
                f"""
    <h1 class="auth-title">Reset your password</h1>
    {notice_html or '<div class="error">This reset link is not valid any more. Ask an administrator for a new one.</div>'}
    <div class="actions">
      <a class="secondary" href="{console_path('/login')}">Back to sign in</a>
    </div>
""",
            )

        def problem(field: str) -> str:
            message = errors.get(field, "")
            if not message:
                return ""
            return (
                '<p class="field-error"><span class="dot" aria-hidden="true">!</span>'
                f"{html.escape(message)}</p>"
            )

        return self._auth_layout(
            "Choose a password",
            f"""
    <h1 class="auth-title">Choose a password</h1>
    <p class="hint">Setting a new password for
      <strong>{html.escape(record.get("user", ""))}</strong>.</p>
    {notice_html}
    <form method="post" action="{console_path('/reset')}">
      <input type="hidden" name="token" value="{html.escape(token)}">
      <div class="field">
        <label for="password">New password</label>
        <p class="hint">At least 8 characters.</p>
        <div class="pwd">
          <input id="password" name="password" type="password"
                 autocomplete="new-password" required autofocus>
          {reveal_control("password")}
        </div>
        {problem("password")}
      </div>
      <div class="field">
        <label for="confirm">Confirm password</label>
        <div class="pwd">
          <input id="confirm" name="confirm" type="password"
                 autocomplete="new-password" required>
          {reveal_control("confirm")}
        </div>
        {problem("confirm")}
      </div>
      <div class="actions">
        <button type="submit">Set password</button>
      </div>
    </form>
""",
        )

    def _read_body(self) -> bytes:
        """The request body as bytes — read once per request, so keep-alive is never left dirty."""
        if self._body_buffer is None:
            length = int(self.headers.get("Content-Length") or 0)
            self._body_buffer = self.rfile.read(length) if length else b""
        return self._body_buffer

    def _body(self) -> dict:
        raw = self._read_body()
        if not raw:
            return {}
        try:
            return json.loads(raw)
        except json.JSONDecodeError:
            return {}

    def _form(self) -> dict:
        """The request body as a flat form dict (last value wins)."""
        raw = self._read_body()
        if not raw:
            return {}
        return {key: values[0] for key, values in parse_qs(raw.decode()).items()}

    def _traffic(self) -> None:
        """The gateway's record, newest first. A session sees its own account; the token sees all."""
        info = self._caller()
        account = "" if self._platform(info) else info.get("account", "")
        filters = traffic.page_params(urlsplit(self.path).query)
        # In the split deployment the record lives in the gateway process, so ask it.
        if roles.active() == "web":
            return self._gateway_traffic(account, filters)
        entries, latest = TRAFFIC.page(account=account, **filters)
        self._json(
            200,
            {
                "entries": entries,
                "latest": latest,
                "capacity": TRAFFIC.capacity,
                "buffered": len(TRAFFIC),
            },
        )

    def _gateway_traffic(self, account: str, filters: dict) -> None:
        """The gateway's own record for the split console, authenticated with the shared control token."""
        endpoint = gateway_endpoint()
        token = control_token_value()
        url = urlsplit(endpoint) if endpoint else None
        if url is None or not url.hostname or not token:
            return self._json(
                503, {"error": "the console cannot reach the gateway's request record"}
            )
        query = {
            key: value
            for key, value in {
                "since": filters.get("since"),
                "before": filters.get("before"),
                "limit": filters.get("limit"),
                "service": filters.get("service") or "",
                "status": filters.get("status") or "",
                "account": account,
            }.items()
            if value is not None and value != ""
        }
        path = traffic.INTERNAL_PATH + ("?" + urlencode(query) if query else "")
        headers = {
            "Host": url_host(url),
            "Authorization": f"Bearer {token}",
        }
        conn = connection(url, 10)
        try:
            conn.request("GET", path, headers=headers)
            response = conn.getresponse()
            status = response.status
            payload = response.read()
        except OSError:
            return self._json(
                503, {"error": "the gateway did not answer the request record"}
            )
        finally:
            conn.close()
        if status != 200:
            return self._json(
                502, {"error": "the gateway refused the request record"}
            )
        try:
            answer = json.loads(payload.decode() or "{}")
        except (UnicodeDecodeError, ValueError):
            answer = None
        if not isinstance(answer, dict) or not isinstance(answer.get("entries"), list):
            return self._json(
                502, {"error": "the gateway answered an unreadable request record"}
            )
        self._json(200, answer)

    def _signed_in_account(self, explicit: str = "") -> dict | None:
        """The session's account; the bearer token must name one, and a session may not."""
        info = self._caller()
        if explicit:
            if not self._platform(info):
                return None
            return ACCOUNTS.by_ref(explicit)
        return ACCOUNTS.by_ref(info.get("account", "")) if info else None

    def _may_edit_account(self, info: dict, account: dict) -> bool:
        """Any signed-in identity in the account may edit it, as may the bearer token."""
        return self._platform(info) or info.get("account") == account["account_id"]

    def _account_view_for(self, account: dict, info: dict | None = None) -> dict:
        """The account record with the caller's own colour and edit/close flags."""
        info = self._caller() if info is None else info
        view = ACCOUNTS.view(account)
        user = info.get("user", "") if info else ""
        if user:
            view["color"] = ACCOUNTS.principal_color(account["account_id"], user)
        view["can_edit"] = self._may_edit_account(info, account)
        view["can_close"] = self._platform(info) or (
            info.get("account") == account["account_id"]
            and can_close_account(account["account_id"], user)
        )
        return view

    def _account_view(self) -> None:
        params = parse_qs(urlsplit(self.path).query)
        explicit = (params.get("account") or [""])[0].strip()
        account = self._signed_in_account(explicit)
        if account is None:
            return self._json(404, {"error": "unknown account"})
        return self._json(200, self._account_view_for(account))

    def _account_update(self) -> None:
        info = self._caller()
        payload = self._body()
        account = self._signed_in_account(str(payload.get("account") or ""))
        if account is None:
            return self._json(404, {"error": "unknown account"})
        if not self._may_edit_account(info, account):
            return self._json(
                403, {"error": "you can only edit your own account"}
            )
        contact = payload.get("contact")
        if contact is not None and not isinstance(contact, dict):
            return self._json(400, {"error": "contact must be an object"})
        alternates = payload.get("alternate_contacts")
        if alternates is not None and not isinstance(alternates, dict):
            return self._json(400, {"error": "alternate_contacts must be an object"})
        user = info.get("user", "") if info else ""
        color = payload.get("color")
        if user and color is not None:
            if ACCOUNTS.set_principal_color(account["account_id"], user, color) is None:
                return self._json(404, {"error": "unknown user"})
            color = None
        account = ACCOUNTS.update(
            account["account_id"],
            name=payload.get("name"),
            contact=contact,
            alternate_contacts=alternates,
            color=color,
        )
        return self._json(200, self._account_view_for(account, info))

    def _account_close(self) -> None:
        info = self._caller()
        payload = self._body()
        account = self._signed_in_account(str(payload.get("account") or ""))
        if account is None:
            return self._json(404, {"error": "unknown account"})
        allowed = self._platform(info) or (
            info.get("account") == account["account_id"]
            and can_close_account(account["account_id"], info.get("user", ""))
        )
        if not allowed:
            return self._json(
                403,
                {
                    "error": "only the account root, or an IAM user whose policies allow account:CloseAccount, can close it"
                },
            )
        payload = self._body()
        confirm = str(payload.get("confirm", "")).strip().lower()
        names = {account["alias"].lower(), (account.get("name") or "").lower()}
        if confirm not in names:
            return self._json(
                400, {"error": "type the account name to confirm closing it"}
            )
        # Closing nukes: the account, its IAM users, its principals, sessions and key claims go now.
        account_id = account["account_id"]
        if account.get("organization"):
            region = (ACCOUNTS.regions_of(account) or [DEFAULT_REGION])[0]
            master, members = self._organization_members(account, region)
            if master == account_id and members:
                return self._json(
                    400,
                    {
                        "error": "this account is the organization's management account and "
                        f"still has {len(members)} member account(s): close or remove them first"
                    },
                )
        delete_account(account)
        return self._json(
            200,
            {"account": account_id, "deleted": True, "name": account.get("name") or account["alias"]},
            cookie="emuplane_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
        )

    def _organization_members(self, account: dict, region: str) -> tuple[str, list[dict]]:
        """The emulator's organization: its management account and its other ACTIVE accounts."""
        call, _rest = self._principal_calls(self._caller())
        master = ""
        status, text = call(
            account["account_id"],
            region,
            "organizations",
            target="AWSOrganizationsV20161128.DescribeOrganization",
            body={},
        )
        if status == 200:
            try:
                master = (
                    (json.loads(text or "{}").get("Organization") or {}).get(
                        "MasterAccountId", ""
                    )
                    or ""
                )
            except ValueError:
                master = ""
        members: list[str] = []
        status, text = call(
            account["account_id"],
            region,
            "organizations",
            target="AWSOrganizationsV20161128.ListAccounts",
            body={},
        )
        if status == 200:
            try:
                entries = json.loads(text or "{}").get("Accounts") or []
            except ValueError:
                entries = []
            members = [
                entry
                for entry in entries
                if entry.get("Id")
                and entry.get("Id") != account["account_id"]
                and entry.get("Status") == "ACTIVE"
            ]
        return master, members

    def _organization_create(self) -> None:
        """The console's Create an organization: the emulator's DescribeOrganization, recorded on the account."""
        info = self._caller()
        payload = self._body()
        account = self._signed_in_account(str(payload.get("account") or ""))
        if account is None:
            return self._json(404, {"error": "unknown account"})
        if not self._may_edit_account(info, account):
            return self._json(
                403, {"error": "you can only create an organization in your own account"}
            )
        if account.get("organization"):
            return self._json(409, {"error": "this account is already in an organization"})
        call, _rest = self._principal_calls(info)
        region = (ACCOUNTS.regions_of(account) or [DEFAULT_REGION])[0]
        status, text = call(
            account["account_id"],
            region,
            "organizations",
            target="AWSOrganizationsV20161128.DescribeOrganization",
            body={},
        )
        if status != 200:
            return self._json(
                503, {"error": "the emulator did not answer DescribeOrganization"}
            )
        try:
            organization = json.loads(text or "{}").get("Organization") or {}
        except ValueError:
            organization = {}
        if not organization.get("Id"):
            return self._json(502, {"error": "the emulator returned no organization"})
        record = {
            "id": organization["Id"],
            "arn": organization.get("Arn", ""),
            # The emulator names the management account master+<id>@ministack.local; the
            # root principal's signup address is the account's own email.
            "email": root_email_of(account),
            "created_at": now(),
        }
        account = ACCOUNTS.set_organization(account["account_id"], record)
        return self._json(200, self._account_view_for(account, info))

    def _organization_leave(self) -> None:
        """Delete the organization in the console: the account becomes standalone again."""
        info = self._caller()
        payload = self._body()
        account = self._signed_in_account(str(payload.get("account") or ""))
        if account is None:
            return self._json(404, {"error": "unknown account"})
        if not self._may_edit_account(info, account):
            return self._json(
                403, {"error": "you can only delete the organization from its management account"}
            )
        existing = account.get("organization")
        if not existing:
            return self._json(400, {"error": "this account is not in an organization"})
        confirm = str(payload.get("confirm") or "").strip()
        if confirm != existing.get("id"):
            return self._json(
                400, {"error": "type the organization ID to confirm deleting it"}
            )
        account = ACCOUNTS.clear_organization(account["account_id"])
        return self._json(200, self._account_view_for(account, info))

    def _organization_member_password(self) -> None:
        """Emuplane only: give a member account a root console sign-in and set its password."""
        info = self._caller()
        payload = self._body()
        account = self._signed_in_account(str(payload.get("account") or ""))
        if account is None:
            return self._json(404, {"error": "unknown account"})
        if not self._may_edit_account(info, account):
            return self._json(
                403, {"error": "you can only manage accounts in your own organization"}
            )
        target_id = str(payload.get("target") or "").strip()
        if not re.fullmatch(r"[0-9]{12}", target_id) or target_id == account["account_id"]:
            return self._json(400, {"error": "name a member account of your organization"})
        region = (ACCOUNTS.regions_of(account) or [DEFAULT_REGION])[0]
        master, members = self._organization_members(account, region)
        entry = next((item for item in members if item.get("Id") == target_id), None)
        if master != account["account_id"] or entry is None:
            return self._json(
                400, {"error": "that account is not a member of your organization"}
            )

        password = str(payload.get("password") or "")
        if payload.get("generate") or not password:
            password = _generate_password()
        elif len(password) < 8:
            return self._json(
                400, {"error": "the password must be at least 8 characters"}
            )
        reset_required = bool(payload.get("reset_required", True))
        email = str(entry.get("Email") or "").strip()

        created = False
        if ACCOUNTS.by_ref(target_id) is None:
            # The emulator's member account has no Emuplane sign-in until this first one.
            ACCOUNTS.adopt(target_id, str(entry.get("Name") or target_id))
            USERS.create(
                "root",
                email,
                password,
                target_id,
                "root",
                password_reset_required=reset_required,
            )
            created = True
        else:
            reset_password(target_id, "root", password, reset_required=reset_required)

        return self._json(
            200,
            {
                "account": target_id,
                "user": "root",
                "email": email,
                "created": created,
                "password": password,
                "password_reset_required": reset_required,
            },
        )

    def _organization_close_accounts(self) -> None:
        """Emuplane's Close account for member accounts: the emulator's CloseAccount, then out of the organization."""
        info = self._caller()
        payload = self._body()
        account = self._signed_in_account(str(payload.get("account") or ""))
        if account is None:
            return self._json(404, {"error": "unknown account"})
        if not self._may_edit_account(info, account):
            return self._json(
                403, {"error": "you can only close accounts in your own organization"}
            )
        existing = account.get("organization")
        if not existing:
            return self._json(400, {"error": "this account is not in an organization"})
        accounts = payload.get("accounts")
        if not isinstance(accounts, list) or not accounts:
            return self._json(400, {"error": "accounts must be a list of account IDs"})
        wanted = [str(item).strip() for item in accounts if str(item).strip()]
        own = account["account_id"]
        call, _rest = self._principal_calls(info)
        region = (ACCOUNTS.regions_of(account) or [DEFAULT_REGION])[0]
        closed: list[str] = []
        problems: list[str] = []
        for account_id in wanted:
            if not re.fullmatch(r"[0-9]{12}", account_id):
                problems.append(f"{account_id}: not an account ID")
                continue
            if account_id == own:
                # The management account is this account: it goes last, by deleting the tenancy.
                continue
            status, text = call(
                own,
                region,
                "organizations",
                target="AWSOrganizationsV20161128.CloseAccount",
                body={"AccountId": account_id},
            )
            if status != 200:
                problems.append(f"{account_id}: {console._error_message(text, status)}")
                continue
            closed.append(account_id)
            # Everything Emuplane holds for the account goes with it; the emulator keeps its own record.
            purge_account(account_id)
        closes_self = own in wanted
        if not closed and not closes_self:
            return self._json(400, {"error": "; ".join(problems) or "no account was closed"})
        if closes_self:
            region = (ACCOUNTS.regions_of(account) or [DEFAULT_REGION])[0]
            master, members = self._organization_members(account, region)
            remaining = [
                item.get("Id", "")
                for item in members
                if item.get("Id") and item.get("Id") not in closed
            ]
            if master == own and remaining:
                return self._json(
                    400,
                    {
                        "error": "close the remaining member accounts first: "
                        + ", ".join(remaining)
                    },
                )
            delete_account(account)
            return self._json(
                200,
                {
                    "account": own,
                    "deleted": True,
                    "closed": closed,
                    "problems": problems,
                },
                cookie="emuplane_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax",
            )
        record = dict(existing)
        record["closed"] = sorted({*(existing.get("closed") or []), *closed})
        account = ACCOUNTS.set_organization(own, record)
        return self._json(
            200,
            dict(
                self._account_view_for(account, info),
                closed=closed,
                problems=problems,
                deleted=False,
            ),
        )

    def _route_get(self):
        raw = urlsplit(self.path).path
        if CONSOLE_PREFIX and raw == "/":
            return self._redirect(CONSOLE_PREFIX)
        path = without_console_prefix(raw)
        if path == "/health":
            # Public and unauthenticated: liveness only; counts and mode are in /api/meta.
            return self._json(200, {"status": "ok"})
        if path == "/readyz":
            # Readiness: the process is up, but is the emulator it fronts answering?
            reachable = store_reachable()
            node = primary_node() or {}
            return self._json(
                200 if reachable else 503,
                {
                    "status": "ready" if reachable else "degraded",
                    "emulator": {
                        "reachable": reachable,
                        "endpoint": node.get("endpoint", ""),
                        "checked_at": health_snapshot().get("checked_at", ""),
                    },
                },
            )
        if path == "/metrics":
            return self._send_metrics()
        if path == "/signup":
            return self._page(self._signup_page())
        if path == "/forgot":
            return self._page(self._forgot_page())
        if path == "/reset":
            token = (parse_qs(urlsplit(self.path).query).get("token") or [""])[0]
            live = bool(token) and read_reset(token) is not None
            return self._page(self._reset_page(), 200 if live else 400)
        if path in ("/accounts", "/onboarding"):
            # Retired console pages. The account view is Billing and Cost Management > Account now.
            return self._redirect("/Account")
        if path == "/favorites":
            # Favourites as a page is gone; it pins services on All services.
            return self._redirect("/services")
        if path in PUBLIC_SPA_ROUTES:
            return self._spa()
        if path in SPA_ROUTES or path.startswith("/resources/") or is_console_route(path):
            if not self._authenticated():
                return self._redirect("/login?next=" + quote(path))
            return self._spa()
        if path.startswith("/assets/"):
            return self._asset(path)
        if path == "/emuplane.png" or path.startswith("/backends/"):
            # Public brand marks: the sign-in pages carry Emuplane's, the console the backend's.
            return self._asset(path)
        if path in ICON_ASSETS:
            return self._asset(path)
        if path == "/logout":
            return self._logout()
        if path.startswith("/api"):
            if not self._authenticated():
                return self._json(401, {"error": "authentication required"})
            path = self._api_path(path)
        elif not self._authenticated():
            return self._redirect("/login?next=" + quote(path))

        if path == "/api/mfa":
            return self._mfa_status()
        if path == "/api/traffic":
            return self._traffic()
        if path == "/api/shell/download":
            return self._shell_download()
        if path == "/api/account":
            return self._account_view()
        if path == "/api/accounts/me":
            info = session_info(self._session_token()) or {}
            account = ACCOUNTS.by_ref(info.get("account", "")) if info else None
            record = USERS.get(info.get("account", ""), info.get("user", "")) if info else None
            view = ACCOUNTS.view(account) if account else {}
            return self._json(
                200,
                {
                    **{
                        key: info.get(key)
                        for key in ("user", "account", "alias", "role", "expires")
                    },
                    "name": view.get("name", ""),
                    "color": (
                        ACCOUNTS.principal_color(account["account_id"], info.get("user", ""))
                        if account and info.get("user")
                        else view.get("color", "")
                    ),
                    "status": view.get("status", ""),
                    "delete_after": view.get("delete_after"),
                    "contact": view.get("contact") or {},
                    "email": (record or {}).get("email") or "",
                },
            )
        if path == "/api/credentials":
            info = session_info(self._session_token()) or {}
            account_obj = ACCOUNTS.by_ref(info.get("account", ""))
            principal = ((account_obj or {}).get("users") or {}).get(
                info.get("user", "")
            )
            if account_obj is None or principal is None:
                return self._json(
                    400, {"error": "sign in as an account principal first"}
                )
            return self._json(
                200,
                {
                    "account": account_obj["account_id"],
                    "user": principal["username"],
                    "iam_user": principal.get("iam_user") or principal["username"],
                    "max_keys": MAX_ACCESS_KEYS,
                    "keys": credentials_keys(account_obj, principal),
                },
            )
        if path == "/api/counts":
            if not store_reachable():
                return self._json(503, emulator_down())
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(403, {"error": "account is not in this tenancy"})
            if region not in ACCOUNTS.regions_of(target):
                return self._json(403, {"error": "region is not enabled"})
            counts = {
                service: len(browse(service, target["account_id"], region))
                for service in console.CATALOGUE
            }
            return self._json(
                200,
                {"account": target["account_id"], "region": region, "counts": counts},
            )
        if path == "/api/s3/bucket-head":
            # HeadBucket: the page asks where this bucket really is before it reads anything.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            result = buckets.head_bucket(
                bucket,
                lambda method, target_path: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            # An emulator that omits the header on a 200 still has a claim naming the bucket's region.
            answer = result.get("region") or _bucket_claim(bucket).get("region") or region
            return self._json(
                200 if result.get("ok") else 502,
                # `region` is the bucket's own answer; the page's requested region is echoed separately.
                dict(
                    result,
                    region=answer,
                    account=target["account_id"],
                    requested_region=region,
                ),
            )
        if path in (
            "/api/s3/bucket-documents",
            "/api/s3/object",
            "/api/s3/object-download",
            "/api/s3/object-meta",
            "/api/s3/object-acl",
            "/api/s3/object-annotation",
        ):
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            key = (params.get("key") or [""])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            if path.endswith("bucket-documents"):
                result = buckets.read_documents(
                    bucket,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                )
                return self._json(
                    200 if result.get("ok") else 404,
                    dict(result, account=target["account_id"], region=region),
                )
            if not key:
                return self._json(400, {"error": "a key is required"})
            if path.endswith("object-meta"):
                # The reads beside an object: tag set, annotations and the two Object Lock states.
                result = buckets.read_object_meta(
                    bucket,
                    key,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                )
                return self._json(
                    200, dict(result, account=target["account_id"], region=region)
                )
            if path.endswith("object-annotation"):
                # GetObjectAnnotation: one annotation's own content.
                annotation = (params.get("name") or [""])[0].strip()
                if not annotation:
                    return self._json(400, {"error": "an annotation name is required"})
                result = buckets.read_annotation(
                    bucket,
                    key,
                    annotation,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                )
                return self._json(
                    200 if result.get("ok") else 404,
                    dict(result, account=target["account_id"], region=region),
                )
            if path.endswith("object-acl"):
                # GetObjectAcl: the owner and the grants, for an object (or one version of it).
                result = buckets.read_acl(
                    bucket,
                    key,
                    lambda method, target_path: signed_rest(
                        "s3", target["account_id"], region, method, target_path
                    ),
                    (params.get("version_id") or [""])[0],
                )
                return self._json(
                    200 if result.get("ok") else 404,
                    dict(result, account=target["account_id"], region=region),
                )
            if path.endswith("object-download"):
                # The object as a file, for everything the console does not show as text.
                version_id = (params.get("version_id") or [""])[0]
                target_path = "/" + quote(bucket) + "/" + quote(key, safe="/")
                if version_id:
                    target_path += "?versionId=" + quote(version_id, safe="")
                status, headers, data = signed_rest_raw(
                    "s3",
                    target["account_id"],
                    region,
                    "GET",
                    target_path,
                )
                if not 200 <= status < 300:
                    return self._json(
                        status if status in (403, 404) else 502,
                        {"error": data.decode(errors="replace")[:300]},
                    )
                return self._bytes(
                    data,
                    safe_content_type(headers.get("content-type", "")),
                    filename=key.rsplit("/", 1)[-1],
                    inline=(params.get("inline") or [""])[0] == "1",
                )
            result = buckets.read_object(
                bucket,
                key,
                lambda method, target_path: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 404,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/bucket-settings":
            # The create page's "copy settings from an existing bucket".
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket name is required"})
            result = buckets.read_settings(
                bucket,
                lambda method, target_path: signed_rest(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            settings = result.get("settings") or {}
            if settings.get("mfa_delete"):
                settings["mfa_delete_source"] = "endpoint"
            else:
                # This endpoint takes MfaDelete and never returns it, so the claim holds the flag the gateway enforces.
                settings["mfa_delete"] = bucket_mfa_delete(bucket) or "Disabled"
                settings["mfa_delete_source"] = "control"
            return self._json(
                200, dict(result, account=target["account_id"], region=region)
            )
        if path == "/api/s3/objects":
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            prefix = (params.get("prefix") or [""])[0]
            token = (params.get("continuation_token") or [""])[0]
            asked_keys = (params.get("max_keys") or ["1000"])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(403, {"error": "account is not in this tenancy"})
            if region not in ACCOUNTS.regions_of(target):
                return self._json(403, {"error": "region is not enabled"})
            if not bucket:
                return self._json(400, {"error": "bucket is required"})
            # A bucket is read in its own region; saying which saves the caller a 301 round trip.
            claim = _bucket_claim(bucket)
            if claim.get("region") and claim["region"] != region:
                return self._json(
                    301,
                    {
                        "error": (
                            f"bucket {bucket} is in {claim['region']}, not {region}"
                        ),
                        "bucket": bucket,
                        "region": claim["region"],
                    },
                )
            # A page is what ListObjectsV2 answers with at most 1000 keys, so the caller asks for one and gets the token for the next.
            limit = min(1000, max(1, int(asked_keys))) if asked_keys.isdigit() else 1000
            query = f"/{quote(bucket)}?list-type=2&delimiter=%2F&max-keys={limit}"
            if prefix:
                query += "&prefix=" + quote(prefix)
            if token:
                query += "&continuation-token=" + quote(token, safe="")
            status, body = signed_s3(
                account, region, "GET", query, principal=info.get("user") or ""
            )
            if status != 200:
                return self._json(
                    status if status >= 400 else 502, {"error": body[:200]}
                )
            # A delimiter makes the listing one level deep: common prefixes are the folders, contents are the files.
            folders = [
                {
                    "key": xml_value(block, "Prefix"),
                    "size": "",
                    "modified": "",
                    "storage": "",
                }
                for block in re.findall(r"<CommonPrefixes>(.*?)</CommonPrefixes>", body, re.S)
            ]
            objects = folders + [
                {
                    "key": xml_value(block, "Key"),
                    "size": xml_value(block, "Size"),
                    "modified": xml_value(block, "LastModified"),
                    "storage": xml_value(block, "StorageClass"),
                }
                for block in re.findall(r"<Contents>(.*?)</Contents>", body, re.S)
            ]
            # Create folder leaves a zero-byte object keyed exactly as the prefix; S3's own browser hides that marker.
            if prefix.endswith("/"):
                objects = [row for row in objects if row["key"] != prefix]
            truncated = xml_value(body, "IsTruncated").strip().lower() == "true"
            next_token = (
                xml_value(body, "NextContinuationToken").strip() if truncated else ""
            )
            return self._json(
                200,
                {
                    "account": target["account_id"],
                    "region": region,
                    "bucket": bucket,
                    "prefix": prefix,
                    "objects": objects,
                    "truncated": truncated,
                    "next_token": next_token,
                },
            )
        if path in ("/api/s3/versions", "/api/s3/uploads", "/api/s3/upload-parts"):
            # The two listings a bucket page reads beside the current objects.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            prefix = (params.get("prefix") or [""])[0]
            key = (params.get("key") or [""])[0]
            upload_id = (params.get("upload_id") or [""])[0]
            # A listing is one page; these are how the next one is asked for.
            key_marker = (params.get("key_marker") or [""])[0]
            version_id_marker = (params.get("version_id_marker") or [""])[0]
            upload_id_marker = (params.get("upload_id_marker") or [""])[0]
            part_number_marker = (params.get("part_number_marker") or [""])[0]
            max_keys = (params.get("max_keys") or [""])[0]
            max_uploads = (params.get("max_uploads") or [""])[0]
            max_parts = (params.get("max_parts") or [""])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "bucket is required"})
            call = lambda method, target_path: signed_rest(  # noqa: E731
                "s3", target["account_id"], region, method, target_path
            )
            if path.endswith("versions"):
                result = buckets.list_versions(
                    bucket, call, prefix, key_marker, version_id_marker, max_keys
                )
            elif path.endswith("uploads"):
                result = buckets.list_uploads(
                    bucket, call, prefix, key_marker, upload_id_marker, max_uploads
                )
            else:
                if not key or not upload_id:
                    return self._json(
                        400, {"error": "a key and an upload id are required"}
                    )
                result = buckets.list_parts(
                    bucket, key, upload_id, call, part_number_marker, max_parts
                )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path in ("/api/s3/table-buckets", "/api/s3/file-systems"):
            # S3's other tabs are other APIs; the console asks them directly.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (
                "table-buckets" if path.endswith("table-buckets") else "file-systems"
            )
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = s3extra.list_items(
                section,
                lambda service, method, target_path: signed_rest(
                    service, target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 502,
                dict(
                    result,
                    account=target["account_id"],
                    region=region,
                    service=section,
                ),
            )
        if path == "/api/s3/access-points":
            # Access points are S3 Control, each section read from the region that serves it.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (params.get("section") or ["general"])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if section not in accesspoints.SECTIONS:
                return self._json(
                    400, {"error": f"unknown access point section: {section}"}
                )
            result = accesspoints.listing(
                section, region, s3control(target["account_id"], region), bucket
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(
                    result,
                    account=target["account_id"],
                    section=section,
                ),
            )
        if path == "/api/s3/access-point-policy":
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (params.get("section") or ["general"])[0]
            name = (params.get("name") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            rest = s3control(target["account_id"], region)
            # An MRAP's policy is its own resource, read from the region that manages MRAPs; Object Lambda keeps its own path.
            if section == "multi-region":
                result = accesspoints.read_multi_region_policy(name, rest)
            elif section == "object-lambda":
                result = accesspoints.read_object_lambda_policy(region, name, rest)
            else:
                result = accesspoints.read_policy(region, name, rest)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region, section=section),
            )
        if path == "/api/s3/access-point-detail":
            # One access point read from the resources that own it, per its kind.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            section = (params.get("section") or ["general"])[0]
            name = (params.get("name") or [""])[0].strip()
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.detail(
                section, region, name, s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], section=section),
            )
        if path == "/api/browse":
            if not store_reachable():
                return self._json(503, emulator_down())
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0].strip()
            service = (params.get("service") or ["iam"])[0]
            info = self._caller()
            if service not in BROWSE_SERVICES:
                return self._json(400, {"error": "unknown service"})
            if not account:
                return self._json(400, {"error": "account is required"})
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            every = region.lower() in {"all", "*", "any"}
            regions = served_regions(target)
            if not every and region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            resources = (
                browse_all(service, account, regions)
                if every
                else browse(service, account, region)
            )
            return self._json(
                200,
                {
                    "account": target["account_id"],
                    "region": "all" if every else region,
                    "regions": regions,
                    "service": service,
                    "identity": identity(account, region if not every else regions[0]),
                    "resources": resources,
                },
            )
        if path == "/api/settings":
            return self._json(
                200,
                {
                },
            )
        if path == "/api/meta":
            info = self._caller()
            platform = self._platform(info)
            operator = next(iter(ACCOUNTS.accounts.values()), {})
            # Token clients have no session; present them as the operator.
            display = info or {
                "user": "token",
                "role": "platform-admin",
                "account": operator.get("account_id", ""),
                "alias": "token",
            }
            health = health_snapshot()
            version = next(
                (node.get("version") for node in health.get("nodes", {}).values()
                 if node.get("version")),
                "",
            )
            current = ACCOUNTS.by_ref(info.get("account", "")) if info else None
            enabled = list(ACCOUNTS.regions_of(current)) if current else []
            if not enabled:
                enabled = [DEFAULT_REGION]
            backend = backend_profile()
            auto_regions = sorted((current or {}).get("auto_regions") or [])
            visible = [
                account
                for account in ACCOUNTS.accounts.values()
                if platform or account["account_id"] == info.get("account")
            ]
            # A token caller has no session; present the operator's account for the account fields.
            me_account = current or (
                ACCOUNTS.by_ref(display.get("account", ""))
                if display.get("account")
                else None
            )
            return self._json(
                200,
                {
                    "product": "Emuplane",
                    "version": product_version(),
                    "backend": backend.title,
                    "backend_id": backend.id,
                    "backend_logo": backend.logo,
                    "api_version": API_VERSION,
                    "recent_limit": RECENT_LIMIT,
                    "telemetry": {"traces_endpoint": traces.browser_traces_endpoint()},
                    "emulator_version": version or "unknown",
                    "me": {
                        **{
                            key: display.get(key)
                            for key in ("user", "account", "alias", "role")
                        },
                        "name": (me_account or {}).get("name") or "",
                        "organization": (me_account or {}).get("organization"),
                        "color": (
                            ACCOUNTS.principal_color(
                                me_account["account_id"], display.get("user", "")
                            )
                            if me_account and info and display.get("user")
                            else normalise_color((me_account or {}).get("color", ""))
                        ),
                    },
                    "accounts": [
                        {
                            "account_id": account["account_id"],
                            "alias": account["alias"],
                            "name": account.get("name") or "",
                            "color": normalise_color(account.get("color", "")),
                            "users": len(account["users"]),
                            "regions": ACCOUNTS.regions_of(account),
                            "global_admin": bool(account.get("global_admin")),
                            "default_admin": bool(account.get("default_admin")),
                            "disabled": bool(account.get("disabled")),
                        }
                        for account in visible
                    ],
                    # One global tenancy per identity: the same account ID works in every region.
                    "regions": enabled,
                    "auto_regions": auto_regions,
                    "all_regions": list(REGION_CHOICES),
                    "platform_admin": platform,
                    "default_admin": bool(current and current.get("default_admin")),
                    "other_global_admins": sum(
                        1
                        for account in ACCOUNTS.accounts.values()
                        if account.get("global_admin")
                        and not account.get("disabled")
                        and account["account_id"]
                        != (current or {}).get("account_id")
                    ),
                    "total_accounts": len(ACCOUNTS.accounts),
                    "global_admins": sum(
                        1
                        for account in ACCOUNTS.accounts.values()
                        if account.get("global_admin")
                    ),
                    "gateway": GATEWAY_URL,
                    "console": console_address(),
                    "uptime_seconds": int(time.time() - STARTED_AT),
                },
            )
        if path == "/api/actions":
            return self._json(
                200,
                {
                    "services": console.public_catalogue(),
                    "groups": [
                        {"label": label, "services": sorted(members)}
                        for label, members in SERVICE_GROUPS
                    ],
                },
            )
        sign_in_profile = re.fullmatch(r"/api/users/([^/]+)/sign-in", path)
        if sign_in_profile:
            params = parse_qs(urlsplit(self.path).query)
            hint = (params.get("account") or [""])[0].strip()
            return self._sign_in_profile_get(unquote(sign_in_profile.group(1)), hint)
        user_mfa = re.fullmatch(r"/api/users/([^/]+)/mfa", path)
        if user_mfa:
            return self._user_mfa_get(unquote(user_mfa.group(1)))
        if path == "/api/users":
            info = self._caller()
            return self._json(
                200,
                [
                    {
                        "account_id": account["account_id"],
                        "alias": account["alias"],
                        "name": account.get("name") or "",
                        "regions": ACCOUNTS.regions_of(account),
                        "global_admin": bool(account.get("global_admin")),
                        "default_admin": bool(account.get("default_admin")),
                        "disabled": bool(account.get("disabled")),
                        "users": [
                            {
                                "username": user["username"],
                                "role": user.get("role"),
                                "access_key_id": user.get("access_key_id"),
                            }
                            for user in account["users"].values()
                        ],
                    }
                    for account in ACCOUNTS.accounts.values()
                    if self._can_touch(info, account["account_id"])
                ],
            )
        if path == "/api/nodes":
            return self._json(
                200,
                [
                    dict(
                        node,
                        health=health_snapshot()["nodes"].get(node["name"], {}),
                    )
                    for node in NODES
                ],
            )
        if path == "/api/services":
            return self._json(200, health_snapshot().get("services", {}))
        if path == "/api/buckets":
            return self._json(200, current_buckets())
        if path == "/api/s3":
            return self._json(
                200,
                {"buckets": current_buckets(), "nodes": REGISTRY.node_snapshot()},
            )
        if path in ("/classic", "/classic/", "/index.html"):
            return self._page(self._dashboard())
        if path in ("/classic/services", "/classic/services/"):
            return self._page(self._services_page())
        if path in ("/classic/s3", "/classic/s3/"):
            return self._page(self._s3_page())
        if path in ("/classic/users", "/classic/users/", "/users", "/users/"):
            return self._page(self._users_page())
        if path in ("/classic/resources", "/classic/resources/"):
            return self._page(self._resources_page())
        if path in ("/services", "/services/"):
            return self._redirect("/resources")
        if path in ("/s3", "/s3/"):
            return self._redirect("/resources/s3")
        self._json(404, {"error": "not found"})

    def _reset_submit(self) -> None:
        """Set the password a reset link was issued for, then burn the link."""
        form = self._form()
        token = (form.get("token") or "").strip()
        password = form.get("password") or ""
        confirm = form.get("confirm") or ""
        if not token:
            return self._page(
                self._reset_page(errors={"form": "The link is incomplete."}), 400
            )
        if len(password) < 8:
            return self._page(
                self._reset_page(
                    token,
                    {"password": "Password must be at least 8 characters."},
                ),
                400,
            )
        if password != confirm:
            return self._page(
                self._reset_page(token, {"confirm": "The passwords do not match."}),
                400,
            )
        # Read, validate, then burn: a rejected attempt must not spend the link.
        record = read_reset(token)
        if record is None:
            return self._page(
                self._reset_page(
                    errors={"form": "That reset link has expired or was already used."}
                ),
                400,
            )
        user = USERS.get(record.get("account", ""), record.get("user", ""))
        if user is None:
            return self._page(
                self._reset_page(errors={"form": "That account no longer exists."}),
                400,
            )
        if USERS.matches(record.get("account", ""), user["username"], password):
            return self._page(
                self._reset_page(
                    token,
                    {
                        "password": "That is already the password on this account. "
                        "Choose a different one."
                    },
                ),
                400,
            )
        account = ACCOUNTS.by_ref(record.get("account", ""))
        was_suspended = bool((account or {}).get("status") == "suspended")
        consume_reset(token)
        reset_password(
            record.get("account", ""), user["username"], password, reset_required=False
        )
        purge_user_sessions(record.get("account", ""), record.get("user", ""))
        return self._redirect("/login?reset=1" + ("&reopened=1" if was_suspended else ""))

    def _find_principal(self, name: str, hint: str = "") -> tuple[str, dict] | None:
        """`(account, record)` for a principal name: the caller's account, a hint, or the only match."""
        info = self._caller()
        accounts = []
        if hint:
            account = ACCOUNTS.by_ref(hint)
            if account is not None:
                accounts = [account]
        elif info.get("account"):
            account = ACCOUNTS.by_ref(info["account"])
            if account is not None:
                accounts = [account]
        else:
            accounts = [
                account
                for account in ACCOUNTS.accounts.values()
                if ACCOUNTS._key(name) in (account.get("users") or {})
            ]
        for account in accounts:
            record = USERS.get(account["account_id"], name)
            if record is not None:
                return account["account_id"], record
        return None

    def _issue_reset_link(self, username: str) -> None:
        """Mint a one-time reset link (platform admin only); the store keeps only its digest."""
        found = self._find_principal(username)
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        _account, record = found
        if record is None:
            return self._json(404, {"error": "unknown user"})
        account_id = record.get("account_id", "")
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        token = mint_reset(record["username"], account_id)
        base = console_address()
        return self._json(
            200,
            {
                "user": record["username"],
                "account": account_id,
                "expires_in": RESET_SECONDS,
                "link": f"{base}/reset?token={token}",
            },
        )

    def _reset_user_password(self, username: str) -> None:
        """Set a new password for a principal who cannot sign in, dropping its sessions."""
        payload = self._body()
        password = str(payload.get("password") or "")
        if len(password) < 8:
            return self._json(
                400, {"error": "the new password must be at least 8 characters"}
            )
        found = self._find_principal(username, str(payload.get("account") or "").strip())
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        account_id, record = found
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        if USERS.matches(account_id, record["username"], password):
            return self._json(
                400, {"error": "that is already the password on this account"}
            )
        was_suspended = bool((ACCOUNTS.by_ref(account_id) or {}).get("status") == "suspended")
        reset_required = bool(payload.get("reset_required", False))
        reset_password(
            account_id, record["username"], password, reset_required=reset_required
        )
        return self._json(
            200,
            {
                "user": record["username"],
                "account": account_id,
                "sessions_revoked": True,
                "reopened": was_suspended,
                "password_reset_required": reset_required,
            },
        )

    def _user_email_update(self, username: str) -> None:
        """Set a principal's email address: the console sign-in address, root included."""
        payload = self._body()
        email = str(payload.get("email") or "").strip()
        if email and not looks_like_email(email):
            return self._json(400, {"error": "that email address does not look right"})
        found = self._find_principal(username, str(payload.get("account") or "").strip())
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        account_id, record = found
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        info = self._caller()
        if record.get("role") == "root" and info and info.get("role") != "root":
            return self._json(
                403, {"error": "only the root user can change the root user's email"}
            )
        if email and USERS.email_taken(account_id, record["username"], email):
            return self._json(
                409, {"error": "that email address already belongs to a principal"}
            )
        USERS.update_email(account_id, record["username"], email)
        return self._json(
            200,
            {
                "user": record["username"],
                "account": account_id,
                "role": record.get("role", "iam"),
                "email": email,
            },
        )

    def _sign_in_profile_get(self, username: str, hint: str) -> None:
        """The console sign-in profile of one principal: enabled state, reset flag and email."""
        found = self._find_principal(username, hint)
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        account_id, record = found
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        account = ACCOUNTS.by_ref(account_id) or {}
        principal = ((account.get("users") or {}).get(ACCOUNTS._key(record["username"])) or {})
        return self._json(
            200,
            {
                "user": record["username"],
                "account": account_id,
                "console_enabled": record.get("console_enabled", True) is not False,
                "password_reset_required": bool(record.get("password_reset_required")),
                "email": record.get("email") or "",
                "mfa_enabled": bool(principal.get("mfa_enabled")),
                "mail_configured": mail.configured(),
            },
        )

    def _sign_in_profile_update(self, username: str) -> None:
        """Enable or disable console login, set or generate a password, and optionally email it."""
        payload = self._body()
        hint = str(payload.get("account") or "").strip()
        found = self._find_principal(username, hint)
        if found is None:
            return self._json(
                404, {"error": "unknown user, or the name needs an account"}
            )
        account_id, record = found
        if not self._can_touch(self._caller(), account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        enabled = payload.get("enabled") if "enabled" in payload else None
        reset_required = (
            payload.get("reset_required") if "reset_required" in payload else None
        )
        generate = bool(payload.get("generate"))
        password = str(payload.get("password") or "")
        send_email = bool(payload.get("send_email"))
        if generate:
            password = _generate_password()
        elif password and len(password) < 8:
            return self._json(
                400, {"error": "the password must be at least 8 characters"}
            )
        email = (record.get("email") or "").strip()
        if send_email and not password:
            return self._json(
                400, {"error": "set or generate a password before emailing it"}
            )
        if send_email and not email:
            return self._json(
                400, {"error": "this user has no email address"}
            )
        if send_email and not mail.configured():
            return self._json(
                400, {"error": "no mail relay is configured on this server"}
            )
        if password:
            USERS.set_password(
                account_id,
                record["username"],
                password,
                reset_required=bool(reset_required) if reset_required is not None else False,
            )
            purge_user_sessions(account_id, record["username"])
        elif reset_required is not None:
            USERS.set_login_flags(
                account_id,
                record["username"],
                password_reset_required=bool(reset_required),
            )
        if enabled is not None:
            USERS.set_login_flags(
                account_id, record["username"], console_enabled=bool(enabled)
            )
            if not enabled:
                purge_user_sessions(account_id, record["username"])
        updated = USERS.get(account_id, record["username"]) or {}
        answer = {
            "user": record["username"],
            "account": account_id,
            "console_enabled": updated.get("console_enabled", True) is not False,
            "password_reset_required": bool(updated.get("password_reset_required")),
            "email": updated.get("email") or "",
            "emailed": False,
        }
        if generate:
            answer["password"] = password
        if send_email:
            alias = (ACCOUNTS.by_ref(account_id) or {}).get("alias") or account_id
            sign_in_url = f"{console_address()}/login?account={alias}"
            body = (
                f"Hello {record['username']},\n\n"
                f"Your console password for account {alias} ({account_id}) has been set to:\n\n"
                f"{password}\n\n"
                f"Sign in at {sign_in_url}\n\n"
                "Change it after signing in.\n"
            )
            try:
                mail.send(email, "Your Emuplane console password", body)
                answer["emailed"] = True
            except mail.MailError as exc:
                answer["mail_error"] = str(exc)
        return self._json(200, answer)

    def _delete_user(self, username: str) -> None:
        """Delete one IAM principal: its emulator identity, keys and console record."""
        params = parse_qs(urlsplit(self.path).query)
        hint = (params.get("account") or [""])[0].strip()
        info = self._caller()
        account = ACCOUNTS.by_ref(hint) if hint else None
        if account is None and info.get("account"):
            account = ACCOUNTS.by_ref(info["account"])
        if account is None:
            return self._json(404, {"error": "unknown account"})
        account_id = account["account_id"]
        if not self._can_touch(info, account_id):
            return self._json(
                403, {"error": "this user belongs to a different account"}
            )
        principal = (account.get("users") or {}).get(ACCOUNTS._key(username))
        record = USERS.get(account_id, username)
        role = (principal or record or {}).get("role")
        name = (principal or record or {}).get("username") or username
        if role == "root" or name == "root":
            return self._json(400, {"error": "the account root cannot be deleted"})
        if info and info.get("user") == name:
            return self._json(
                400, {"error": "you cannot delete the principal you are signed in to"}
            )
        ok, _ = iam_request(account_id, "GetUser", UserName=name)
        if principal is None and record is None and not ok:
            return self._json(404, {"error": "unknown user"})
        if principal is None:
            principal = {"username": name, "iam_user": name}
        problem = delete_principal(account, principal)
        if problem:
            return self._json(502, {"error": problem})
        return self._json(200, {"deleted": name, "account": account_id})

    def _signed_in_principal(self):
        """The caller's account and principal, or an answer already sent for a bearer caller."""
        info = self._caller()
        account = ACCOUNTS.by_ref(info.get("account", "")) if info else None
        principal = (
            ((account or {}).get("users") or {}).get(
                ACCOUNTS._key(info.get("user", ""))
            )
            if info
            else None
        )
        if account is None or principal is None:
            self._json(400, {"error": "sign in to manage your own MFA device"})
            return None, None, None
        return info, account, principal

    @staticmethod
    def _unassigned_devices(account_id: str) -> list[str]:
        """The virtual MFA serials the emulator holds with no user assigned."""
        ok, body = iam_request(
            account_id, "ListVirtualMFADevices", AssignmentStatus="Unassigned"
        )
        if not ok:
            return []
        return [
            xml_value(member, "SerialNumber")
            for member in xml_members(body, "VirtualMFADevices")
        ]

    def _mfa_start(self, account: dict, principal: dict) -> tuple[int, dict]:
        """Mint a fresh virtual device; the root gets a control-only one."""
        account_id = account["account_id"]
        seed = base64.b32encode(secrets.token_bytes(20)).decode().rstrip("=")
        if principal.get("role") == "root":
            serial = f"arn:aws:iam::{account_id}:mfa/root"
            return 200, {"ok": True, "serial": serial, "seed": seed}
        pending = f"arn:aws:iam::{account_id}:mfa/{principal['username']}-mfa-"
        for stale in self._unassigned_devices(account_id):
            if stale.startswith(pending):
                iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=stale)
        name = f"{principal['username']}-mfa-{secrets.token_hex(3)}"
        ok, body = iam_request(
            account_id, "CreateVirtualMFADevice", VirtualMFADeviceName=name
        )
        if not ok:
            return 502, {"error": f"CreateVirtualMFADevice failed: {body[:120]}"}
        found = re.search(r"<SerialNumber>([^<]+)</SerialNumber>", body)
        if not found:
            return 502, {"error": "the emulator returned no MFA serial"}
        return 200, {"ok": True, "serial": found.group(1), "seed": seed}

    def _mfa_device(self) -> None:
        """Mint a fresh virtual device; a new name each time, so an old one never blocks it."""
        self._body()  # drain an empty POST body so keep-alive does not read it as a new request
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        status, body = self._mfa_start(account, principal)
        return self._json(status, body)

    def _mfa_enable(
        self,
        account: dict,
        principal: dict,
        serial: str,
        seed: str,
        code: str,
        code2: str = "",
    ) -> tuple[int, dict]:
        """Verify the code pair for the pending seed, enable the device, and remember the seed."""
        account_id = account["account_id"]
        if not serial or not seed:
            return 400, {"error": "the device serial and its seed are required"}
        second = code2.strip() or code.strip()
        if principal.get("role") == "root":
            expected = f"arn:aws:iam::{account_id}:mfa/root"
            if serial != expected:
                return 400, {"error": "that device is not the root MFA device"}
            if not totp.matches(seed, code):
                return 400, {"error": "that code did not match the device; add it again"}
            if second != code.strip() and not totp.matches(seed, second):
                return 400, {"error": "the second code did not match the device; add it again"}
            ACCOUNTS.set_mfa(account_id, principal["username"], serial, seed)
            return 200, {"ok": True, "serial": serial}
        if serial not in self._unassigned_devices(account_id):
            return 400, {"error": "that device is not an unassigned device in this account"}
        if not totp.matches(seed, code) or (
            second != code.strip() and not totp.matches(seed, second)
        ):
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            return 400, {"error": "that code did not match the device; add it again"}
        ok, body = iam_request(
            account_id,
            "EnableMFADevice",
            UserName=principal["username"],
            SerialNumber=serial,
            AuthenticationCode1=code,
            AuthenticationCode2=second,
        )
        if not ok:
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            return 502, {"error": f"EnableMFADevice failed: {body[:120]}"}
        old = str(principal.get("mfa_serial") or "")
        if old and old != serial:
            iam_request(
                account_id,
                "DeactivateMFADevice",
                UserName=principal["username"],
                SerialNumber=old,
            )
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=old)
        ACCOUNTS.set_mfa(account_id, principal["username"], serial, seed)
        return 200, {"ok": True, "serial": serial}

    def _mfa_enrol(self) -> None:
        """Verify a code pair for the pending seed, enable the device, and remember the seed."""
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        payload = self._body()
        status, body = self._mfa_enable(
            account,
            principal,
            str(payload.get("serial") or "").strip(),
            str(payload.get("seed") or "").strip(),
            str(payload.get("code") or "").strip(),
            str(payload.get("code2") or "").strip(),
        )
        return self._json(status, body)

    def _mfa_disable(
        self, account: dict, principal: dict, serial: str
    ) -> tuple[int, dict]:
        """Remove the caller's device, or an unassigned one left behind."""
        account_id = account["account_id"]
        own = principal.get("mfa_serial") or ""
        if not serial:
            serial = own
        if not serial:
            return 404, {"error": "no MFA device to remove"}
        if serial == own:
            if principal.get("role") != "root":
                iam_request(
                    account_id,
                    "DeactivateMFADevice",
                    UserName=principal["username"],
                    SerialNumber=serial,
                )
                iam_request(
                    account_id, "DeleteVirtualMFADevice", SerialNumber=serial
                )
            ACCOUNTS.clear_mfa(account_id, principal["username"])
            return 200, {"ok": True, "removed": serial}
        if serial in self._unassigned_devices(account_id):
            iam_request(account_id, "DeleteVirtualMFADevice", SerialNumber=serial)
            return 200, {"ok": True, "removed": serial}
        return 403, {"error": "that MFA device belongs to another user"}

    def _mfa_status(self) -> None:
        """The signed-in principal's MFA state, plus the account root's for the dashboard."""
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        _, body = iam_request(
            account["account_id"], "ListVirtualMFADevices", AssignmentStatus="Any"
        )
        devices = []
        for member in xml_members(body, "VirtualMFADevices"):
            user = xml_value(member, "UserName")
            devices.append(
                {
                    "serial": xml_value(member, "SerialNumber"),
                    "user": user,
                    "enabled": bool(user),
                }
            )
        root = ((account.get("users") or {}).get(ACCOUNTS._key("root")) or {})
        return self._json(
            200,
            {
                "enabled": bool(principal.get("mfa_enabled")),
                "serial": principal.get("mfa_serial", ""),
                "devices": devices,
                "root_enabled": bool(root.get("mfa_enabled")),
                "root_serial": root.get("mfa_serial", ""),
            },
        )

    def _mfa_remove(self) -> None:
        """Remove the caller's device, or an unassigned one left behind."""
        _info, account, principal = self._signed_in_principal()
        if account is None:
            return
        params = parse_qs(urlsplit(self.path).query)
        serial = (params.get("serial") or [""])[0].strip()
        status, body = self._mfa_disable(account, principal, serial)
        return self._json(status, body)

    def _mfa_target(
        self, username: str, hint: str = ""
    ) -> tuple[dict | None, dict | None, tuple[int, dict] | None]:
        """Resolve a named principal for the console's user-detail MFA controls."""
        found = self._find_principal(username, hint)
        if found is None:
            return None, None, (
                404,
                {"error": "unknown user, or the name needs an account"},
            )
        account_id, _record = found
        if not self._can_touch(self._caller(), account_id):
            return None, None, (
                403,
                {"error": "this user belongs to a different account"},
            )
        account = ACCOUNTS.by_ref(account_id)
        principal = (
            ((account or {}).get("users") or {}).get(ACCOUNTS._key(username))
            if account
            else None
        )
        if account is None or principal is None:
            return None, None, (404, {"error": "unknown user"})
        return account, principal, None

    def _user_mfa_get(self, username: str) -> None:
        """One named user's MFA state, for the IAM user detail window."""
        params = parse_qs(urlsplit(self.path).query)
        hint = (params.get("account") or [""])[0].strip()
        account, principal, problem = self._mfa_target(username, hint)
        if problem:
            return self._json(problem[0], problem[1])
        return self._json(
            200,
            {
                "user": principal["username"],
                "account": account["account_id"],
                "enabled": bool(principal.get("mfa_enabled")),
                "serial": principal.get("mfa_serial", ""),
            },
        )

    def _user_mfa_device(self, username: str) -> None:
        payload = self._body()
        hint = str(payload.get("account") or "").strip()
        account, principal, problem = self._mfa_target(username, hint)
        if problem:
            return self._json(problem[0], problem[1])
        status, body = self._mfa_start(account, principal)
        return self._json(status, body)

    def _user_mfa_enrol(self, username: str) -> None:
        payload = self._body()
        hint = str(payload.get("account") or "").strip()
        account, principal, problem = self._mfa_target(username, hint)
        if problem:
            return self._json(problem[0], problem[1])
        status, body = self._mfa_enable(
            account,
            principal,
            str(payload.get("serial") or "").strip(),
            str(payload.get("seed") or "").strip(),
            str(payload.get("code") or "").strip(),
            str(payload.get("code2") or "").strip(),
        )
        return self._json(status, body)

    def _user_mfa_disable(self, username: str) -> None:
        params = parse_qs(urlsplit(self.path).query)
        hint = (params.get("account") or [""])[0].strip()
        account, principal, problem = self._mfa_target(username, hint)
        if problem:
            return self._json(problem[0], problem[1])
        status, body = self._mfa_disable(account, principal, "")
        return self._json(status, body)

    def _update_me(self) -> None:
        """Let a signed-in principal change its own name, email and password."""
        info = session_info(self._session_token())
        if not info:
            return self._json(400, {"error": "sign in to change your own account"})
        payload = self._body()
        account = ACCOUNTS.by_ref(info.get("account", "")) or {}
        username = info.get("user", "")
        if not account or username not in (account.get("users") or {}):
            return self._json(400, {"error": "this session has no local account"})
        name = payload.get("name")
        email = payload.get("email")
        current = str(payload.get("current_password") or "")
        new = str(payload.get("new_password") or "")
        if new:
            if len(new) < 8:
                return self._json(
                    400, {"error": "the new password must be at least 8 characters"}
                )
            if USERS.verify(account["account_id"], username, current) is None:
                return self._json(
                    403, {"error": "the current password is not correct"}
                )
        if email is not None:
            email = str(email).strip()
            if email and not looks_like_email(email):
                return self._json(
                    400, {"error": "that email address does not look right"}
                )
            if email and USERS.email_taken(account["account_id"], username, email):
                return self._json(
                    409, {"error": "that email address already belongs to a principal"}
                )
            USERS.update_email(account["account_id"], username, email)
        if name is not None:
            ACCOUNTS.set_name(account["account_id"], str(name).strip())
        if new:
            USERS.set_password(account["account_id"], username, new, reset_required=False)
        updated = ACCOUNTS.by_ref(account["account_id"]) or {}
        record = USERS.get(account["account_id"], username) or {}
        return self._json(
            200,
            {
                "user": username,
                "account": account["account_id"],
                "name": updated.get("name", ""),
                "email": record.get("email") or "",
            },
        )

    def _shell_request(self):
        payload = self._body()
        info = self._caller()
        account = str(payload.get("account") or info.get("account") or "").strip()
        region = str(payload.get("region") or DEFAULT_REGION).strip()
        owner = shell.owner_key(self._session_token(), account)
        return payload, info, account, region, owner

    def _shell_start(self) -> None:
        payload, info, account, region, owner = self._shell_request()
        target = ACCOUNTS.by_ref(account)
        if target is None:
            return self._json(404, {"error": "unknown account"})
        if not self._can_touch(info, target["account_id"]):
            return self._json(
                403, {"error": "this account is not signed in to that tenancy"}
            )
        if region not in ACCOUNTS.regions_of(target):
            return self._json(
                403, {"error": f"region {region} is not enabled for this account"}
            )
        try:
            answer = shell.start(
                target["account_id"], region, owner, info.get("user") or ""
            )
        except shell.ShellError as exc:
            return self._json(409, {"error": str(exc)})
        return self._json(200, answer)

    def _shell_io(self) -> None:
        payload, _info, _account, _region, owner = self._shell_request()
        try:
            answer = shell.io(
                str(payload.get("id") or ""),
                owner,
                str(payload.get("input") or ""),
            )
        except shell.ShellError as exc:
            return self._json(
                404,
                {
                    "error": str(exc),
                    "output": "",
                    "alive": False,
                    "exit": None,
                },
            )
        return self._json(200, answer)

    def _shell_stop(self) -> None:
        payload, _info, _account, _region, owner = self._shell_request()
        stopped = shell.stop(str(payload.get("id") or ""), owner)
        return self._json(200 if stopped else 404, {"ok": stopped})

    def _shell_file_owner(self, params: dict) -> str:
        info = self._caller()
        account = (params.get("account") or [""])[0].strip() or info.get("account", "")
        return shell.owner_key(self._session_token(), account)

    @staticmethod
    def _shell_file_status(message: str) -> int:
        if "no such CloudShell session" in message or "no such file" in message:
            return 404
        return 400

    def _shell_download(self) -> None:
        params = parse_qs(urlsplit(self.path).query)
        session_id = (params.get("id") or [""])[0].strip()
        name = (params.get("name") or [""])[0].strip()
        owner = self._shell_file_owner(params)
        try:
            served, data = shell.read_file(session_id, owner, name)
        except shell.ShellError as exc:
            return self._json(self._shell_file_status(str(exc)), {"error": str(exc)})
        return self._bytes(data, "application/octet-stream", filename=served)

    def _shell_upload(self) -> None:
        params = parse_qs(urlsplit(self.path).query)
        session_id = (params.get("id") or [""])[0].strip()
        name = (params.get("name") or [""])[0].strip()
        owner = self._shell_file_owner(params)
        data = self._read_body()
        try:
            answer = shell.write_file(session_id, owner, name, data)
        except shell.ShellError as exc:
            return self._json(self._shell_file_status(str(exc)), {"error": str(exc)})
        return self._json(200, answer)

    def _route_post(self):
        path = without_console_prefix(urlsplit(self.path).path)
        if path == "/signup":
            return self._signup()
        if path == "/forgot":
            return self._forgot_submit()
        if path == "/reset":
            return self._reset_submit()
        if path.startswith("/api"):
            path = self._api_path(path)
        if path == "/api/auth/login":
            return self._auth_login()
        if path == "/api/auth/switch":
            return self._auth_switch()
        if path == "/api/auth/logout":
            return self._auth_logout()
        if path == "/api/auth/mfa":
            return self._auth_mfa()
        if path == "/api/auth/reset-password":
            return self._auth_reset_password()
        if path == "/api/auth/remember":
            # Multi-session opt-in: hand this session's own token back so the browser can switch to it.
            token = self._session_token()
            info = session_info(token) if token else None
            if info is None:
                return self._json(401, {"error": "sign in first"})
            return self._json(
                200,
                {
                    "token": token,
                    "user": info.get("user"),
                    "alias": info.get("alias"),
                    "account": info.get("account"),
                    "role": info.get("role"),
                },
            )
        if path == "/api/me":
            return self._update_me()
        if not self._require_admin():
            return
        if path == "/api/shell":
            return self._shell_start()
        if path == "/api/shell/io":
            return self._shell_io()
        if path == "/api/shell/stop":
            return self._shell_stop()
        if path == "/api/shell/upload":
            return self._shell_upload()
        if path == "/api/account":
            return self._account_update()
        if path == "/api/account/close":
            return self._account_close()
        if path == "/api/organizations":
            return self._organization_create()
        if path == "/api/organizations/leave":
            return self._organization_leave()
        if path == "/api/organizations/accounts/close":
            return self._organization_close_accounts()
        if path == "/api/organizations/accounts/password":
            return self._organization_member_password()
        if path == "/api/users":
            payload = self._body()
            info = self._caller()
            username = str(payload.get("username") or "").strip()
            password = str(payload.get("password") or "")
            role = str(payload.get("role") or "iam").strip().lower()
            email = str(payload.get("email") or "").strip()
            target = ACCOUNTS.by_ref(str(payload.get("account") or info.get("account") or ""))
            if role != "iam":
                # One root per account, as in AWS: the rest are IAM users.
                return self._json(400, {"error": "a user added here is an IAM user"})
            if not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", username):
                return self._json(
                    400,
                    {
                        "error": "a username is required: 3-32 letters, digits, "
                        "dot, dash or underscore"
                    },
                )
            if len(password) < 8:
                return self._json(
                    400, {"error": "the password must be at least 8 characters"}
                )
            if target is None or not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "you can only add users to your own account"}
                )
            if USERS.exists(target["account_id"], username):
                return self._json(409, {"error": "that username is already taken"})
            if email and USERS.email_taken(target["account_id"], username, email):
                return self._json(
                    409, {"error": "that email address already belongs to a principal"}
                )
            reset_required = bool(
                payload.get("reset_required") or payload.get("password_reset_required")
            )
            principal = ACCOUNTS.add_principal(target["account_id"], username, role)
            if principal is None:
                return self._json(409, {"error": "that username is already taken"})
            USERS.create(
                username,
                email,
                password,
                target["account_id"],
                role,
                password_reset_required=reset_required,
            )
            problem = ensure_iam_user(target, principal)
            if problem:
                ACCOUNTS.remove_principal(target["account_id"], username)
                USERS.delete(target["account_id"], username)
                return self._json(502, {"error": problem})
            return self._json(
                200,
                {
                    "user": username,
                    "role": role,
                    "account": target["account_id"],
                    "alias": target["alias"],
                },
            )
        reset = re.fullmatch(r"/api/users/([^/]+)/password", path)
        if reset:
            return self._reset_user_password(unquote(reset.group(1)))
        reset_link = re.fullmatch(r"/api/users/([^/]+)/reset-link", path)
        if reset_link:
            return self._issue_reset_link(unquote(reset_link.group(1)))
        user_email = re.fullmatch(r"/api/users/([^/]+)/email", path)
        if user_email:
            return self._user_email_update(unquote(user_email.group(1)))
        sign_in = re.fullmatch(r"/api/users/([^/]+)/sign-in", path)
        if sign_in:
            return self._sign_in_profile_update(unquote(sign_in.group(1)))
        user_mfa_device = re.fullmatch(r"/api/users/([^/]+)/mfa/device", path)
        if user_mfa_device:
            return self._user_mfa_device(unquote(user_mfa_device.group(1)))
        user_mfa_enrol = re.fullmatch(r"/api/users/([^/]+)/mfa/enrol", path)
        if user_mfa_enrol:
            return self._user_mfa_enrol(unquote(user_mfa_enrol.group(1)))
        if path == "/api/mfa/device":
            return self._mfa_device()
        if path == "/api/mfa/enrol":
            return self._mfa_enrol()
        if path == "/api/credentials":
            payload = self._body()
            info = session_info(self._session_token()) or {}
            account_obj = ACCOUNTS.by_ref(info.get("account", ""))
            principal = ((account_obj or {}).get("users") or {}).get(
                info.get("user", "")
            )
            if account_obj is None or principal is None:
                return self._json(
                    400, {"error": "sign in as an account principal first"}
                )
            action = str(payload.get("action", "rotate")).strip().lower()
            key: dict | None = None
            if action == "delete":
                key_id = str(payload.get("access_key_id", "")).strip()
                if not key_id:
                    return self._json(400, {"error": "access_key_id is required"})
                problem = delete_access_key(
                    account_obj, principal, key_id
                )
            elif action == "create":
                name = str(payload.get("name", "")).strip()
                if not re.fullmatch(r"[A-Za-z0-9._ -]{1,32}", name):
                    return self._json(
                        400,
                        {
                            "error": "a key name is required: 1-32 letters, "
                            "digits, dot, dash, underscore or space"
                        },
                    )
                key, problem = create_access_key(account_obj, principal, name)
            elif action == "rotate":
                key, problem = rotate_credentials(
                    account_obj["account_id"], principal["username"]
                )
            else:
                return self._json(400, {"error": f"unknown action: {action}"})
            if problem:
                return self._json(502, {"error": problem})
            return self._json(
                200,
                {
                    "account": account_obj["account_id"],
                    "user": principal["username"],
                    "max_keys": MAX_ACCESS_KEYS,
                    "keys": credentials_keys(account_obj, principal),
                    # The secret is only ever handed back when a key is created.
                    "key": key,
                    "aws_access_key_id": (key or {}).get("access_key_id"),
                    "aws_secret_access_key": (key or {}).get("secret_access_key"),
                    "region": DEFAULT_REGION,
                    "regions": ACCOUNTS.regions_of(account_obj),
                },
            )
        if path == "/api/s3/object":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.put_object(
                bucket,
                key,
                str(payload.get("body") or ""),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-tags":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.write_object_tags(
                bucket,
                key,
                payload.get("tags"),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-annotation":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key or not name:
                return self._json(
                    400, {"error": "a bucket, a key and an annotation name are required"}
                )
            call = lambda method, target_path, body, headers=None: signed_rest(  # noqa: E731
                "s3", target["account_id"], region, method, target_path, body, headers
            )
            if payload.get("remove"):
                result = buckets.clear_annotation(bucket, key, name, call)
            else:
                result = buckets.write_annotation(
                    bucket, key, name, str(payload.get("body") or ""), call
                )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-retention":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.write_retention(
                bucket,
                key,
                payload.get("mode"),
                payload.get("until"),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-legal-hold":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.write_legal_hold(
                bucket,
                key,
                payload.get("status"),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/multipart-create":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            result = buckets.create_multipart(
                bucket,
                key,
                str(payload.get("content_type") or ""),
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/multipart-part":
            # The body is the part itself; the upload id and part number travel in the query.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            key = (params.get("key") or [""])[0]
            upload_id = (params.get("upload_id") or [""])[0]
            part_number = (params.get("part_number") or ["0"])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key or not upload_id:
                return self._json(
                    400, {"error": "a bucket, a key and an upload id are required"}
                )
            try:
                number = int(part_number)
            except ValueError:
                return self._json(400, {"error": "the part number must be a number"})
            result = buckets.upload_part(
                bucket,
                key,
                upload_id,
                number,
                self._read_body(),
                lambda method, target_path, body: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path, body
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path in ("/api/s3/multipart-complete", "/api/s3/multipart-abort"):
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            upload_id = str(payload.get("upload_id") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket or not key or not upload_id:
                return self._json(
                    400, {"error": "a bucket, a key and an upload id are required"}
                )
            def call(method, target_path, body, headers=None):
                return signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                )
            if path.endswith("complete"):
                result = buckets.complete_multipart(
                    bucket, key, upload_id, payload.get("parts"), call
                )
            else:
                result = buckets.abort_multipart(bucket, key, upload_id, call)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-upload":
            # The body is the object itself, not base64 in JSON; the browser's file type is passed through.
            params = parse_qs(urlsplit(self.path).query)
            account = (params.get("account") or [""])[0].strip()
            region = (params.get("region") or [DEFAULT_REGION])[0]
            bucket = (params.get("bucket") or [""])[0].strip()
            key = (params.get("key") or [""])[0]
            info = self._caller()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            # Read the body first: an early return would leave the file in the socket.
            data = self._read_body()
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            if len(data) > MAX_UPLOAD_BYTES:
                return self._json(
                    413,
                    {
                        "error": (
                            f"that file is {len(data)} bytes; this console uploads up to "
                            f"{MAX_UPLOAD_BYTES} in one request"
                        )
                    },
                )
            result = buckets.put_object(
                bucket,
                key,
                data,
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3", target["account_id"], region, method, target_path, body, headers
                ),
                content_type=safe_content_type(self.headers.get("Content-Type", "")),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region, bucket=bucket),
            )
        if path == "/api/s3/object-copy":
            # CopyObject is a PUT to the destination, so the call is signed where the destination lives.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            destination = str(payload.get("destination") or "").strip()
            destination_key = str(payload.get("destination_key") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key or not destination:
                return self._json(
                    400, {"error": "a source bucket and key, and a destination bucket, are required"}
                )
            destination_key = destination_key or key
            where = buckets.head_bucket(
                destination,
                lambda method, target_path: signed_rest_raw(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            if not where.get("ok"):
                return self._json(502, {"error": where.get("error", "could not place the destination")})
            if not where.get("exists"):
                return self._json(
                    400, {"error": f"BucketNotFound: {destination} does not exist"}
                )
            destination_region = where.get("region") or region
            result = buckets.copy_object(
                bucket,
                key,
                destination,
                destination_key,
                lambda method, target_path, body, headers=None: signed_rest(
                    "s3",
                    target["account_id"],
                    destination_region,
                    method,
                    target_path,
                    body,
                    headers,
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(
                    result,
                    account=target["account_id"],
                    region=destination_region,
                ),
            )
        if path == "/api/s3/object-version-delete":
            # DeleteObject with a versionId: one version goes, the rest of the key stays.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "")
            version_id = str(payload.get("version_id") or "")
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key or not version_id:
                return self._json(
                    400, {"error": "a bucket, a key and a version id are required"}
                )
            result = buckets.delete_version(
                bucket,
                key,
                version_id,
                lambda method, target_path: signed_rest(
                    "s3", target["account_id"], region, method, target_path
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-rewrite":
            # Storage class and per-object encryption are a CopyObject onto the object itself.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            storage_class = str(payload.get("storage_class") or "").strip()
            encryption = str(payload.get("encryption") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            if not storage_class and not encryption:
                return self._json(400, {"error": "nothing to change"})
            if storage_class and storage_class not in STORAGE_CLASSES:
                return self._json(400, {"error": f"unknown storage class: {storage_class}"})
            if encryption and encryption not in buckets.ENCRYPTION:
                return self._json(400, {"error": f"unknown encryption: {encryption}"})
            headers = {
                "x-amz-copy-source": f"/{quote(bucket, safe='')}/{quote(key, safe='')}",
            }
            if storage_class:
                headers["x-amz-storage-class"] = storage_class
            if encryption:
                headers["x-amz-server-side-encryption"] = encryption
            status, body = signed_rest(
                "s3",
                target["account_id"],
                region,
                "PUT",
                f"/{quote(bucket, safe='')}/{quote(key, safe='')}",
                "",
                headers,
            )
            if not 200 <= status < 300:
                return self._json(400, {"error": s3_error(body, status)})
            return self._json(
                200,
                {
                    "ok": True,
                    "status": status,
                    "bucket": bucket,
                    "key": key,
                    "storage_class": storage_class,
                    "encryption": encryption,
                    "account": target["account_id"],
                    "region": region,
                },
            )
        if path == "/api/s3/object-acl":
            # PutObjectAcl with a canned grant; a bucket that disables ACLs refuses it, and says so.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            key = str(payload.get("key") or "").strip()
            canned = str(payload.get("canned_acl") or "").strip()
            version_id = str(payload.get("version_id") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket or not key:
                return self._json(400, {"error": "a bucket and a key are required"})
            if canned not in OBJECT_ACLS:
                return self._json(400, {"error": f"unknown canned ACL: {canned}"})
            status, body = signed_rest(
                "s3",
                target["account_id"],
                region,
                "PUT",
                f"/{quote(bucket, safe='')}/{quote(key, safe='')}"
                + "?acl"
                + (f"&versionId={quote(version_id, safe='')}" if version_id else ""),
                "",
                {"x-amz-acl": canned},
            )
            if not 200 <= status < 300:
                return self._json(400, {"error": s3_error(body, status)})
            return self._json(
                200,
                {
                    "ok": True,
                    "status": status,
                    "bucket": bucket,
                    "key": key,
                    "version_id": version_id,
                    "canned_acl": canned,
                    "account": target["account_id"],
                    "region": region,
                },
            )
        if path == "/api/s3/empty":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            result = buckets.empty_bucket(
                bucket,
                lambda method, target_path, body="": signed_rest(
                    "s3", target["account_id"], region, method, target_path, body
                ),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/bucket-document":
            # One configuration document: save it or clear it, DELETE or empty document as S3 allows.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            document = str(payload.get("document") or "").strip()
            action = str(payload.get("action") or "save").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            if document not in buckets.EDITABLE:
                return self._json(
                    400, {"error": f"{document} is not a document this page writes"}
                )
            client = lambda method, target_path, body="", headers=None: signed_rest(  # noqa: E731
                "s3", target["account_id"], region, method, target_path, body, headers
            )
            if action == "clear":
                result = buckets.clear_document(bucket, document, client)
            else:
                text = str(payload.get("body") or "")
                if not text.strip():
                    return self._json(400, {"error": "the document is empty"})
                result = buckets.write_document(bucket, document, text, client)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/bucket-settings-edit":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            bucket = str(payload.get("bucket") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not bucket:
                return self._json(400, {"error": "a bucket is required"})
            result = buckets.update_settings(
                bucket,
                payload,
                lambda method, target_path, body="": signed_rest(
                    "s3",
                    target["account_id"],
                    region,
                    method,
                    target_path,
                    body,
                    principal=info.get("user") or "",
                ),
            )
            mfa = str(payload.get("mfa_delete") or "")
            if result.get("ok") and mfa in ("Enabled", "Disabled"):
                record_mfa_delete(bucket, region, target["account_id"], mfa)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/access-points":
            # The create form as one request: CreateAccessPoint, then the policy it carries.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.create(
                region, payload, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-lambda":
            # The Object Lambda create form: one configuration PUT creates the access point.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.create_object_lambda(
                region, payload, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-lambda-delete":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.delete_object_lambda(
                region, name, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/object-lambda-configuration":
            # PutAccessPointConfigurationForObjectLambda: the console edits the document it shows.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.write_object_lambda_configuration(
                region,
                name,
                payload.get("configuration"),
                s3control(target["account_id"], region),
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap":
            # An MRAP create is asynchronous: the token it answers with is described here and now.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.create_multi_region(
                payload, s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap-delete":
            # DeleteMultiRegionAccessPoint is asynchronous too: its token is described with it.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.delete_multi_region(
                name, s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap-policy":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.write_multi_region_policy(
                name, payload.get("policy"), s3control(target["account_id"], region)
            )
            failure = result.get("status") or 0
            return self._json(
                200
                if result.get("ok")
                else (failure if 400 <= failure < 500 else 502),
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/mrap-routes":
            # The one Multi-Region write that is not asynchronous, so the dials are read back.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            arn = str(payload.get("arn") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            result = accesspoints.write_multi_region_routes(
                arn, payload.get("routes"), s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/access-point-delete":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            result = accesspoints.delete(
                region, name, s3control(target["account_id"], region)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=target["account_id"], region=region),
            )
        if path == "/api/s3/access-point-policy-edit":
            # An empty policy deletes it, which is what removing the statement does.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            section = str(payload.get("section") or "general")
            name = str(payload.get("name") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if not name:
                return self._json(400, {"error": "an access point name is required"})
            rest = s3control(target["account_id"], region)
            result = (
                accesspoints.write_object_lambda_policy(region, name, payload.get("policy"), rest)
                if section == "object-lambda"
                else accesspoints.write_policy(region, name, payload.get("policy"), rest)
            )
            return self._json(
                200 if result.get("ok") else 400,
                dict(
                    result,
                    account=target["account_id"],
                    region=region,
                    section=section,
                ),
            )
        if path == "/api/s3/buckets":
            # The console's create page: one request that applies the whole form.
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            name = str(payload.get("bucket") or "").strip()
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not name:
                return self._json(400, {"error": "a bucket name is required"})
            # The namespace suffix is added server-side, so the claimed name is the bucket's name.
            name, problem = buckets.resolve_name(payload, region)
            if problem:
                return self._json(400, {"error": problem})
            if name in RESERVED_BUCKET_NAMES:
                return self._json(
                    400,
                    {
                        "error": f"{name} is reserved: Emuplane answers that path "
                        "itself, so a bucket with it could never be reached"
                    },
                )
            # The console mirrors the gateway's claim so its own registry view is current before the call.
            entry = bucket_owner(name)
            reserved = entry is None
            if entry is None:
                ok, message, code = reserve_across(name, region, target["account_id"])
                if not ok:
                    return self._json(code, {"error": message})
            elif (
                entry.get("account_id") != target["account_id"]
                or entry.get("region") != region
            ):
                return self._json(409, {"error": bucket_taken(name)})
            result = buckets.create(
                region,
                payload,
                lambda method, target_path, body, headers=None: signed_s3(
                    target["account_id"],
                    region,
                    method,
                    target_path,
                    body,
                    headers,
                    principal=info.get("user") or "",
                ),
            )
            if result.get("created") and result.get("ok"):
                # The gateway persists the flag on the claim too; this keeps the console's view immediate.
                if str(payload.get("mfa_delete") or "") == "Enabled":
                    REGISTRY.set_flag(name, "mfa_delete", "Enabled")
            elif reserved:
                release_across(name)
            return self._json(
                200 if result.get("ok") else 400,
                dict(result, account=account, region=region, service="s3"),
            )
        if path == "/api/exec":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            service = str(payload.get("service") or "").strip()
            operation = str(payload.get("operation") or "").strip()
            params = payload.get("params") or {}
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            if not isinstance(params, dict):
                return self._json(400, {"error": "params must be an object"})
            if service == "s3" and operation == "delete-bucket":
                deleted = str(params.get("Bucket") or "")
                if deleted and bucket_mfa_delete(deleted) == "Enabled":
                    return self._json(409, {"error": MFA_REQUIRED_BUCKET})
            call, rest = self._principal_calls(info)
            result = console.run_action(
                service, operation, params, account, region, call, rest
            )
            if result.get("ok"):
                created = owner_name(params)
                if created:
                    OWNERS.record(
                        account, region, service, created, info.get("user") or "token"
                    )
            return self._json(
                200 if result.get("ok") else 400,
                dict(
                    result,
                    account=account,
                    region=region,
                    service=service,
                    operation=operation,
                ),
            )
        if path == "/api/ecr/image-sizes":
            payload = self._body()
            info = self._caller()
            account = str(payload.get("account") or info.get("account") or "").strip()
            region = str(payload.get("region") or DEFAULT_REGION).strip()
            repository = str(payload.get("repository") or "").strip()
            digests = payload.get("digests")
            if not repository:
                return self._json(400, {"error": "repository is required"})
            if digests is not None and not isinstance(digests, list):
                return self._json(400, {"error": "digests must be a list"})
            target = ACCOUNTS.by_ref(account)
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            if region not in ACCOUNTS.regions_of(target):
                return self._json(
                    403, {"error": f"region {region} is not enabled for this account"}
                )
            call, _rest = self._principal_calls(info)
            sizes = ecr_sizes.image_sizes(
                call,
                account,
                region,
                repository,
                [str(item) for item in digests] if digests else None,
            )
            return self._json(
                200,
                {
                    "sizes": sizes,
                    "cache_seconds": ecr_sizes.cache_seconds(),
                    "account": account,
                    "region": region,
                    "repository": repository,
                },
            )
        if path == "/api/accounts":
            payload = self._body()
            info = self._caller()
            if not self._platform(info):
                return self._json(
                    403,
                    {"error": "only the platform administrator can provision accounts"},
                )
            username = str(payload.get("username", "")).strip()
            email = str(payload.get("email", "")).strip()
            password = str(payload.get("password", ""))
            display_name = str(payload.get("name", "")).strip()
            if not re.fullmatch(r"[A-Za-z0-9._-]{3,32}", username):
                return self._json(
                    400,
                    {
                        "error": "username must be 3-32 characters: letters, "
                        "digits, dot, dash or underscore"
                    },
                )
            if email and not looks_like_email(email):
                return self._json(400, {"error": "that email address does not look right"})
            if email and USERS.all_by_email(email):
                return self._json(
                    400, {"error": "that email address already belongs to a principal"}
                )
            if len(password) < 8:
                return self._json(
                    400, {"error": "password must be at least 8 characters"}
                )
            if ACCOUNTS.alias_taken(username):
                return self._json(400, {"error": "an account with that name already exists"})
            account, principal = ACCOUNTS.create("root", username)
            if display_name:
                ACCOUNTS.set_name(account["account_id"], display_name)
            USERS.create(
                "root", email, password, account["account_id"],
                principal.get("role", "root"),
            )
            _key, problem = create_access_key(account, principal, "primary")
            if problem:
                return self._json(502, {"error": problem})
            return self._json(
                201,
                {
                    "user": principal["username"],
                    "account_name": username,
                    "account_id": account["account_id"],
                    "alias": account["alias"],
                    "iam_user": principal.get("iam_user"),
                    "aws_access_key_id": principal.get("access_key_id"),
                    "aws_secret_access_key": principal.get("secret_access_key"),
                    "region": DEFAULT_REGION,
                    "regions": ACCOUNTS.regions_of(account),
                },
            )
        match = re.fullmatch(r"/api/accounts/([0-9]{12})/disabled", path)
        if match:
            payload = self._body()
            info = self._caller()
            if not self._platform(info):
                return self._json(
                    403, {"error": "only the platform administrator can disable accounts"}
                )
            account = ACCOUNTS.by_ref(match.group(1))
            if account is None:
                return self._json(404, {"error": "unknown account"})
            disabled = bool(payload.get("disabled", True))
            account, problem = ACCOUNTS.set_disabled(account["account_id"], disabled)
            if problem:
                return self._json(400, {"error": problem})
            if disabled:
                purge_sessions(account["account_id"])
            return self._json(
                200,
                {"account": account["account_id"], "disabled": disabled},
            )
        if path == "/api/regions":
            payload = self._body()
            info = self._caller()
            target = ACCOUNTS.by_ref(
                str(payload.get("account") or info.get("account") or "").strip()
            )
            if target is None:
                return self._json(404, {"error": "unknown account"})
            if not self._can_touch(info, target["account_id"]):
                return self._json(
                    403, {"error": "this account is not signed in to that tenancy"}
                )
            region = str(payload.get("region", "")).strip()
            if region not in REGION_CHOICES:
                return self._json(400, {"error": "unknown region"})
            enabled = bool(payload.get("enabled", True))
            current = set(ACCOUNTS.regions_of(target))
            if enabled:
                current.add(region)
            elif region != DEFAULT_REGION:
                current.discard(region)
            account = ACCOUNTS.set_regions(target["account_id"], sorted(current))
            return self._json(
                200,
                {
                    "account": account["account_id"],
                    "regions": ACCOUNTS.regions_of(account),
                },
            )
        if path == "/api/refresh":
            self._body()
            return self._json(200, refresh_registry())
        if path == "/api/reserve":
            payload = self._body()
            name = str(payload.get("name", "")).strip()
            region = str(payload.get("region", DEFAULT_REGION)).strip()
            if not name:
                return self._json(400, {"error": "name required"})
            ok, message, code = reserve_across(name, region)
            if not ok:
                return self._json(code, {"error": message})
            return self._json(201, {"bucket": name, "region": region})
        match = re.fullmatch(r"/api/nodes/([^/]+)/reset", path)
        if match:
            node = node_by_name(match.group(1))
            if not node:
                return self._json(404, {"error": "unknown node"})
            status, _ = node_request(node, "POST", "/_ministack/reset", timeout=30)
            with REGISTRY.lock:
                for bucket in [
                    name
                    for name, entry in REGISTRY.buckets.items()
                    if entry["node"] == node["name"]
                ]:
                    REGISTRY.buckets.pop(bucket, None)
                cached = REGISTRY.nodes.get(node["name"], {})
                if cached:
                    cached["buckets"] = []
                REGISTRY.save()
            return self._json(
                200 if status == 200 else 502, {"node": node["name"], "upstream": status}
            )
        self._json(404, {"error": "not found"})

    def _route_delete(self):
        if not self._require_admin():
            return
        path = without_console_prefix(urlsplit(self.path).path)
        if path.startswith("/api"):
            path = self._api_path(path)
        user_mfa = re.fullmatch(r"/api/users/([^/]+)/mfa", path)
        if user_mfa:
            return self._user_mfa_disable(unquote(user_mfa.group(1)))
        user = re.fullmatch(r"/api/users/([^/]+)", path)
        if user:
            return self._delete_user(unquote(user.group(1)))
        if path == "/api/mfa":
            return self._mfa_remove()
        match = re.fullmatch(r"/api/accounts/([0-9]{12})", path)
        if match:
            info = self._caller()
            if not self._platform(info):
                return self._json(
                    403,
                    {"error": "only the platform administrator can delete accounts"},
                )
            account = ACCOUNTS.by_ref(match.group(1))
            if account is None:
                return self._json(404, {"error": "unknown account"})
            if info and account["account_id"] == info.get("account"):
                return self._json(
                    400, {"error": "you cannot delete the account you are signed in to"}
                )
            delete_account(account)
            return self._json(
                200,
                {"deleted": account["account_id"], "alias": account["alias"]},
            )
        match = re.fullmatch(r"/api/buckets/([^/]+)", path)
        if match:
            REGISTRY.release(match.group(1))
            return self._json(200, {"removed": match.group(1)})
        self._json(404, {"error": "not found"})

    def do_GET(self):
        self._amzn_request_id = request_id_from_headers(self.headers)
        self._body_buffer = None
        return self._timed(self._route_get)

    def do_POST(self):
        self._amzn_request_id = request_id_from_headers(self.headers)
        self._body_buffer = None
        # Read it before routing: an early refusal must not leave bytes on a keep-alive socket.
        self._read_body()
        return self._timed(self._route_post)

    def do_DELETE(self):
        self._amzn_request_id = request_id_from_headers(self.headers)
        self._body_buffer = None
        self._read_body()
        return self._timed(self._route_delete)

    def _with_principal(self, handler):
        """Serve one request with its caller as the signing principal, so every call is the client's."""
        info = session_info(self._session_token()) or {}
        token = CALLER_PRINCIPAL.set(info.get("user") or "")
        try:
            return handler()
        finally:
            CALLER_PRINCIPAL.reset(token)

    def _timed(self, handler):
        started = time.monotonic()
        path = without_console_prefix(urlsplit(self.path).path)
        tracked = path not in metrics.EXCLUDED_PATHS
        if tracked:
            metrics.inc_in_flight("console")
        span = (
            traces.start_span("console", self.command, path, self.headers)
            if tracked
            else None
        )
        try:
            return self._with_principal(handler)
        finally:
            if tracked:
                metrics.dec_in_flight("console")
                metrics.record_http(
                    surface="console",
                    method=self.command,
                    service="console",
                    status=getattr(self, "_response_status", 0),
                    duration=time.monotonic() - started,
                )
            traces.finish_span(
                span,
                status=getattr(self, "_response_status", 0),
                service="console",
            )
            debug_line(
                "control",
                "console request",
                request_id=self._console_request_id(),
                method=self.command,
                path=path,
                status=getattr(self, "_response_status", 0),
                duration_ms=round((time.monotonic() - started) * 1000, 3),
            )

    # ---------------------------------------------------------------- pages

    def _layout(self, title: str, body: str) -> str:
        info = session_info(self._session_token()) or {}
        if info:
            identity = (
                '<details class="user">'
                f'<summary>{html.escape(info.get("user") or "user")}</summary>'
                '<div class="panel">'
                f'<p class="muted">{html.escape(info.get("role") or "-")} · '
                f'account <code>{html.escape(info.get("account") or "-")}</code> '
                f'({html.escape(info.get("alias") or "-")})</p>'
                f'<a href="{console_path("/users")}">Users</a>'
                f'<a href="{console_path("/logout")}">Sign out</a>'
                "</div></details>"
            )
        else:
            identity = ""
        services = health_snapshot().get("services", {})
        groups = grouped_services(services)
        if groups:
            menu = "".join(
                f"<h3>{html.escape(label)}</h3>"
                + "".join(
                    f'<a href="{console_path("/services")}#{html.escape(name)}">{html.escape(name)}</a>'
                    for name in names
                )
                for label, names in groups
            )
            services_nav = (
                '<details class="menu"><summary>Services</summary>'
                f'<div class="panel">{menu}</div></details>'
            )
        else:
            services_nav = f'<a href="{console_path("/services")}">Services</a>'
        resources_nav = f'<a href="{console_path("/resources")}">Resources</a>'
        return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title><style>{PAGE_STYLE}</style></head>
<body>
<nav><a href="{console_path("/")}">Overview</a>{services_nav}<a href="{console_path("/s3")}">S3</a>
<a href="{console_path("/users")}">Users</a>{resources_nav}<span style="flex:1"></span>{identity}</nav>
{body}
<p class="muted" style="margin-top:2rem">Control <a href="{html.escape(console_address())}">{html.escape(console_address())}</a>
· gateway <a href="{html.escape(GATEWAY_URL)}">{html.escape(GATEWAY_URL)}</a> · API {API_VERSION}</p>
</body></html>"""

    def _dashboard(self) -> str:
        health = health_snapshot()
        node_health = health.get("nodes", {})
        registry = current_buckets()
        nodes = "".join(
            "<tr>"
            f"<td>{html.escape(node['name'])}</td>"
            f"<td>{html.escape(node['region'])}</td>"
            f"<td>{html.escape(node.get('account_id', ''))}</td>"
            f"<td>{'<span class=up>UP</span>' if node_health.get(node['name'], {}).get('reachable') else '<span class=down>DOWN</span>'}</td>"
            f"<td>{html.escape(str(node_health.get(node['name'], {}).get('version', '-')))}</td>"
            f"<td>{html.escape(str(node_health.get(node['name'], {}).get('checked_at', '-')))}</td>"
            f"<td>{html.escape(str(node_health.get(node['name'], {}).get('joined', '-')))}</td>"
            "</tr>"
            for node in NODES
        )
        mesh_html = ""
        info = session_info(self._session_token()) or {}
        account = info.get("account") or "unassigned"
        alias = info.get("alias") or "-"
        role = info.get("role") or "-"
        signed_in_as = info.get("user") or "-"
        regions = ", ".join(sorted(SEEN_REGIONS)) or "none seen yet"
        registered = len(registry)
        account_obj = ACCOUNTS.by_ref(account) if account else None
        principal = ((account_obj or {}).get("users") or {}).get(signed_in_as) or {}
        if principal.get("access_key_id"):
            key_id = principal["access_key_id"]
            creds = f"""
<h2>Credentials</h2>
<p class="muted">IAM user <code>{html.escape(principal.get('iam_user', ''))}</code> ·
access key <code>{html.escape(mask(key_id))}</code></p>
<details><summary>Show access key ID and secret</summary>
<p class="muted">Access key ID <code>{html.escape(key_id)}</code><br>
Secret <code>{html.escape(principal.get('secret_access_key', ''))}</code></p></details>
<p class="muted">Point any AWS client at
<a href="{html.escape(GATEWAY_URL)}">{html.escape(GATEWAY_URL)}</a>.
The account ID alone also works as a root access key (any secret).</p>
<form id="credrotate"><button>Rotate access key</button></form>"""
        else:
            creds = """
<h2>Credentials</h2>
<p class="muted">No IAM access key has been issued for this principal.</p>
<form id="credrotate"><button>Issue access key</button></form>"""
        region_options = "".join(
            f'<option value="{html.escape(region)}"'
            f'{" selected" if region == DEFAULT_REGION else ""}>'
            f"{html.escape(region)}</option>"
            for region in sorted(set(REGION_CHOICES) | SEEN_REGIONS)
        )
        body = f"""
<h1>Overview</h1>
<p class="muted">Account <code>{html.escape(account)}</code>
(<code>{html.escape(alias)}</code>) · {html.escape(role)} · regions seen:
{html.escape(regions)}</p>
<p class="muted">Gateway
<a href="{html.escape(GATEWAY_URL)}">{html.escape(GATEWAY_URL)}</a> ·
console <a href="{html.escape(console_address())}">{html.escape(console_address())}</a> ·
checked {html.escape(health.get('checked_at', '-'))}</p>
{creds}
<h2>Emulator</h2>
<table><thead><tr><th>Node</th><th>Home region</th><th>Account</th><th>Health</th>
<th>Version</th><th>Last checked</th><th>Joined</th></tr></thead>
<tbody>{nodes}</tbody></table>
{mesh_html}
<p class="muted">{registered} bucket name(s) registered.
<a href="{console_path("/services")}">All services →</a></p>
<h2>Actions</h2>
<form id="reserve">
  <input name="name" placeholder="bucket-name" required>
  <select name="region">{region_options}</select>
  <button>Reserve bucket</button>
</form>
<form id="refresh"><button>Refresh registry from nodes</button></form>
<script>
const token = () => '';
document.getElementById('reserve').onsubmit = async (event) => {{
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.target));
  const response = await fetch('/api/reserve', {{
    method: 'POST', headers: {{'Content-Type': 'application/json'}},
    body: JSON.stringify(data)}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
document.getElementById('refresh').onsubmit = async (event) => {{
  event.preventDefault();
  const response = await fetch('/api/refresh', {{method: 'POST'}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
document.getElementById('credrotate').onsubmit = async (event) => {{
  event.preventDefault();
  const response = await fetch('/api/credentials', {{
    method: 'POST', headers: {{'Content-Type': 'application/json'}},
    body: JSON.stringify({{action: 'rotate'}})}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
</script>"""
        return self._layout("Emuplane federation", body)

    def _resources_page(self) -> str:
        params = parse_qs(urlsplit(self.path).query)
        info = session_info(self._session_token()) or {}
        account = (params.get("account") or [info.get("account") or ""])[0]
        if not account and ACCOUNTS.accounts:
            # Bearer-token sessions carry no account: fall back to the operator's.
            preferred = ACCOUNTS.by_ref(info.get("account", "")) if info else None
            if preferred is None:
                preferred = next(
                    (a for a in ACCOUNTS.accounts.values() if a.get("global_admin")),
                    None,
                )
            if preferred is None:
                preferred = sorted(
                    ACCOUNTS.accounts.values(), key=lambda entry: entry["alias"]
                )[0]
            account = preferred["account_id"]
        region = (params.get("region") or [DEFAULT_REGION])[0]
        service = (params.get("service") or ["iam"])[0]
        if service not in BROWSE_SERVICES:
            service = "iam"
        accounts = "".join(
            f'<option value="{html.escape(account_id)}"'
            f'{" selected" if account_id == account else ""}>'
            f'{html.escape(entry["alias"])} · {html.escape(account_id)}</option>'
            for account_id, entry in sorted(
                ACCOUNTS.accounts.items(), key=lambda item: item[1]["alias"]
            )
        ) or '<option value="">no accounts yet</option>'
        regions = "".join(
            f'<option value="{html.escape(choice)}"'
            f'{" selected" if choice == region else ""}>'
            f"{html.escape(choice)}</option>"
            for choice in sorted(set(REGION_CHOICES) | SEEN_REGIONS)
        )
        services = "".join(
            f'<option value="{html.escape(name)}"'
            f'{" selected" if name == service else ""}>'
            f"{html.escape(name)}</option>"
            for name in BROWSE_SERVICES
        )
        who = identity(account, region) if account else {"error": "no account selected"}
        rows = browse(service, account, region) if account else []
        if "error" in who:
            who_html = f'<p class="error">{html.escape(who["error"])}</p>'
        else:
            who_html = (
                f'<p class="muted">Signed as <code>{html.escape(who.get("arn", ""))}</code>'
                f' · account <code>{html.escape(who.get("account", ""))}</code>'
                f' · region <code>{html.escape(region)}</code></p>'
            )
        table = "".join(
            f'<tr><td class="muted">{html.escape(row["kind"])}</td>'
            f'<td><code>{html.escape(row["name"])}</code></td>'
            f'<td class="muted">{html.escape(", ".join(f"{k}={v}" for k, v in row["detail"].items() if v))}</td></tr>'
            for row in rows
        ) or (
            f'<tr><td colspan="3" class="muted">no {html.escape(service)} '
            "resources in this account and region</td></tr>"
        )
        body = f"""
<style>body {{ max-width: none; }}</style>
<h1>Resources</h1>
<p class="muted">Read straight from the emulator, one account at a time. The
account is chosen by the access key, so this reads every account without
holding any secret.</p>
<form method="get" action="{console_path('/resources')}">
  <select name="account">{accounts}</select>
  <select name="region">{regions}</select>
  <select name="service">{services}</select>
  <button>Browse</button>
</form>
{who_html}
<table><thead><tr><th>Kind</th><th>Name</th><th>Detail</th></tr></thead>
<tbody>{table}</tbody></table>
<p class="muted">{len(rows)} resource(s) in <code>{html.escape(service)}</code>.
<a href="{console_path("/s3")}">Bucket registry</a> · <a href="{console_path("/users")}">Accounts</a></p>
"""
        return self._layout("Resources", body)

    def _services_page(self) -> str:
        health = health_snapshot()
        nodes = health.get("nodes", {})
        node_health = nodes.get(NODE_NAME, {})
        version = html.escape(str(node_health.get("version", "-")))
        services = health.get("services", {})
        sections = []
        for label, names in grouped_services(services):
            rows = "".join(
                f'<tr id="{html.escape(name)}"><td><code>{html.escape(name)}</code></td>'
                f"<td>{state_badge((services.get(name) or {}).get(NODE_NAME))}</td>"
                f'<td class="muted">{version}</td></tr>'
                for name in names
            )
            anchor = html.escape(label.lower().replace(" ", "-"))
            sections.append(
                f'<h2 id="{anchor}">{html.escape(label)} '
                f'<span class="muted">({len(names)})</span></h2>'
                "<table><thead><tr><th>Service</th><th>State</th>"
                f"<th>Emulator</th></tr></thead><tbody>{rows}</tbody></table>"
            )
        body = f"""
<h1>Services</h1>
<p class="muted">{len(services)} services reported by <code>{html.escape(NODE_NAME)}</code>,
grouped like the upstream catalogue; checked {html.escape(health.get('checked_at', '-'))}.</p>
{''.join(sections)}
"""
        return self._layout("Services", body)

    def _users_page(self) -> str:
        rows = []
        for account in sorted(ACCOUNTS.accounts.values(), key=lambda a: a["alias"]):
            for name, user in sorted(account["users"].items()):
                rows.append(
                    "<tr>"
                    f"<td><code>{html.escape(account['account_id'])}</code></td>"
                    f"<td>{html.escape(account['alias'])}</td>"
                    f"<td>{html.escape(name)}</td>"
                    f"<td>{html.escape(str(user.get('role', '-')))}</td>"
                    f"<td><code>{html.escape(user.get('access_key_id') or '—')}</code></td>"
                    f"<td>{html.escape(str(user.get('credentials_issued') or '—'))}</td>"
                    "</tr>"
                )
        body = f"""
<h1>Users</h1>
<p class="muted">An account is the tenancy boundary; a principal is an identity
inside one. The account ID lives here as data — it is never configuration.</p>
<table><thead><tr><th>Account ID</th><th>Alias</th><th>Principal</th><th>Role</th>
<th>Access key</th><th>Issued</th></tr></thead>
<tbody>{''.join(rows) or '<tr><td colspan="6" class="muted">no accounts yet</td></tr>'}</tbody></table>
<p class="muted">Secrets are not shown here; the signed-in principal sees its own
on the <a href="{console_path("/")}">overview</a>.</p>
"""
        return self._layout("Users", body)

    def _s3_page(self) -> str:
        registry = current_buckets()
        health = health_snapshot()
        rows = "".join(
            "<tr>"
            f"<td>{html.escape(name)}</td>"
            f"<td>{html.escape(entry['region'])}</td>"
            f"<td>{html.escape(entry['node'])}</td>"
            f"<td>{html.escape(entry.get('account_id', ''))}</td>"
            f"<td>{html.escape(entry.get('last_seen', '-'))}</td>"
            f"<td>{'<span class=down>stale</span>' if entry.get('stale') else '<span class=up>live</span>'}</td>"
            "</tr>"
            for name, entry in sorted(registry.items())
        ) or '<tr><td colspan="6" class="muted">no buckets registered</td></tr>'
        node_cache = REGISTRY.node_snapshot()
        inventory = "".join(
            "<tr>"
            f"<td>{html.escape(node['name'])}</td>"
            f"<td>{'<span class=up>UP</span>' if health.get('nodes', {}).get(node['name'], {}).get('reachable') else '<span class=down>DOWN</span>'}</td>"
            f"<td>{html.escape(str(node_cache.get(node['name'], {}).get('last_seen', '-')))}</td>"
            f"<td>{len(node_cache.get(node['name'], {}).get('buckets', []))}</td>"
            f"<td>{html.escape(', '.join(node_cache.get(node['name'], {}).get('buckets', [])) or '-')}</td>"
            "</tr>"
            for node in NODES
        )
        inventory_title = "Cached inventory"
        inventory_header = (
            "<th>Node</th><th>Health</th><th>Inventory from</th>"
            "<th>Buckets</th><th>Names</th>"
        )
        inventory_note = (
            "An unreachable emulator keeps its last successful inventory; "
            "those rows are marked stale instead of disappearing."
        )
        body = f"""
<h1>S3</h1>
<p class="muted">Bucket names are reserved globally: one registry, one
emulator. The home region is where the bucket was created.</p>
<h2>Registered buckets</h2>
<table><thead><tr><th>Bucket</th><th>Home region</th><th>Node</th>
<th>Account</th><th>Last seen</th><th>State</th></tr></thead>
<tbody>{rows}</tbody></table>
<h2>{html.escape(inventory_title)}</h2>
<table><thead><tr>{inventory_header}</tr></thead><tbody>{inventory}</tbody></table>
<p class="muted">{html.escape(inventory_note)}</p>
<form id="refresh"><button>Refresh</button></form>
<script>
document.getElementById('refresh').onsubmit = async (event) => {{
  event.preventDefault();
  const response = await fetch('/api/refresh', {{method: 'POST'}});
  alert(response.status + ' ' + await response.text());
  location.reload();
}};
</script>"""
        return self._layout("S3", body)
