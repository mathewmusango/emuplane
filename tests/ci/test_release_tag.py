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
    assert r'[[ $tag =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]' in text
    assert "must look like vX.Y.Z" in text


def test_a_failed_release_can_be_published_again():
    """The tag is immutable and its own workflow file runs, so recovery must be a dispatch."""
    text = RELEASE.read_text(encoding="utf-8")
    assert "workflow_dispatch:" in text
    assert "description: The vX.Y.Z tag to publish" in text
    # A dispatch runs on `main`, where the ref is not the tag: the tag has to travel as a value.
    assert 'echo "tag=$tag"' in text
    assert 'echo "version=${tag#v}"' in text
    assert "TAG: ${{ needs.guard.outputs.tag }}" in text
    assert "ref: ${{ needs.guard.outputs.tag }}" in text
    assert "version: ${{ needs.guard.outputs.version }}" in text


def test_the_release_commit_must_be_on_main():
    """A push must be the tip of main; a dispatch may republish the newest tag."""
    text = RELEASE.read_text(encoding="utf-8")
    assert "git merge-base --is-ancestor HEAD origin/main" in text
    assert '!= "$(git rev-parse origin/main)"' in text
    assert "the newest tag is $newest" in text


def test_the_docs_and_release_workflows_are_dispatched_at_the_tag():
    """A `GITHUB_TOKEN` tag push starts no workflow, so both are dispatched by hand."""
    text = WORKFLOW.read_text(encoding="utf-8")
    assert 'gh workflow run docs.yml --ref "$tag"' in text
    assert 'gh workflow run release.yml --ref "$tag"' in text


def test_the_release_body_is_the_changelog_section():
    """A job output carrying the notes is dropped as a possible secret, so slice it here."""
    text = RELEASE.read_text(encoding="utf-8")
    assert "gh release create \"$TAG\" --title \"$TAG\" --notes-file notes.md" in text
    assert "gh release edit \"$TAG\" --notes-file notes.md" in text
    assert "steps.section.outputs.notes" not in text
    assert "generate_release_notes" not in text


def test_the_provenance_upload_names_the_tag():
    """A dispatch runs at `main`, so the SLSA upload job needs the tag named."""
    text = RELEASE.read_text(encoding="utf-8")
    assert "upload-tag-name: ${{ needs.guard.outputs.tag }}" in text
