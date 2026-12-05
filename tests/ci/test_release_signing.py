"""Release files are signed keyless, and their bundles are attached to the release."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
RELEASE = ROOT / ".github" / "workflows" / "release.yml"


def test_every_release_file_is_signed():
    text = RELEASE.read_text(encoding="utf-8")
    assert "cosign sign-blob" in text
    assert '--bundle "${file}.sigstore.json"' in text
    assert 'emuplane-"${version}"*.spdx.json' in text
    assert '"emuplane-${version}-compose.tar.gz" SHA256SUMS IMAGE-DIGEST' in text


def test_the_bundles_are_attached_to_the_release():
    text = RELEASE.read_text(encoding="utf-8")
    assert "gh release upload" in text
    upload = text[text.index("gh release upload"):]
    assert "*.sigstore.json" in upload


def test_the_artifacts_job_can_sign_keyless():
    text = RELEASE.read_text(encoding="utf-8")
    artifacts = text[text.index("  artifacts:"):]
    assert "id-token: write" in artifacts


def test_provenance_attests_the_same_files():
    text = RELEASE.read_text(encoding="utf-8")
    assert (
        "generator_generic_slsa3.yml@f7dd8c54c2067bafc12ca7a55595d5ee9b75204a"
        in text
    )
    assert "base64-subjects" in text
    assert "upload-assets: true" in text
    assert "subjects: ${{ steps.subjects.outputs.subjects }}" in text
