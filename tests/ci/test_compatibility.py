"""The compatibility chain: a version's position in the window, and the operations it can run."""

from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "control"))
sys.path.insert(0, str(ROOT / "site" / "scripts"))

from compatibility import Compatibility, load  # noqa: E402

COMPAT = load()


def test_the_window_is_five_sorted_versions_ending_at_the_ceiling():
    assert COMPAT.window == 5
    assert COMPAT.versions == ["1.5.46", "1.5.47", "1.6.0", "1.6.1", "1.6.2"]
    assert COMPAT.floor == "1.5.46"
    assert COMPAT.ceiling == "1.6.2"
    assert COMPAT.supported == COMPAT.versions


def test_a_floor_operation_is_supported_by_every_version():
    for version in COMPAT.versions:
        assert COMPAT.supports("ec2", "DescribeInstances", version)


def test_an_operation_is_enabled_by_the_version_that_added_it():
    # EC2's Transit Gateway arrived in 1.5.44, before the 1.5.46 floor.
    assert COMPAT.supports("ec2", "CreateTransitGateway", "1.5.46")
    assert COMPAT.supports("ec2", "CreateTransitGateway", "1.5.47")
    # The ECR rules and Cognito's client secret arrived before the floor too.
    assert COMPAT.supports("ecr", "CreatePullThroughCacheRule", "1.5.46")
    assert COMPAT.supports("cognito", "AddUserPoolClientSecret", "1.5.46")
    # SQS gained its dead-letter source listing in 1.5.46; Lambda its resource policy in 1.5.47.
    assert COMPAT.supports("sqs", "ListDeadLetterSourceQueues", "1.5.46")
    assert not COMPAT.supports("lambda", "PutResourcePolicy", "1.5.46")
    assert COMPAT.supports("lambda", "PutResourcePolicy", "1.5.47")
    # 1.6.0 adds S3's intelligent-tiering configuration, ECS gateways and three new services.
    assert not COMPAT.supports("s3", "PutBucketIntelligentTieringConfiguration", "1.5.47")
    assert COMPAT.supports("s3", "PutBucketIntelligentTieringConfiguration", "1.6.0")
    assert not COMPAT.supports("ecs", "CreateGateway", "1.5.47")
    assert COMPAT.supports("ecs", "CreateGateway", "1.6.0")
    assert not COMPAT.supports("vpc-lattice", "CreateServiceNetwork", "1.5.47")
    assert COMPAT.supports("vpc-lattice", "CreateServiceNetwork", "1.6.0")
    # 1.6.1 adds CodeDeploy's five reads and Glue's DeletePartitionIndex.
    assert not COMPAT.supports("codedeploy", "GetApplication", "1.6.0")
    assert COMPAT.supports("codedeploy", "GetApplication", "1.6.1")
    assert not COMPAT.supports("glue", "DeletePartitionIndex", "1.6.0")
    assert COMPAT.supports("glue", "DeletePartitionIndex", "1.6.1")
    # 1.6.2 adds Cognito's auth factors and passkeys, Auto Scaling protection and Application Auto Scaling tags.
    assert not COMPAT.supports("cognito", "GetUserAuthFactors", "1.6.1")
    assert COMPAT.supports("cognito", "GetUserAuthFactors", "1.6.2")
    assert not COMPAT.supports("cognito", "AdminGetUserAuthFactors", "1.6.1")
    assert COMPAT.supports("cognito", "AdminGetUserAuthFactors", "1.6.2")
    assert not COMPAT.supports("cognito", "ListWebAuthnCredentials", "1.6.1")
    assert COMPAT.supports("cognito", "ListWebAuthnCredentials", "1.6.2")
    assert not COMPAT.supports("autoscaling", "SetInstanceProtection", "1.6.1")
    assert COMPAT.supports("autoscaling", "SetInstanceProtection", "1.6.2")
    assert not COMPAT.supports("application-autoscaling", "ListTagsForResource", "1.6.1")
    assert COMPAT.supports("application-autoscaling", "ListTagsForResource", "1.6.2")


def test_a_deprecated_version_is_flagged_and_does_not_gain_new_operations():
    status = COMPAT.status("1.5.43")
    assert status["state"] == "deprecated"
    assert status["supported"] is False
    assert not COMPAT.supports("s3", "PutBucketIntelligentTieringConfiguration", "1.5.43")


def test_a_newer_untested_version_is_not_gated_by_the_chain():
    status = COMPAT.status("1.6.3")
    assert status["state"] == "untested"
    assert status["supported"] is True
    # The probe decides an untested release; the chain must not hide its operations.
    assert COMPAT.supports("ec2", "CreateTransitGateway", "1.6.3")


def test_an_unparsable_version_is_unknown_and_never_hides_an_action():
    assert COMPAT.status("")["state"] == "unknown"
    assert COMPAT.status("dev")["state"] == "unknown"
    assert COMPAT.supports("ec2", "CreateTransitGateway", "dev")


def test_since_names_the_adding_version_and_the_floor():
    assert COMPAT.since("ec2", "CreateTransitGateway") == "1.5.46"
    assert COMPAT.since("ec2", "DescribeInstances") == "1.5.46"
    assert COMPAT.since("sqs", "ListDeadLetterSourceQueues") == "1.5.46"
    assert COMPAT.since("lambda", "DeleteResourcePolicy") == "1.5.47"
    assert COMPAT.since("ecs", "CreateGateway") == "1.6.0"
    assert COMPAT.since("schemas", "CreateRegistry") == "1.6.0"
    assert COMPAT.since("cognito", "GetUserAuthFactors") == "1.6.2"
    assert COMPAT.since("autoscaling", "SetInstanceProtection") == "1.6.2"
    assert COMPAT.since("application-autoscaling", "ListTagsForResource") == "1.6.2"


def test_advertised_since_names_the_first_version_that_lists_it():
    # The Lambda list operation arrived before the window; it is listed in 1.5.46.
    assert COMPAT.advertised_since("lambda", "ListFunctionEventInvokeConfigs") == "1.5.46"
    assert COMPAT.since("lambda", "ListFunctionEventInvokeConfigs") == "1.5.46"
    assert COMPAT.advertised_since("ec2", "CreateTransitGateway") == "1.5.46"
    assert COMPAT.since("codedeploy", "GetApplication") == "1.6.1"
    assert COMPAT.since("glue", "DeletePartitionIndex") == "1.6.1"
    assert COMPAT.advertised_since("sqs", "ListDeadLetterSourceQueues") == "1.5.46"


def test_a_removed_operation_is_disabled_from_the_version_that_removed_it():
    compat = Compatibility(
        {
            "window": 2,
            "ceiling": "1.5.2",
            "versions": ["1.5.1", "1.5.2"],
            "services": {"svc": {"name": "Svc"}},
            "deltas": {"1.5.2": {"removed": ["svc:OldOperation"]}},
        }
    )
    assert compat.supports("svc", "OldOperation", "1.5.1")
    assert not compat.supports("svc", "OldOperation", "1.5.2")


def test_the_checked_in_data_passes_its_own_check():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "release" / "compatibility.py"), "--check"],
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr
    assert "1.6.2 ceiling" in result.stdout


def test_the_matrix_is_the_window_as_tags():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "release" / "compatibility.py"), "--matrix"],
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == [
        "v1.5.46",
        "v1.5.47",
        "v1.6.0",
        "v1.6.1",
        "v1.6.2",
    ]


def test_the_ceiling_is_printed_for_the_workflows():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "release" / "compatibility.py"), "--ceiling"],
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    assert result.returncode == 0, result.stderr
    assert result.stdout.strip() == COMPAT.ceiling


def test_the_bookends_are_the_floor_and_the_ceiling():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "release" / "compatibility.py"), "--bookends"],
        cwd=ROOT,
        text=True,
        capture_output=True,
    )
    assert result.returncode == 0, result.stderr
    assert json.loads(result.stdout) == [f"v{COMPAT.floor}", f"v{COMPAT.ceiling}"]


def test_the_workflows_read_the_window_instead_of_naming_a_tag():
    workflows = ROOT / ".github" / "workflows"
    tests = (workflows / "tests.yml").read_text(encoding="utf-8")
    nightly = (workflows / "compatibility.yml").read_text(encoding="utf-8")
    docs = (workflows / "docs.yml").read_text(encoding="utf-8")
    # The pull request path pays for the bookends; the nightly sweep reads the whole window.
    assert "fromJSON(needs.window.outputs.bookends)" in tests
    assert "fromJSON(needs.window.outputs.tags)" in nightly
    assert "--matrix" in tests and "--ceiling" in tests
    assert "--ceiling" in docs
    for text in (tests, nightly, docs):
        assert not re.search(r"v1\.5\.\d+", text), "a workflow names an emulator tag literally"


def test_the_emulator_locks_stay_out_of_dependabots_reach():
    """Dependabot's pip finder reads `requirements*.txt`; the emulator's trees must not be there.

    A lock is generated from the emulator's own requirements at a tag, so a bot bump is a
    lie about that tag. Naming the file without `requirements` keeps every package in it —
    including the ones a future release adds — out of the weekly scan.
    """
    locks = sorted((ROOT / "tests" / "locks").glob("emulator-*.txt"))
    assert locks, "no emulator lock is checked in"
    for path in locks:
        assert "requirements" not in path.name, path
    visible = [ROOT / "requirements.txt", *sorted((ROOT / "tests").glob("requirements*.txt"))]
    for path in visible:
        text = path.read_text(encoding="utf-8", errors="ignore")
        for name in ("botocore", "boto3"):
            assert f"\n{name}==" not in f"\n{text}", f"{path} pins {name}; the emulator's lock owns it"
    tests = (ROOT / ".github" / "workflows" / "tests.yml").read_text(encoding="utf-8")
    assert "tests/locks/emulator-v${{ needs.window.outputs.ceiling }}.txt" in tests


def test_the_docs_table_is_the_chain():
    import compatibility_page

    page = (ROOT / "site" / "docs" / "reference" / "compatibility.md").read_text(encoding="utf-8")
    assert compatibility_page.block(COMPAT) in page, "run npm --prefix site run compatibility"
    assert f"--branch v{COMPAT.ceiling} " in page, "the clone command names the ceiling"
