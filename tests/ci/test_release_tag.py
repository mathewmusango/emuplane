"""The release tag is v-prefixed, and its docs deploy is dispatched explicitly."""

from __future__ import annotations

from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
WORKFLOW = ROOT / ".github" / "workflows" / "release-tag.yml"
RELEASE = ROOT / ".github" / "workflows" / "release.yml"


def test_the_tag_must_be_v_prefixed():
    text = WORKFLOW.read_text(encoding="utf-8")
    assert "startsWith(github.event.pull_request.head.ref, 'release/v')" in text
    assert r"[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]" in text
    assert "must look like vX.Y.Z" in text
    # `persist-credentials: false` keeps the credential off the disk, so the push carries it.
    assert "x-access-token:${GH_TOKEN}" in text


def test_the_manual_path_checks_the_tag_shape():
    """`v*` also matches a malformed tag, so the release guard repeats the check."""
    text = RELEASE.read_text(encoding="utf-8")
    assert 'tags: ["v*"]' in text
    assert r"[[ $GITHUB_REF_NAME =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]" in text
    assert "must look like vX.Y.Z" in text


def test_the_docs_and_release_workflows_are_dispatched_at_the_tag():
    """A `GITHUB_TOKEN` tag push starts no workflow, so both are dispatched by hand."""
    text = WORKFLOW.read_text(encoding="utf-8")
    assert 'gh workflow run docs.yml --ref "$tag"' in text
    assert 'gh workflow run release.yml --ref "$tag"' in text
