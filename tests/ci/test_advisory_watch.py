"""The weekly advisory watch reads the accepted-risk ignores and alerts only on a fix."""

from __future__ import annotations

import json
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "scripts" / "checks"))

import advisory_watch  # noqa: E402

WORKFLOW = ROOT / ".github" / "workflows" / "advisory-watch.yml"

VULN = "GHSA-42h4-gpjh-8xhf"
IGNORES = [
    {"id": VULN, "reason": "no fixed release", "effectiveUntil": date(2027, 6, 30)},
]
LOCK = {
    "versions": {"domutils": ["2.8.0", "3.2.2"]},
    "dependents": {"domutils": ["cheerio", "cheerio-select", "css-select", "htmlparser2"]},
}


def advisory(*fixed: str, **extra) -> dict:
    document = {
        "id": VULN,
        "affected": [
            {
                "package": {"ecosystem": "npm", "name": "domutils"},
                "ranges": [
                    {"type": "SEMVER", "events": [{"introduced": "1.3.0"}] + [{"fixed": v} for v in fixed]}
                ],
            }
        ],
    }
    document.update(extra)
    return document


def packument(version: str, dependencies: dict) -> dict:
    return {"dist-tags": {"latest": version}, "versions": {version: {"dependencies": dependencies}}}


def registry(cheerio_range: str, cheerio_select_range: str = "^3.0.1") -> dict:
    return {
        "cheerio": packument("1.2.0", {"domutils": cheerio_range}),
        "cheerio-select": packument("2.1.0", {"domutils": cheerio_select_range}),
        "css-select": packument("7.0.0", {"domutils": "^4.0.2"}),
        "htmlparser2": packument("12.0.0", {"domutils": "^4.0.2"}),
    }


def evaluate(fixed=("4.1.0",), registry_map=None, ignores=None, osv=None, today=date(2026, 12, 23)):
    packages = registry_map or registry("^3.2.2")
    return advisory_watch.evaluate(
        list(ignores if ignores is not None else IGNORES),
        LOCK,
        osv or (lambda _id: advisory(*fixed)),
        packages.get,
        today=today,
    )


def test_range_allows_handles_the_npm_range_shapes():
    assert advisory_watch.range_allows("^3.0.1", "3.2.2") is True
    assert advisory_watch.range_allows("^3.0.1", "4.1.0") is False
    assert advisory_watch.range_allows("^4.0.2", "4.1.0") is True
    assert advisory_watch.range_allows("~3.2.0", "3.2.2") is True
    assert advisory_watch.range_allows("~3.2.0", "3.3.0") is False
    assert advisory_watch.range_allows(">=4.0.0 <5.0.0", "4.1.0") is True
    assert advisory_watch.range_allows("<4.0.0", "4.1.0") is False
    assert advisory_watch.range_allows("^2.8.0 || ^3.0.1", "4.1.0") is False
    assert advisory_watch.range_allows("^2.8.0 || ^4.0.0", "4.1.0") is True
    assert advisory_watch.range_allows("3.x", "3.9.0") is True
    assert advisory_watch.range_allows("3.x", "4.1.0") is False
    assert advisory_watch.range_allows("4.0.0 - 4.2.0", "4.1.0") is True


def test_no_alert_while_a_dependent_still_needs_the_vulnerable_major():
    alerts, notes = evaluate()
    assert alerts == []
    assert any("blocked by cheerio" in note for note in notes)


def test_a_same_major_fix_is_reported():
    alerts, _ = evaluate(fixed=("3.2.3",))
    assert len(alerts) == 1
    assert "domutils 3.2.3" in alerts[0]
    assert "bump it" in alerts[0]


def test_a_ready_dependent_chain_is_reported():
    alerts, _ = evaluate(registry_map=registry("^4.1.0", "^4.0.0"))
    assert len(alerts) == 1
    assert "every dependent can move to domutils 4.1.0" in alerts[0]


def test_a_withdrawn_or_missing_advisory_is_reported():
    alerts, _ = evaluate(osv=lambda _id: {"id": VULN, "withdrawn": "2026-12-24T00:00:00Z"})
    assert len(alerts) == 1 and "withdrawn" in alerts[0]
    alerts, _ = evaluate(osv=lambda _id: None)
    assert len(alerts) == 1 and "withdrawn or gone" in alerts[0]


def test_an_expiring_ignore_is_reported():
    expiring = [{"id": VULN, "reason": "x", "effectiveUntil": date(2027, 1, 5)}]
    alerts, _ = evaluate(ignores=expiring, today=date(2026, 12, 23))
    assert any("expires 2027-01-05" in alert for alert in alerts)


def test_load_ignores_and_lock_read_the_toml_and_lockfile(tmp_path):
    toml_path = tmp_path / "osv-scanner.toml"
    toml_path.write_text(
        '[[IgnoredVulns]]\nid = "GHSA-1"\nreason = "x"\neffectiveUntil = 2027-06-30\n',
        encoding="utf-8",
    )
    ignores = advisory_watch.load_ignores(toml_path)
    assert ignores == [{"id": "GHSA-1", "reason": "x", "effectiveUntil": date(2027, 6, 30)}]
    lock_path = tmp_path / "package-lock.json"
    lock_path.write_text(
        json.dumps(
            {
                "packages": {
                    "node_modules/cheerio": {"version": "1.2.0", "dependencies": {"domutils": "^3.0.1"}},
                    "node_modules/domutils": {"version": "3.2.2"},
                    "node_modules/renderkid/node_modules/domutils": {"version": "2.8.0"},
                }
            }
        ),
        encoding="utf-8",
    )
    lock = advisory_watch.load_lock(lock_path)
    assert lock["versions"]["domutils"] == ["2.8.0", "3.2.2"]
    assert lock["dependents"]["domutils"] == ["cheerio"]


def test_the_alert_text_names_the_fix_and_the_scan():
    text = advisory_watch.format_alerts(["domutils 3.2.3 fixes the 3.x line"])
    assert "domutils 3.2.3 fixes the 3.x line" in text
    assert "python3 scripts/checks/ci_local.py osv" in text


def test_deliver_reports_unconfigured_and_failed_channels():
    text = "alert"
    sent = []
    assert advisory_watch.deliver(text, {}, lambda *_: None, lambda *_: None) == [
        "SLACK_WEBHOOK_URL is not set"
    ]
    failures = advisory_watch.deliver(
        text,
        {"SLACK_WEBHOOK_URL": "https://hooks.slack.test/x"},
        lambda body, url: sent.append((body, url)),
        lambda *_: None,
    )
    assert failures == []
    assert sent == [(text, "https://hooks.slack.test/x")]
    failures = advisory_watch.deliver(
        text,
        {"SLACK_WEBHOOK_URL": "https://hooks.slack.test/x"},
        lambda *_: (_ for _ in ()).throw(RuntimeError("slack answered 500")),
        lambda *_: (_ for _ in ()).throw(RuntimeError("no smtp host")),
    )
    assert failures == ["slack: slack answered 500", "email: no smtp host"]


def test_send_email_requires_the_recipient_configuration():
    try:
        advisory_watch.send_email("alert", {})
    except RuntimeError as exc:
        assert "ALERT_EMAIL_TO" in str(exc)
    else:
        raise AssertionError("send_email accepted an unconfigured mail channel")


def test_the_weekly_workflow_watches_the_script():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert 'name: "OPS: Advisory watch"' in text
    assert "cron: \"23 5 * * 1\"" in text
    assert "scripts/checks/advisory_watch.py" in text
    assert "permissions:\n  contents: read" in text
    assert "persist-credentials: false" in text
