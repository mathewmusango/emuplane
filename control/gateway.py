"""The gateway on :4571: the emulator's front door (authentication, region rules, forwarding)."""

from __future__ import annotations

from core.state import *  # noqa: F401,F403

class GatewayHandler(SafeHeaders, BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt: str, *args) -> None:
        print(f"gateway: {fmt % args}", flush=True)

    def do_GET(self):
        self._handle()

    do_HEAD = do_GET
    do_PUT = do_GET
    do_POST = do_GET
    do_DELETE = do_GET
    do_PATCH = do_GET
    do_OPTIONS = do_GET

    def _read_body(self) -> bytes:
        if self.headers.get("Expect", "").lower() == "100-continue":
            self.send_response_only(100)
            self.end_headers()
        if "chunked" in self.headers.get("Transfer-Encoding", "").lower():
            chunks = []
            while True:
                line = self.rfile.readline().strip()
                size = int(line.split(b";")[0] or b"0", 16)
                if size == 0:
                    self.rfile.readline()
                    break
                chunks.append(self.rfile.read(size))
                self.rfile.read(2)
            return b"".join(chunks)
        length = int(self.headers.get("Content-Length") or 0)
        return self.rfile.read(length) if length else b""

    def _send(self, status: int, headers: list, body: bytes) -> None:
        self._response_status = status
        self._response_bytes = len(body)
        self.send_response(status)
        for key, value in headers:
            if key.lower() == "x-amz-request-id":
                self._request_id = value
            if key.lower() in HOP_BY_HOP or key.lower() == "content-length":
                continue
            self.send_header(key, value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD" and body:
            self.wfile.write(body)

    def _error(self, status: int, code: str, message: str) -> None:
        body = (
            '<?xml version="1.0" encoding="UTF-8"?>'
            f"<Error><Code>{code}</Code><Message>{html.escape(message)}</Message></Error>"
        ).encode()
        self._send(status, [("Content-Type", "application/xml")], body)

    def _forward(self, node: dict, region: str, body: bytes) -> None:
        try:
            status, headers, payload = proxy(
                node, self.command, self.path, self.headers, body
            )
        except OSError as exc:
            self._error(
                503,
                "ServiceUnavailable",
                f"region {region} is served by {node['name']}, which is "
                f"unreachable: {exc}",
            )
            return
        self._send(status, headers, payload)

    def _registry_error(self, status: int, code: str, message: str, challenge: bool = False) -> None:
        """The OCI error shape a Docker client reads, with the challenge that makes it log in."""
        payload = json.dumps({"errors": [{"code": code, "message": message}]}).encode()
        headers = [("Content-Type", "application/json")]
        if challenge:
            headers.append(("WWW-Authenticate", 'Basic realm="ecr"'))
        self._send(status, headers, payload)

    def _registry_ping(self, body: bytes) -> None:
        """`GET /v2/` names no tenant, so it answers the login challenge and nothing else.

        A Docker client pings before it authenticates, so this is where the password is
        judged: every tenant request below is checked against its own account anyway, but
        a login that always said *succeeded* would hide a wrong password until the push.
        """
        self._traffic_service = "ecr"
        given = registry_credential(self.headers)
        if given and any_registry_password(given):
            self._send(
                200,
                [
                    ("Content-Type", "application/json"),
                    ("Docker-Distribution-API-Version", "registry/2.0"),
                ],
                b"{}",
            )
            return
        self._registry_error(
            401,
            "UNAUTHORIZED",
            "log in with `aws ecr get-login-password` as user AWS",
            challenge=True,
        )

    def _dispatch_registry(self, body: bytes) -> None:
        """Docker Registry v2 at the gateway, so a push is a client call like any other.

        The tenant and region are the first two path segments — the gateway's own host
        carries them as a path, `<account>.dkr.ecr.<region>/<repository>`, so one name and
        one certificate serve every account. The Basic credential `aws ecr
        get-login-password` issues is checked here, then the path and the host are put
        back into the shape the emulator reads.
        """
        self._traffic_service = "ecr"
        named = registry_path_target(self.path)
        if named is None:
            if registry_is_ping(self.path):
                self._registry_ping(body)
                return
            self._registry_error(
                400,
                "UNSUPPORTED",
                "the registry path must start /v2/<account>/<region>/<repository>",
            )
            return
        account, region, path = named
        self._traffic_account = account
        self._traffic_region = region
        owner = ACCOUNTS.accounts.get(account)
        if owner is None:
            self._registry_error(
                403, "DENIED", f"account {account} is not registered here"
            )
            return
        if region not in ACCOUNTS.regions_of(owner):
            if region not in REGION_CHOICES:
                self._registry_error(
                    403, "DENIED", f"region {region} is not enabled for this account"
                )
                return
            ACCOUNTS.enable_region(account, region)
        expected = registry_password(account, region)
        if not expected or registry_credential(self.headers) != expected:
            self._registry_error(
                401,
                "UNAUTHORIZED",
                "log in with `aws ecr get-login-password` as user AWS",
                challenge=True,
            )
            return
        node = node_by_region(region) or primary_node()
        if node is None:
            self._registry_error(503, "UNAVAILABLE", "no emulator is configured")
            return
        # The emulator scopes an unsigned registry request by the tenant in its Host, so
        # name the account the client put in the path.
        host = (self.headers.get("Host", "") or "").split(":")[0].strip()
        forwarded = dict(self.headers.items())
        forwarded["Host"] = f"{account}.dkr.ecr.{region}.{host}"
        try:
            status, headers, payload = proxy(node, self.command, path, forwarded, body)
        except OSError as exc:
            self._registry_error(
                503,
                "UNAVAILABLE",
                f"region {region} is served by {node['name']}, which is unreachable: {exc}",
            )
            return
        # A client follows `Location` verbatim — an upload's next PATCH, a chunk, a manifest —
        # so the tenant has to go back into any path the emulator hands out.
        self._send(status, registry_locations(headers, account, region), payload)

    def _handle(self) -> None:
        """Every request goes through here, so the record is written whatever the outcome."""
        started = time.monotonic()
        self._response_status = 0
        self._response_bytes = 0
        self._request_id = ""
        self._request_body = b""
        self._request_bytes = 0
        self._traffic_service = ""
        self._traffic_account = ""
        self._traffic_region = ""
        self._traffic_bucket = ""
        self._traffic_key = ""
        try:
            self._dispatch()
        finally:
            self._record(started)

    def _record(self, started: float) -> None:
        try:
            TRAFFIC.record(
                method=self.command,
                path=self.path,
                headers=self.headers,
                body=self._request_body,
                service=self._traffic_service,
                account=self._traffic_account,
                region=self._traffic_region,
                status=self._response_status,
                duration_ms=(time.monotonic() - started) * 1000,
                request_bytes=self._request_bytes,
                response_bytes=self._response_bytes,
                bucket=self._traffic_bucket,
                key=self._traffic_key,
                request_id=self._request_id,
            )
        except Exception as exc:  # the inspector must never fail a forwarded request
            print(f"gateway: traffic record failed: {exc}", flush=True)

    def _dispatch(self) -> None:
        body = self._read_body()
        self._request_body = body
        self._request_bytes = len(body)
        if is_registry_path(self.path):
            self._dispatch_registry(body)
            return
        region, service = detect_region_service(self.headers, urlsplit(self.path).query)
        account = request_account(self.headers, urlsplit(self.path).query)
        self._traffic_service = service
        self._traffic_account = account
        self._traffic_region = region

        if account and service not in GLOBAL_SERVICES:
            owner = ACCOUNTS.accounts.get(account)
            if owner is not None and region not in ACCOUNTS.regions_of(owner):
                if region not in REGION_CHOICES:
                    self._error(
                        403,
                        "AccessDenied",
                        f"region {region} is not enabled for this account",
                    )
                    return
                # A region in the catalogue is honoured as enabled on first use; one outside stays refused.
                ACCOUNTS.enable_region(account, region)
                print(
                    f"gateway: enabled {region} for {owner.get('alias', account)} on first use",
                    flush=True,
                )

        if service in GLOBAL_SERVICES:
            node = primary_node()
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, node["region"], body)
            return
        if service != "s3":
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, region, body)
            return

        bucket, key, query, _ = s3_target(self.path, self.headers.get("Host", ""))
        self._traffic_bucket = bucket or ""
        self._traffic_key = key
        if not bucket:
            if not account:
                # ListBuckets is account-scoped, so the emulator's bucket-scoped anonymous gate never sees it.
                self._error(403, "AccessDenied", "no access key to list buckets for")
                return
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            self._forward(node, region, body)
            return

        params = parse_qs(query, keep_blank_values=True)
        keys = set(params) - {"x-id"}
        request_id = (params.get("x-id") or [""])[0]

        # S3's MFA delete: a version delete and a versioning change need the header, and a plain delete does not.
        if account and bucket_mfa_delete(bucket) == "Enabled":
            guarded = (self.command == "DELETE" and key and "versionId" in params) or (
                self.command == "PUT" and not key and "versioning" in params
            )
            if guarded and not (self.headers.get("x-amz-mfa") or "").strip():
                self._error(403, "AccessDenied", MFA_REQUIRED)
                return
            # No standard tool can put a code on DeleteBucket, so the bucket waits until the flag is off.
            if self.command == "DELETE" and not key and not keys:
                self._error(403, "AccessDenied", MFA_REQUIRED_BUCKET)
                return
        create = (
            self.command == "PUT"
            and not key
            and not keys
            and request_id in ("", "CreateBucket")
        )
        destroy = (
            self.command == "DELETE"
            and not key
            and not keys
            and request_id in ("", "DeleteBucket")
        )

        if create:
            entry = bucket_owner(bucket)
            reserved = entry is None
            if entry is None:
                ok, message, code = reserve_across(bucket, region, account)
                if not ok:
                    self._error(
                        code,
                        "BucketAlreadyExists" if code == 409 else "ServiceUnavailable",
                        message,
                    )
                    return
            elif entry.get("account_id") != account or entry.get("region") != region:
                # Another account's name, or this account's bucket elsewhere: one answer either way.
                self._error(409, "BucketAlreadyExists", bucket_taken(bucket))
                return
            # The owner re-creating in the bucket's own region is forwarded; the reservation stays.
            node = node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            try:
                status, headers, payload = proxy(
                    node, self.command, self.path, self.headers, body
                )
            except OSError as exc:
                if reserved:
                    release_across(bucket)
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if not 200 <= status < 300 and reserved:
                release_across(bucket)
            self._send(status, headers, payload)
            return

        if destroy:
            entry = bucket_owner(bucket)
            node = node_by_name(entry["node"]) if entry else node_by_region(region)
            if node is None:
                self._error(503, "ServiceUnavailable", "no emulator is configured")
                return
            try:
                status, headers, payload = proxy(
                    node, self.command, self.path, self.headers, body
                )
            except OSError as exc:
                self._error(503, "ServiceUnavailable", f"{node['name']} unreachable: {exc}")
                return
            if 200 <= status < 300:
                release_across(bucket)
            self._send(status, headers, payload)
            return

        entry = bucket_owner(bucket)
        node = node_by_name(entry["node"]) if entry else node_by_region(region)
        if node is None:
            self._error(503, "ServiceUnavailable", "no emulator is configured")
            return
        self._forward(node, region, body)
