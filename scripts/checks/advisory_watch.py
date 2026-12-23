#!/usr/bin/env python3
"""Weekly check for upstream fixes to the accepted-risk advisories in site/osv-scanner.toml.

Reads each ignored OSV id, compares the advisory's fixed versions with the versions the
docs lockfile resolves and with the newest releases of its dependents, and alerts by
Slack and email only when a fix is reachable or an ignore is about to expire.
"""

from __future__ import annotations

import argparse
import http.client
import json
import os
import re
import smtplib
import ssl
import sys
import tomllib
import urllib.parse
from datetime import date
from email.message import EmailMessage
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
IGNORES = ROOT / "site" / "osv-scanner.toml"
LOCKFILE = ROOT / "site" / "package-lock.json"
OSV_HOST = "api.osv.dev"
NPM_HOST = "registry.npmjs.org"
TLS = ssl.create_default_context()
EXPIRY_ALERT_DAYS = 30
NPM_ACCEPT = "application/vnd.npm.install-v1+json"
COMPARATOR = re.compile(r"^(>=|<=|>|<|=|\^|~)?\s*(.+)$")


def _get_json(host: str, path: str, headers: dict[str, str] | None = None):
    connection = http.client.HTTPSConnection(host, timeout=30, context=TLS)
    try:
        merged = {"User-Agent": "emuplane-advisory-watch"}
        merged.update(headers or {})
        connection.request("GET", path, headers=merged)
        response = connection.getresponse()
        status = response.status
        body = response.read()
    finally:
        connection.close()
    if status == 404:
        return None
    if status != 200:
        raise RuntimeError(f"{host}{path} answered {status}")
    return json.loads(body.decode("utf-8"))


def fetch_osv(vuln_id: str) -> dict | None:
    """One OSV advisory, or None when OSV has withdrawn or never had it."""
    return _get_json(OSV_HOST, f"/v1/vulns/{urllib.parse.quote(vuln_id)}")


def fetch_npm(name: str) -> dict | None:
    """The abbreviated npm registry document for one package."""
    return _get_json(NPM_HOST, "/" + urllib.parse.quote(name, safe="@"), {"Accept": NPM_ACCEPT})


def parse_version(text: str) -> tuple[int, int, int]:
    core = str(text).strip().split("+", 1)[0].split("-", 1)[0]
    parts = [int(piece) for piece in core.split(".")[:3] if piece.isdigit()]
    while len(parts) < 3:
        parts.append(0)
    return (parts[0], parts[1], parts[2])


def _spec_count(spec: str) -> int:
    counts = 0
    for piece in spec.split("."):
        if piece.lower() in ("x", "*") or not piece.isdigit():
            break
        counts += 1
    return counts


def _wildcard_allows(spec: str, target: tuple[int, int, int]) -> bool:
    prefix = [piece for piece in spec.split(".") if piece.lower() not in ("x", "*")]
    if not prefix:
        return True
    if not all(piece.isdigit() for piece in prefix):
        return False
    numbers = [int(piece) for piece in prefix]
    return list(target[: len(numbers)]) == numbers


def _comparator_allows(token: str, target: tuple[int, int, int]) -> bool:
    if token in ("", "*", "x", "X"):
        return True
    match = COMPARATOR.match(token)
    if not match:
        return False
    operator, spec = match.groups()
    operator = operator or ""
    spec = spec.strip()
    if operator in ("", "="):
        return _wildcard_allows(spec, target) if any(c in spec.lower() for c in "x*") else parse_version(spec) == target
    if operator == "^":
        if any(c in spec.lower() for c in "x*"):
            return _wildcard_allows(spec, target)
        lower = parse_version(spec)
        if lower[0] > 0:
            upper = (lower[0] + 1, 0, 0)
        elif lower[1] > 0:
            upper = (0, lower[1] + 1, 0)
        else:
            upper = (0, 0, lower[2] + 1)
        return lower <= target < upper
    if operator == "~":
        if any(c in spec.lower() for c in "x*"):
            return _wildcard_allows(spec, target)
        lower = parse_version(spec)
        specified = _spec_count(spec)
        upper = (lower[0] + 1, 0, 0) if specified <= 1 else (lower[0], lower[1] + 1, 0)
        return lower <= target < upper
    if operator == ">=":
        return target >= parse_version(spec)
    if operator == ">":
        return target > parse_version(spec)
    if operator == "<=":
        return target <= parse_version(spec)
    if operator == "<":
        return target < parse_version(spec)
    return False


def _alternative_allows(alternative: str, target: tuple[int, int, int]) -> bool:
    hyphen = re.match(r"^(\S+)\s+-\s+(\S+)$", alternative.strip())
    if hyphen:
        return parse_version(hyphen.group(1)) <= target <= parse_version(hyphen.group(2))
    tokens: list[str] = []
    pending: list[str] = []
    for raw in alternative.split():
        if raw in (">=", "<=", ">", "<", "=", "^", "~"):
            pending.append(raw)
            continue
        tokens.append("".join(pending) + raw)
        pending = []
    tokens.extend(pending)
    return all(_comparator_allows(token, target) for token in tokens)


def range_allows(range_text: str, version: str) -> bool:
    """Whether a semver range string admits a version, for the range shapes npm packages use."""
    target = parse_version(version)
    alternatives = [part.strip() for part in (range_text or "").split("||")]
    return any(_alternative_allows(alt, target) for alt in alternatives if alt)


def load_ignores(path: Path = IGNORES) -> list[dict]:
    document = tomllib.loads(path.read_text(encoding="utf-8"))
    return list(document.get("IgnoredVulns") or [])


def load_lock(path: Path = LOCKFILE) -> dict:
    """Versions per package name, and the package names that depend on each dependency."""
    packages = json.loads(path.read_text(encoding="utf-8")).get("packages") or {}
    versions: dict[str, set[str]] = {}
    dependents: dict[str, set[str]] = {}
    for key, meta in packages.items():
        if not key.startswith("node_modules/"):
            continue
        name = key.rsplit("node_modules/", 1)[1]
        if meta.get("version"):
            versions.setdefault(name, set()).add(meta["version"])
        for dependency in (meta.get("dependencies") or {}):
            dependents.setdefault(dependency, set()).add(name)
    return {
        "versions": {name: sorted(found) for name, found in versions.items()},
        "dependents": {name: sorted(found) for name, found in dependents.items()},
    }


def _expiry_date(value) -> date | None:
    if isinstance(value, date):
        return value
    if isinstance(value, str) and value.strip():
        try:
            return date.fromisoformat(value.strip())
        except ValueError:
            return None
    return None


def _npm_dependency_range(packument: dict | None, package: str) -> tuple[str, str]:
    """The newest release's declared range on `package`, or ("", "unavailable")."""
    if not packument:
        return "", "unavailable"
    latest = (packument.get("dist-tags") or {}).get("latest")
    if not latest:
        return "", "unavailable"
    meta = (packument.get("versions") or {}).get(latest) or {}
    dependencies = meta.get("dependencies") or {}
    if package not in dependencies:
        return "", f"{latest} no longer depends on it"
    return str(dependencies[package]), latest


def _advisory_package(advisory: dict) -> tuple[str, list[str]]:
    for affected in advisory.get("affected") or []:
        package = (affected.get("package") or {})
        if package.get("ecosystem") != "npm":
            continue
        fixed = []
        for rule in affected.get("ranges") or []:
            for event in rule.get("events") or []:
                version = event.get("fixed")
                if version:
                    fixed.append(version)
        if fixed:
            return str(package.get("name") or ""), sorted(set(fixed), key=parse_version)
    return "", []


def evaluate(ignores: list[dict], lock: dict, osv, npm, today: date | None = None) -> tuple[list[str], list[str]]:
    """The alerts a weekly run should send, and the notes explaining the current state."""
    today = today or date.today()
    alerts: list[str] = []
    notes: list[str] = []
    for ignore in ignores:
        vuln_id = str(ignore.get("id") or "")
        if not vuln_id:
            continue
        expiry = _expiry_date(ignore.get("effectiveUntil"))
        if expiry and (expiry - today).days <= EXPIRY_ALERT_DAYS:
            alerts.append(
                f"{vuln_id}: the accepted-risk ignore expires {expiry.isoformat()}; "
                "update the dependency and drop the ignore before it bites"
            )
        advisory = osv(vuln_id)
        if not advisory or advisory.get("withdrawn"):
            alerts.append(
                f"{vuln_id}: the advisory is withdrawn or gone; drop the ignore from site/osv-scanner.toml"
            )
            continue
        package, fixed = _advisory_package(advisory)
        if not package or not fixed:
            notes.append(f"{vuln_id}: no fixed version is listed yet")
            continue
        resolved = lock["versions"].get(package, [])
        resolved_majors = {parse_version(version)[0] for version in resolved}
        same_major = [version for version in fixed if parse_version(version)[0] in resolved_majors]
        if same_major:
            alerts.append(
                f"{vuln_id}: {package} {same_major[-1]} fixes the {sorted(resolved_majors)}.x line "
                f"we resolve ({', '.join(resolved)}); bump it and drop the ignore"
            )
            continue
        target = fixed[0]
        blockers = []
        ready = []
        for dependent in lock["dependents"].get(package, []):
            declared, detail = _npm_dependency_range(npm(dependent), package)
            if declared and not range_allows(declared, target):
                blockers.append(f"{dependent} ({detail}, needs {declared})")
            else:
                ready.append(f"{dependent} ({detail})")
        if not blockers and ready:
            alerts.append(
                f"{vuln_id}: every dependent can move to {package} {target} — "
                + ", ".join(ready)
                + "; update site/package-lock.json and drop the ignore"
            )
        elif blockers:
            notes.append(f"{vuln_id}: still blocked by " + ", ".join(blockers))
        else:
            notes.append(f"{vuln_id}: no dependents of {package} are listed in the lockfile")
    return alerts, notes


def format_alerts(alerts: list[str]) -> str:
    lines = [
        "emuplane advisory watch: an accepted-risk dependency has a fix or its ignore is expiring.",
        "",
    ]
    lines.extend(f"- {alert}" for alert in alerts)
    lines.extend(
        [
            "",
            "Update site/package.json overrides and site/package-lock.json, remove the matching",
            "[[IgnoredVulns]] entries from site/osv-scanner.toml, then run:",
            "python3 scripts/checks/ci_local.py osv",
        ]
    )
    return "\n".join(lines)


def send_slack(text: str, webhook: str) -> None:
    split = urllib.parse.urlsplit(webhook)
    if split.scheme != "https" or not split.hostname:
        raise RuntimeError("SLACK_WEBHOOK_URL must be an https URL")
    path = split.path + (f"?{split.query}" if split.query else "")
    connection = http.client.HTTPSConnection(split.hostname, timeout=20, context=TLS)
    try:
        connection.request(
            "POST",
            path,
            json.dumps({"text": text}).encode("utf-8"),
            {"Content-Type": "application/json"},
        )
        response = connection.getresponse()
        response.read()
        status = response.status
    finally:
        connection.close()
    if not 200 <= status < 300:
        raise RuntimeError(f"Slack answered {status}")


def send_email(text: str, config=os.environ) -> None:
    host = (config.get("SMTP_HOST") or "").strip()
    recipient = (config.get("ALERT_EMAIL_TO") or "").strip()
    sender = (config.get("ALERT_EMAIL_FROM") or "").strip() or (config.get("SMTP_USER") or "").strip()
    if not host or not recipient or not sender:
        raise RuntimeError("SMTP_HOST, ALERT_EMAIL_FROM (or SMTP_USER) and ALERT_EMAIL_TO are required")
    port = int((config.get("SMTP_PORT") or "587").strip() or "587")
    security = (config.get("SMTP_SECURITY") or "starttls").strip().lower()
    message = EmailMessage()
    message["Subject"] = "emuplane: an accepted-risk advisory has a fix"
    message["From"] = sender
    message["To"] = recipient
    message.set_content(text)
    if security == "ssl":
        client = smtplib.SMTP_SSL(host, port, context=TLS, timeout=20)
    else:
        client = smtplib.SMTP(host, port, timeout=20)
        if security == "starttls":
            client.starttls(context=TLS)
    try:
        user = (config.get("SMTP_USER") or "").strip()
        if user:
            client.login(user, config.get("SMTP_PASSWORD") or "")
        client.send_message(message)
    finally:
        client.quit()


def deliver(text: str, config, slack, mail) -> list[str]:
    failures: list[str] = []
    webhook = (config.get("SLACK_WEBHOOK_URL") or "").strip()
    if not webhook:
        failures.append("SLACK_WEBHOOK_URL is not set")
    else:
        try:
            slack(text, webhook)
        except Exception as exc:
            failures.append(f"slack: {exc}")
    try:
        mail(text, config)
    except Exception as exc:
        failures.append(f"email: {exc}")
    return failures


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dry-run", action="store_true", help="print the alert without sending it")
    args = parser.parse_args(argv)
    ignores = load_ignores()
    lock = load_lock()
    alerts, notes = evaluate(ignores, lock, fetch_osv, fetch_npm)
    for note in notes:
        print(note)
    if not alerts:
        print("advisory watch: no upstream fix yet; no alert sent")
        return 0
    text = format_alerts(alerts)
    print(text)
    if args.dry_run:
        return 0
    failures = deliver(text, os.environ, send_slack, send_email)
    if failures:
        print("advisory watch: alert delivery failed: " + "; ".join(failures), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
