"""Terraform's provider, against a live deployment.

This is the client that found the account-prefixed S3 Control host: provider 6.x reads a
bucket's tags through `S3 Control/ListTagsForResource`, whose host is
`{account}.{endpoint}`. It cannot run in CI — it downloads the provider from the registry
and needs a deployment that answers the wildcard host with a matching certificate — so it
is gated on the lab variables and skipped with the reason named.

Run it after a deployment:

```bash
EP_TERRAFORM_TEST=1 \\
EP_LAB_EMULATOR=https://emuplane.example.com \\
EP_TF_ACCESS_KEY=... EP_TF_SECRET_KEY=... \\
python3 -m pytest tests/clients/test_terraform_apply.py -q
```
"""

from __future__ import annotations

import os
import shutil
import subprocess
import time

import pytest

REQUIRED = (
    "EP_TERRAFORM_TEST",
    "EP_LAB_EMULATOR",
    "EP_TF_ACCESS_KEY",
    "EP_TF_SECRET_KEY",
)
TERRAFORM = shutil.which("terraform")

pytestmark = pytest.mark.skipif(
    TERRAFORM is None or any(not os.environ.get(name) for name in REQUIRED),
    reason="Terraform needs terraform, EP_TERRAFORM_TEST and the lab endpoint and credentials",
)

CONFIG = """
terraform {
  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

variable "access_key" {}
variable "secret_key" {}

provider "aws" {
  region                      = "us-east-1"
  access_key                  = var.access_key
  secret_key                  = var.secret_key
  skip_credentials_validation = true
  skip_region_validation      = true
  skip_requesting_account_id  = true
  skip_metadata_api_check     = true
  s3_use_path_style           = true
  insecure                    = %(insecure)s

  endpoints {
    s3         = "%(endpoint)s"
    s3control  = "%(endpoint)s"
    sts        = "%(endpoint)s"
    iam        = "%(endpoint)s"
  }
}

resource "aws_s3_bucket" "client" {
  bucket = "%(bucket)s"

  tags = {
    client = "terraform"
  }
}
"""


def test_terraform_applies_a_bucket_with_tags(tmp_path):
    endpoint = os.environ["EP_LAB_EMULATOR"].rstrip("/")
    insecure = os.environ.get("EP_TF_INSECURE", "true").lower()
    # A fresh state cannot adopt the bucket an earlier run left behind, so each run names its own.
    bucket = f"ops-terraform-{os.getpid()}-{int(time.time())}"
    (tmp_path / "main.tf").write_text(
        CONFIG % {"endpoint": endpoint, "insecure": insecure, "bucket": bucket},
        encoding="utf-8",
    )

    environment = dict(
        os.environ,
        TF_IN_AUTOMATION="1",
        TF_VAR_access_key=os.environ["EP_TF_ACCESS_KEY"],
        TF_VAR_secret_key=os.environ["EP_TF_SECRET_KEY"],
    )

    init = subprocess.run(
        [TERRAFORM, "init", "-input=false"],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        env=environment,
        timeout=600,
    )
    assert init.returncode == 0, init.stdout + init.stderr

    apply = subprocess.run(
        [TERRAFORM, "apply", "-auto-approve", "-input=false"],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        env=environment,
        timeout=600,
    )
    assert apply.returncode == 0, apply.stdout + apply.stderr
    assert "Apply complete!" in apply.stdout
