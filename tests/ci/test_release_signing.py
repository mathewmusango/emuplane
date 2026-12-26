"""Release files are signed keyless, and their bundles are attached to the release."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
RELEASE = ROOT / ".github" / "workflows" / "release.yml"


def test_every_release_file_is_signed():
    text = RELEASE.read_text(encoding="utf-8")
    assert "cosign sign-blob" in text
    assert '--bundle "${file}.sigstore.json"' in text
    assert 'emuplane-"${version}"-*.spdx.json' in text
    assert '"emuplane-${version}-compose.tar.gz" SHA256SUMS IMAGE-DIGEST' in text


def test_the_bundles_are_attached_to_the_release():
    text = RELEASE.read_text(encoding="utf-8")
    artifacts = text[text.index("\n  artifacts:"):]
    upload = artifacts[artifacts.index("gh release upload"):]
    assert "*.sigstore.json" in upload


def test_the_artifacts_job_can_sign_keyless():
    text = RELEASE.read_text(encoding="utf-8")
    artifacts = text[text.index("  artifacts:"):]
    assert "id-token: write" in artifacts


def test_the_release_claims_no_provenance_it_does_not_produce():
    """The SLSA generic generator never emitted a subject here; native attestations are the follow-up."""
    text = RELEASE.read_text(encoding="utf-8")
    assert "slsa-github-generator" not in text
    assert "provenance:" not in text
