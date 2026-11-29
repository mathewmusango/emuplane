"""Image sizes: the config and the layers summed, with the zeros a client sends filled in.

A push that shifts a layer the registry already holds writes `"size": 0` for it, and a
docker-format push writes zeros for every layer. A layer's size is a property of its
bytes, so the repository is read as a whole and a digest that reports a size anywhere
reports it here. These tests use a stand-in ECR, so they need no emulator.
"""

from __future__ import annotations

import json
import os

import pytest

import ecr_sizes

ACCOUNT = "111111111111"
REGION = "us-east-1"
REPO = "team/api"


class FakeECR:
    """DescribeImages/BatchGetImage over one repository, counted so caching is visible."""

    def __init__(self, manifests: dict[str, dict]):
        self.manifests = manifests
        self.calls: list[str] = []
        self.fail = False

    def __call__(self, account, region, service, target="", body=None):
        operation = (target or "").rsplit(".", 1)[-1]
        self.calls.append(operation)
        if self.fail:
            return 500, json.dumps({"message": "boom"})
        if operation == "DescribeImages":
            return 200, json.dumps(
                {"imageIds": [{"imageDigest": digest} for digest in self.manifests]}
            )
        if operation == "BatchGetImage":
            wanted = {item.get("imageDigest") for item in body.get("imageIds") or []}
            return 200, json.dumps(
                {
                    "images": [
                        {
                            "imageId": {"imageDigest": digest},
                            "imageManifest": json.dumps(manifest),
                        }
                        for digest, manifest in self.manifests.items()
                        if digest in wanted
                    ]
                }
            )
        return 400, json.dumps({"message": f"unexpected {operation}"})


def manifest(config: int, layers: dict[str, int]) -> dict:
    return {
        "config": {"size": config, "digest": "sha256:config"},
        "layers": [{"size": size, "digest": digest} for digest, size in layers.items()],
    }


@pytest.fixture(autouse=True)
def _no_cache(monkeypatch):
    monkeypatch.delenv("EP_IMAGE_SIZE_CACHE_SECONDS", raising=False)
    ecr_sizes.clear_cache()
    yield
    ecr_sizes.clear_cache()


def test_the_size_is_the_config_plus_every_layer():
    ecr = FakeECR({"sha256:one": manifest(500, {"sha256:a": 1000, "sha256:b": 24})})
    assert ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO) == {"sha256:one": 1524}


def test_a_layer_a_client_reported_as_zero_takes_the_size_another_manifest_gives():
    # The second push shifted a layer the registry already held, so it says 0 for it.
    ecr = FakeECR(
        {
            "sha256:first": manifest(500, {"sha256:a": 1000, "sha256:b": 24}),
            "sha256:second": manifest(500, {"sha256:a": 0, "sha256:c": 300}),
        }
    )
    sizes = ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    assert sizes["sha256:second"] == 1800


def test_a_docker_format_push_whose_layers_are_all_zero_is_sized_from_its_oci_twin():
    ecr = FakeECR(
        {
            "sha256:oci": manifest(9095, {"sha256:a": 31858227, "sha256:b": 35166125}),
            "sha256:docker": manifest(9095, {"sha256:a": 0, "sha256:b": 0}),
        }
    )
    sizes = ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    assert sizes["sha256:docker"] == sizes["sha256:oci"] == 67033447


def test_a_layer_no_manifest_sizes_leaves_the_image_unknown():
    # An em dash is honest; a sum of the layers that happened to report is not.
    ecr = FakeECR({"sha256:one": manifest(500, {"sha256:a": 1000, "sha256:ghost": 0})})
    assert ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO) == {"sha256:one": None}


def test_an_index_is_the_sum_of_the_platform_manifests_it_lists():
    child_a = manifest(100, {"sha256:a": 1000})
    child_b = manifest(200, {"sha256:b": 2000})
    index = {
        "manifests": [
            {"digest": "sha256:child-a", "size": 500},
            {"digest": "sha256:child-b", "size": 500},
        ]
    }
    ecr = FakeECR({"sha256:index": index, "sha256:child-a": child_a, "sha256:child-b": child_b})
    sizes = ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    assert sizes["sha256:index"] == 3300


def test_an_index_whose_children_are_absent_is_unknown():
    ecr = FakeECR({"sha256:index": {"manifests": [{"digest": "sha256:gone", "size": 90}]}})
    assert ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO) == {"sha256:index": None}


def test_the_answer_is_recomputed_every_read_until_the_cache_is_switched_on(monkeypatch):
    ecr = FakeECR({"sha256:one": manifest(500, {"sha256:a": 1000})})
    ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    assert ecr.calls.count("DescribeImages") == 2

    ecr_sizes.clear_cache()
    monkeypatch.setenv("EP_IMAGE_SIZE_CACHE_SECONDS", "60")
    ecr.calls.clear()
    first = ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    second = ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    assert first == second == {"sha256:one": 1500}
    assert ecr.calls.count("DescribeImages") == 1


def test_a_digest_the_cache_does_not_hold_is_read_again(monkeypatch):
    monkeypatch.setenv("EP_IMAGE_SIZE_CACHE_SECONDS", "60")
    ecr = FakeECR({"sha256:one": manifest(500, {"sha256:a": 1000})})
    ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    ecr.manifests["sha256:two"] = manifest(600, {"sha256:b": 2000})
    sizes = ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO, ["sha256:two"])
    assert sizes == {"sha256:two": 2600}
    assert ecr.calls.count("DescribeImages") == 2


def test_asking_for_named_digests_returns_only_those(monkeypatch):
    ecr = FakeECR(
        {
            "sha256:one": manifest(500, {"sha256:a": 1000}),
            "sha256:two": manifest(600, {"sha256:b": 2000}),
        }
    )
    monkeypatch.setenv("EP_IMAGE_SIZE_CACHE_SECONDS", "60")
    ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO)
    assert ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO, ["sha256:two"]) == {
        "sha256:two": 2600
    }


def test_an_unreadable_repository_answers_nothing_rather_than_raising():
    ecr = FakeECR({})
    ecr.fail = True
    assert ecr_sizes.image_sizes(ecr, ACCOUNT, REGION, REPO) == {}


def test_a_bad_cache_value_is_off():
    os.environ["EP_IMAGE_SIZE_CACHE_SECONDS"] = "sometimes"
    try:
        assert ecr_sizes.cache_seconds() == 0
    finally:
        os.environ.pop("EP_IMAGE_SIZE_CACHE_SECONDS", None)
