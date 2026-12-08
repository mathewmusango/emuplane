"""Committed Kubernetes config is generic, and the full shape is complete.

A cluster-specific override belongs in a gitignored file (see `.gitignore`), so the
files in `charts/` and `install/kubernetes/` must be importable by someone else. The render invariants pin
the defects the first live run found: a full shape without a bootstrap Job, and a
control that defaults its store to its own gateway instead of the emulator.
"""

from __future__ import annotations

import json
import shutil
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

ROOT = Path(__file__).resolve().parent.parent.parent
CHARTS = ROOT / "charts"
INSTALLS = ROOT / "install" / "kubernetes"
PRIVATE = ("my-labs", "mus.com", "musango.dev", "k3s-workload", "k3s-management")


def _paths():
    for base in (CHARTS, INSTALLS):
        yield from sorted(base.rglob("*"))


def _load(path: Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


@pytest.fixture(scope="session", autouse=True)
def build_chart_dependencies():
    """The umbrella's `file://` dependencies are gitignored; build them before rendering."""
    helm = shutil.which("helm")
    if helm is None:
        return
    subprocess.run(
        [helm, "dependency", "build", str(CHARTS / "emuplane")],
        check=True,
        capture_output=True,
        text=True,
    )


def test_no_private_host_or_lab_name_is_committed():
    offenders = []
    for path in _paths():
        if not path.is_file() or path.suffix not in {".yaml", ".yml", ".md"}:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for marker in PRIVATE:
            if marker in text:
                offenders.append(f"{path.relative_to(ROOT).as_posix()}: {marker}")
    assert not offenders, (
        "a private host or lab name is committed; move it to a gitignored override: "
        + ", ".join(offenders)
    )


def test_the_bootstrap_job_is_shared_by_both_shapes():
    """The Job provisions the store, so no shape may be applied without it."""
    umbrella = _load(CHARTS / "emuplane/Chart.yaml")
    bootstrap = next(dep for dep in umbrella["dependencies"] if dep["name"] == "emuplane-bootstrap")
    assert "condition" not in bootstrap
    assert (CHARTS / "emuplane-bootstrap/templates/job.yaml.tpl").exists()


def test_the_full_deployment_signs_its_store_at_the_emulator():
    """`127.0.0.1:4571` is the control's own gateway; the store lives in MiniStack."""
    workspaces = [
        CHARTS / "emuplane/templates/emuplane.yaml.tpl",
        CHARTS / "emuplane-gateway/templates/gateway.yaml.tpl",
    ]
    for path in workspaces:
        text = path.read_text(encoding="utf-8")
        assert "EP_STORE_URL" in text, path
        assert "wait-for-ministack" in text, path


def test_one_shape_switch_defaults_to_the_full_image():
    values = _load(CHARTS / "emuplane/values.yaml")
    assert values["global"]["microservices"]["enabled"] is False
    assert values["exposure"]["type"] == "none"
    assert "loadBalancer" not in values["exposure"]


def test_argo_cd_renders_the_control_and_the_emulator():
    """Two Applications, one file each: the control at baseline, the emulator privileged."""
    control = _load(INSTALLS / "emuplane/argo-cd/application.yaml")
    assert control["kind"] == "Application"
    assert control["metadata"]["name"] == "emuplane"
    spec = control["spec"]
    assert spec["destination"]["namespace"] == "emuplane"
    assert spec["source"]["path"] == "charts/emuplane"
    labels = spec["syncPolicy"]["managedNamespaceMetadata"]["labels"]
    assert labels["pod-security.kubernetes.io/enforce"] == "baseline"
    control_values = yaml.safe_load(spec["source"]["helm"]["values"])
    assert "emulator" not in control_values["global"]
    assert control_values["global"]["microservices"]["enabled"] is True
    assert control_values["global"]["backendUrl"] == (
        "http://ministack.ministack.svc.cluster.local:4566"
    )
    for name in ("emuplane-gateway", "emuplane-bootstrap", "emuplane-web", "emuplane"):
        assert name not in control_values, f"{name} carries its own values again"
    assert control_values["global"]["networkPolicy"]["enabled"] is True

    emulator = _load(INSTALLS / "ministack/argo-cd/application.yaml")
    assert emulator["metadata"]["name"] == "ministack"
    es = emulator["spec"]
    assert es["destination"]["namespace"] == "ministack"
    emulator_values = yaml.safe_load(es["source"]["helm"]["values"])
    assert emulator_values["dind"]["enabled"] is True
    assert emulator_values["service"]["headless"] is True
    assert "host" not in emulator_values
    assert emulator_values["networkPolicy"]["enabled"] is True
    ingress = emulator_values["networkPolicy"]["ingress"]
    peers = [peer for rule in ingress for peer in rule["from"]]
    assert [peer["podSelector"]["matchLabels"] for peer in peers] == [
        {"emuplane.io/role-gateway": "true", "app.kubernetes.io/part-of": "emuplane"},
        {"emuplane.io/role-bootstrap": "true", "app.kubernetes.io/part-of": "emuplane"},
    ]
    assert all(
        peer["namespaceSelector"]["matchLabels"] == {"kubernetes.io/metadata.name": "emuplane"}
        for peer in peers
    )
    assert all(rule["ports"] == [{"protocol": "TCP", "port": 4566}] for rule in ingress)
    assert es["syncPolicy"]["managedNamespaceMetadata"]["labels"] == {
        "pod-security.kubernetes.io/enforce": "privileged"
    }


def test_the_emulator_can_be_installed_alone_in_another_cluster():
    """One Application for MiniStack only, so a second cluster needs no control plane."""
    manifest = _load(INSTALLS / "ministack/argo-cd/application.yaml")
    assert manifest["kind"] == "Application"
    spec = manifest["spec"]
    assert spec["destination"]["namespace"] == "ministack"
    assert spec["source"]["path"] == "charts/ministack"
    values = yaml.safe_load(spec["source"]["helm"]["values"])
    assert values["dind"]["enabled"] is True
    assert values["service"]["headless"] is True
    assert values["networkPolicy"]["enabled"] is True
    assert spec["syncPolicy"]["managedNamespaceMetadata"]["labels"] == {
        "pod-security.kubernetes.io/enforce": "privileged"
    }


def test_the_argo_installs_pin_the_release_the_site_serves():
    """A tag, not `main`: an install file applies the release it ships with."""
    version = json.loads((ROOT / "site" / "versions.json").read_text(encoding="utf-8"))[0]
    for path in (
        INSTALLS / "emuplane/argo-cd/application.yaml",
        INSTALLS / "ministack/argo-cd/application.yaml",
        INSTALLS / "bootstrap/argo-cd/application.yaml",
        INSTALLS / "gateway/argo-cd/application.yaml",
        INSTALLS / "web/argo-cd/application.yaml",
    ):
        text = path.read_text(encoding="utf-8")
        assert f"targetRevision: v{version}" in text, path
        assert "targetRevision: main" not in text, path
        assert "repoURL: https://github.com/mathewmusango/emuplane.git" in text, path


def test_the_emulator_values_agree_across_the_installs():
    """The Application and the Helm values file carry one set."""
    standalone = _load(INSTALLS / "ministack/argo-cd/application.yaml")
    values = yaml.safe_load(standalone["spec"]["source"]["helm"]["values"])
    assert _load(INSTALLS / "ministack/helm/values.yaml") == values


def test_the_control_values_match_the_application():
    """The Helm values and the Application are one set."""
    application = _load(INSTALLS / "emuplane/argo-cd/application.yaml")
    assert _load(INSTALLS / "emuplane/helm/values.yaml") == yaml.safe_load(
        application["spec"]["source"]["helm"]["values"]
    )


def test_the_bootstrap_values_match_the_application():
    """The Job's Application and Helm values are the same set, on the headless Service."""
    application = _load(INSTALLS / "bootstrap/argo-cd/application.yaml")
    values = _load(INSTALLS / "bootstrap/helm/values.yaml")
    assert yaml.safe_load(application["spec"]["source"]["helm"]["values"]) == values
    assert values["backendUrl"] == "http://ministack.ministack.svc.cluster.local:4566"
    egress = values["networkPolicy"]["egress"]
    assert egress[0]["to"] == [
        {
            "namespaceSelector": {
                "matchLabels": {"kubernetes.io/metadata.name": "ministack"}
            },
            "podSelector": {
                "matchLabels": {
                    "emuplane.io/role-emulator": "true",
                    "app.kubernetes.io/part-of": "emuplane",
                }
            },
        }
    ]
    assert egress[-1] == {"ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]}


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_bootstrap_job_name_changes_with_the_release():
    """A new image tag is a new Job, so the first-setup runs again; a re-sync does not."""
    chart = CHARTS / "emuplane-bootstrap"

    def name(*settings):
        result = subprocess.run(
            [shutil.which("helm"), "template", "bootstrap", str(chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        job = next(
            document
            for document in yaml.safe_load_all(result.stdout)
            if document and document["kind"] == "Job"
        )
        assert job["metadata"]["annotations"]["argocd.argoproj.io/sync-wave"] == "1"
        return job["metadata"]["name"]

    first = name()
    assert first.startswith("emuplane-bootstrap-")
    assert name() == first, "an unchanged re-sync must not create a second Job"
    assert name("--set", "image.tag=0.0.0-bootstrap") != first


def test_the_gateway_can_be_installed_alone():
    """The gateway's Application and Helm values are one set, on the headless Service."""
    application = _load(INSTALLS / "gateway/argo-cd/application.yaml")
    values = _load(INSTALLS / "gateway/helm/values.yaml")
    assert yaml.safe_load(application["spec"]["source"]["helm"]["values"]) == values
    spec = application["spec"]
    assert spec["destination"]["namespace"] == "emuplane"
    assert spec["source"]["path"] == "charts/emuplane-gateway"
    assert spec["syncPolicy"]["managedNamespaceMetadata"]["labels"] == {
        "pod-security.kubernetes.io/enforce": "baseline"
    }
    assert values["backendUrl"] == "http://ministack.ministack.svc.cluster.local:4566"
    assert values["appArmorProfile"] == ""
    assert values["networkPolicy"]["ingress"] == [{"ports": [{"protocol": "TCP", "port": 4571}]}]
    egress = values["networkPolicy"]["egress"]
    assert egress[0]["to"] == [
        {
            "namespaceSelector": {
                "matchLabels": {"kubernetes.io/metadata.name": "ministack"}
            },
            "podSelector": {
                "matchLabels": {
                    "emuplane.io/role-emulator": "true",
                    "app.kubernetes.io/part-of": "emuplane",
                }
            },
        }
    ]
    assert egress[0]["ports"] == [{"protocol": "TCP", "port": 4566}]
    assert egress[-1] == {"ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]}


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_gateway_renders_its_install():
    """The install values isolate 4571 in and 4566 out, and omit the AppArmor profile."""
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "gateway",
            str(CHARTS / "emuplane-gateway"),
            "-f",
            str(INSTALLS / "gateway/helm/values.yaml"),
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    assert policy["spec"]["policyTypes"] == ["Ingress", "Egress"]
    assert policy["spec"]["ingress"] == [{"ports": [{"protocol": "TCP", "port": 4571}]}]
    assert policy["spec"]["egress"][-1] == {
        "ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]
    }
    deployment = next(document for document in documents if document["kind"] == "Deployment")
    assert "appArmorProfile" not in deployment["spec"]["template"]["spec"]["securityContext"]
    env = {
        item["name"]: item.get("value")
        for item in deployment["spec"]["template"]["spec"]["containers"][0]["env"]
    }
    assert env["EP_STORE_URL"] == "http://ministack.ministack.svc.cluster.local:4566"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_load_balancer_service_can_keep_the_client_ip():
    """`externalTrafficPolicy` is only valid on a LoadBalancer; the default stays `Cluster`."""

    def service(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "gateway",
                str(CHARTS / "emuplane-gateway"),
                "--set",
                "exposure.type=loadBalancer",
                *settings,
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        documents = [document for document in yaml.safe_load_all(result.stdout) if document]
        return next(document for document in documents if document["kind"] == "Service")

    assert service()["spec"]["externalTrafficPolicy"] == "Cluster"
    assert (
        service("--set", "service.externalTrafficPolicy=Local")["spec"]["externalTrafficPolicy"]
        == "Local"
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_created_gateway_takes_allowed_routes_on_every_listener():
    """A private Gateway admits routes by `allowedRoutes`; the chart puts it on each listener."""

    def listeners(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "gateway",
                str(CHARTS / "emuplane-gateway"),
                "--set",
                "exposure.type=gateway",
                "--set",
                "exposure.host=gateway.example.com",
                "--set",
                "exposure.gateway.allowedRoutes.namespaces.from=All",
                *settings,
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        documents = [document for document in yaml.safe_load_all(result.stdout) if document]
        rendered = next(document for document in documents if document["kind"] == "Gateway")
        return rendered["spec"]["listeners"]

    (http,) = listeners()
    assert http["allowedRoutes"] == {"namespaces": {"from": "All"}}

    # TLS on adds a redirect listener; it must admit the same routes as the one it redirects to.
    https, redirect = listeners("--set", "exposure.tls.enabled=true")
    assert (https["name"], redirect["name"]) == ("https", "http")
    for listener in (https, redirect):
        assert listener["allowedRoutes"] == {"namespaces": {"from": "All"}}


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
@pytest.mark.parametrize(
    ("chart", "release", "route"),
    (
        ("emuplane-gateway", "gateway", "gateway-gateway"),
        ("emuplane-web", "console", "console-console"),
        ("ministack", "emulator", "emulator-api"),
    ),
)
def test_each_standalone_chart_can_expose_its_service_on_a_gateway(chart, release, route):
    """The standalone charts share the exposure block, so each front its own Service."""
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            release,
            str(CHARTS / chart),
            "--set",
            "exposure.type=gateway",
            "--set",
            f"exposure.host={chart}.example.com",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    assert any(document["kind"] == "Gateway" for document in documents)
    rendered = next(
        document
        for document in documents
        if document["kind"] == "HTTPRoute" and document["metadata"]["name"] == route
    )
    assert rendered["spec"]["hostnames"] == [f"{chart}.example.com"]


def _umbrella_exposure(*settings):
    """Render the umbrella at `exposure.type=gateway`; the base args supply the store address."""
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "emuplane",
            str(CHARTS / "emuplane"),
            "--set",
            "global.backendUrl=http://ministack:4566",
            "--set",
            "exposure.type=gateway",
            "--set",
            "exposure.consoleHost=console.example.com",
            "--set",
            "exposure.gatewayHost=gateway.example.com",
            *settings,
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    return [document for document in yaml.safe_load_all(result.stdout) if document]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_umbrella_gateway_exposure_routes_each_host():
    """`exposure.type=gateway` creates the Gateway and one route per public host."""
    documents = _umbrella_exposure()
    created = next(document for document in documents if document["kind"] == "Gateway")
    assert created["spec"]["gatewayClassName"] == "cilium"
    assert created["spec"]["listeners"] == [{"name": "http", "protocol": "HTTP", "port": 80}]

    routes = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "HTTPRoute"
    }
    assert routes["emuplane-console"]["spec"]["hostnames"] == ["console.example.com"]
    assert routes["emuplane-console"]["spec"]["rules"][0]["backendRefs"] == [
        {"name": "emuplane", "port": 4570}
    ]
    assert routes["emuplane-gateway"]["spec"]["hostnames"] == ["gateway.example.com"]
    assert routes["emuplane-gateway"]["spec"]["rules"][0]["backendRefs"] == [
        {"name": "emuplane", "port": 4571}
    ]
    assert "matches" not in routes["emuplane-gateway"]["spec"]["rules"][0]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_one_host_gateway_exposure_needs_a_path_prefix():
    """One hostname carries both services only under a prefix; without one the chart refuses."""
    routes = {
        document["metadata"]["name"]: document
        for document in _umbrella_exposure(
            "--set",
            "exposure.gatewayHost=",
            "--set",
            "exposure.gateway.pathPrefix=/gateway",
        )
        if document["kind"] == "HTTPRoute"
    }
    proxy = routes["emuplane-gateway"]
    assert proxy["spec"]["hostnames"] == ["console.example.com"]
    assert proxy["spec"]["rules"][0]["matches"] == [
        {"path": {"type": "PathPrefix", "value": "/gateway"}}
    ]

    refused = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "emuplane",
            str(CHARTS / "emuplane"),
            "--set",
            "global.backendUrl=http://ministack:4566",
            "--set",
            "exposure.type=gateway",
            "--set",
            "exposure.consoleHost=console.example.com",
            "--set",
            "exposure.gatewayHost=",
        ],
        capture_output=True,
        text=True,
    )
    assert refused.returncode != 0
    assert "pathPrefix" in refused.stderr


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_umbrella_gateway_tls_grants_its_secret_and_redirects_http():
    """A chart-owned Gateway terminates TLS from cilium-secrets and redirects the HTTP listener."""
    documents = _umbrella_exposure(
        "--set",
        "exposure.tls.enabled=true",
        "--set",
        "exposure.gateway.allowedRoutes.namespaces.from=All",
    )
    created = next(document for document in documents if document["kind"] == "Gateway")
    listeners = created["spec"]["listeners"]
    assert [listener["name"] for listener in listeners] == ["https", "http"]
    for listener in listeners:
        assert listener["allowedRoutes"] == {"namespaces": {"from": "All"}}
    assert listeners[0]["tls"] == {
        "mode": "Terminate",
        "certificateRefs": [{"name": "emuplane-tls", "namespace": "cilium-secrets"}],
    }

    grant = next(document for document in documents if document["kind"] == "ReferenceGrant")
    assert grant["metadata"]["namespace"] == "cilium-secrets"
    assert grant["spec"]["to"] == [{"group": "", "kind": "Secret", "name": "emuplane-tls"}]

    routes = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "HTTPRoute"
    }
    assert routes["emuplane-redirect"]["spec"]["hostnames"] == [
        "console.example.com",
        "gateway.example.com",
    ]


def test_the_console_can_be_installed_alone():
    """The console's Application and Helm values are one set, against the gateway's Service."""
    application = _load(INSTALLS / "web/argo-cd/application.yaml")
    values = _load(INSTALLS / "web/helm/values.yaml")
    assert yaml.safe_load(application["spec"]["source"]["helm"]["values"]) == values
    spec = application["spec"]
    assert spec["destination"]["namespace"] == "emuplane"
    assert spec["source"]["path"] == "charts/emuplane-web"
    assert spec["syncPolicy"]["managedNamespaceMetadata"]["labels"] == {
        "pod-security.kubernetes.io/enforce": "baseline"
    }
    assert values["clientUrl"] == "http://emuplane-gateway:4571"
    assert values["appArmorProfile"] == ""
    assert values["networkPolicy"]["ingress"] == [{"ports": [{"protocol": "TCP", "port": 4570}]}]
    egress = values["networkPolicy"]["egress"]
    assert egress[0]["to"] == [
        {
            "podSelector": {
                "matchLabels": {
                    "emuplane.io/role-gateway": "true",
                    "app.kubernetes.io/part-of": "emuplane",
                }
            }
        }
    ]
    assert egress[0]["ports"] == [{"protocol": "TCP", "port": 4571}]
    assert egress[-1] == {"ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]}


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_console_renders_its_install():
    """The install values isolate 4570 in and the gateway's 4571 out."""
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "web",
            str(CHARTS / "emuplane-web"),
            "-f",
            str(INSTALLS / "web/helm/values.yaml"),
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    assert policy["spec"]["policyTypes"] == ["Ingress", "Egress"]
    assert policy["spec"]["ingress"] == [{"ports": [{"protocol": "TCP", "port": 4570}]}]
    assert policy["spec"]["egress"][0]["ports"] == [{"protocol": "TCP", "port": 4571}]
    assert policy["spec"]["egress"][-1] == {
        "ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]
    }
    deployment = next(document for document in documents if document["kind"] == "Deployment")
    assert "appArmorProfile" not in deployment["spec"]["template"]["spec"]["securityContext"]
    env = {
        item["name"]: item.get("value")
        for item in deployment["spec"]["template"]["spec"]["containers"][0]["env"]
    }
    assert env["EP_CLIENT_URL"] == "http://emuplane-gateway:4571"
    init = next(
        item
        for item in deployment["spec"]["template"]["spec"]["initContainers"]
        if item["name"] == "wait-for-gateway"
    )
    assert "flush=True" in init["command"][-1]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_an_autoscaled_deployment_leaves_replicas_to_the_hpa():
    """A Deployment that names `replicas` is reset by every apply, so the HPA must own it."""
    cases = (
        ("emuplane-web", "autoscaling.enabled=true"),
        ("emuplane-gateway", "autoscaling.enabled=true"),
        ("emuplane", "emuplane.autoscaling.enabled=true"),
    )
    for chart, setting in cases:
        base_args = ("--set", "global.backendUrl=http://ministack:4566") if chart == "emuplane" else ()

        def deployments(*settings):
            result = subprocess.run(
                [shutil.which("helm"), "template", chart, str(CHARTS / chart), *base_args, *settings],
                capture_output=True,
                text=True,
            )
            assert result.returncode == 0, chart + result.stderr
            return [
                document
                for document in yaml.safe_load_all(result.stdout)
                if document and document["kind"] == "Deployment"
            ]

        (scaled,) = deployments("--set", setting)
        assert "replicas" not in scaled["spec"], chart
        (plain,) = deployments(*base_args)
        assert plain["spec"]["replicas"] == 1, chart


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_cilium_provider_renders_a_cilium_policy():
    """`provider: cilium` emits cilium.io/v2 with the rules verbatim, not a translation."""
    def documents(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "ministack",
                str(CHARTS / "ministack"),
                "--namespace",
                "ministack",
                "--set",
                "networkPolicy.enabled=true",
                *settings,
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        return [document for document in yaml.safe_load_all(result.stdout) if document]

    rules = (
        '[{"fromEndpoints":[{"matchLabels":{"k8s:io.kubernetes.pod.namespace":"emuplane",'
        '"k8s:emuplane.io/role-gateway":"true"}}],'
        '"toPorts":[{"ports":[{"port":"4566","protocol":"TCP"}]}]}]'
    )
    rendered = documents(
        "--set",
        "networkPolicy.provider=cilium",
        "--set-json",
        "networkPolicy.cilium.ingress=" + rules,
    )
    policy = next(document for document in rendered if document["kind"] == "CiliumNetworkPolicy")
    assert policy["apiVersion"] == "cilium.io/v2"
    assert policy["spec"]["endpointSelector"]["matchLabels"] == {
        "k8s:app.kubernetes.io/name": "ministack",
        "k8s:app.kubernetes.io/part-of": "emuplane",
        "k8s:emuplane.io/role-emulator": "true",
    }
    assert policy["spec"]["ingress"] == yaml.safe_load(rules)
    assert "podSelector" not in policy["spec"]

    cluster = documents(
        "--set",
        "networkPolicy.provider=cilium",
        "--set",
        "networkPolicy.cilium.policyType=CiliumClusterwideNetworkPolicy",
    )
    policy = next(
        document for document in cluster if document["kind"] == "CiliumClusterwideNetworkPolicy"
    )
    assert policy["metadata"]["name"] == "ministack-ministack"
    assert "namespace" not in policy["metadata"]

    # The default provider is unchanged: a standard NetworkPolicy, never a Cilium kind.
    default = documents()
    kinds = [document["kind"] for document in default]
    assert "NetworkPolicy" in kinds
    assert "CiliumNetworkPolicy" not in kinds

    # An explicit empty list is honoured (isolation), so `hasKey` must not swallow it.
    empty = documents("--set", "networkPolicy.provider=cilium")
    policy = next(document for document in empty if document["kind"] == "CiliumNetworkPolicy")
    assert policy["spec"]["ingress"] == []
    assert policy["spec"]["egress"] == []


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pod_annotations_reach_the_pod_template():
    """A pre-created Secret has no checksum, so a pod annotation is the rotation hook."""
    cases = (
        ("emuplane-gateway", "podAnnotations", True),
        ("emuplane-web", "podAnnotations", True),
        ("emuplane", "emuplane.podAnnotations", False),
    )
    for chart, key, checksum in cases:
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                chart,
                str(CHARTS / chart),
                *(("--set", "global.backendUrl=http://ministack:4566") if chart == "emuplane" else ()),
                "--set-json",
                key + '={"example.com/note":"rotated"}',
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, chart + result.stderr
        deployment = next(
            document
            for document in yaml.safe_load_all(result.stdout)
            if document and document["kind"] == "Deployment"
        )
        annotations = deployment["spec"]["template"]["metadata"]["annotations"]
        assert annotations["example.com/note"] == "rotated", chart
        assert ("checksum/config" in annotations) is checksum, chart


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_mail_password_can_come_from_its_own_secret():
    """`mail.passwordSecret` moves only EP_MAIL_PASSWORD out of the chart's Secret."""
    def render(chart, *settings):
        result = subprocess.run(
            [shutil.which("helm"), "template", chart, str(CHARTS / chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, chart + result.stderr
        return [document for document in yaml.safe_load_all(result.stdout) if document]

    def container(deployment):
        return deployment["spec"]["template"]["spec"]["containers"][0]

    for chart in ("emuplane-gateway", "emuplane-web"):
        generated = render(chart)
        secret = next(
            document
            for document in generated
            if document["kind"] == "Secret" and document["metadata"]["name"].endswith("-secrets")
        )
        assert "EP_MAIL_PASSWORD" in secret["stringData"]
        deployment = next(document for document in generated if document["kind"] == "Deployment")
        assert all(item["name"] != "EP_MAIL_PASSWORD" for item in container(deployment)["env"])

        external = render(
            chart,
            "--set",
            "mail.passwordSecret=smtp-credentials",
            "--set",
            "mail.passwordKey=smtp-password",
            "--set",
            "mail.password=leak",
        )
        secret = next(
            document
            for document in external
            if document["kind"] == "Secret" and document["metadata"]["name"].endswith("-secrets")
        )
        assert "EP_MAIL_PASSWORD" not in secret["stringData"], chart
        assert "leak" not in str(secret), chart
        deployment = next(document for document in external if document["kind"] == "Deployment")
        entry = next(
            item for item in container(deployment)["env"] if item["name"] == "EP_MAIL_PASSWORD"
        )
        assert entry["valueFrom"]["secretKeyRef"] == {
            "name": "smtp-credentials",
            "key": "smtp-password",
        }

    umbrella = render(
        "emuplane",
        "--set",
        "global.mail.passwordSecret=smtp-credentials",
        "--set",
        "global.backendUrl=http://ministack:4566",
    )
    shared = next(
        document
        for document in umbrella
        if document["kind"] == "Secret" and document["metadata"]["name"] == "emuplane-secrets"
    )
    assert "EP_MAIL_PASSWORD" not in shared["stringData"]
    deployment = next(document for document in umbrella if document["kind"] == "Deployment")
    entry = next(item for item in container(deployment)["env"] if item["name"] == "EP_MAIL_PASSWORD")
    assert entry["valueFrom"]["secretKeyRef"] == {
        "name": "smtp-credentials",
        "key": "password",
    }


def test_each_install_carries_its_methods():
    """Every install directory holds the chart's two install methods."""
    for install in ("bootstrap", "emuplane", "gateway", "ministack", "web"):
        present = {
            path.name
            for path in (INSTALLS / install).iterdir()
            if path.is_dir()
        }
        assert {"argo-cd", "helm"} <= present, install


def test_every_chart_ignores_its_private_values():
    """A values override beside a chart must not be packaged into the chart."""
    for chart in sorted((CHARTS).iterdir()):
        if not (chart / "Chart.yaml").exists():
            continue
        ignore = (chart / ".helmignore").read_text(encoding="utf-8")
        for pattern in ("*.local.yaml", "*.lab.yaml"):
            assert pattern in ignore, chart


def test_ministack_is_a_statefulset_only():
    """The emulator keeps one identity and its volumeClaimTemplates; no Deployment path."""
    chart = CHARTS / "ministack"
    assert (chart / "templates/statefulset.yaml.tpl").exists()
    assert not (chart / "templates/deployment.yaml.tpl").exists()
    assert not (chart / "templates/pvc.yaml.tpl").exists()
    assert "controller" not in _load(chart / "values.yaml")
    assert "autoscaling" not in _load(chart / "values.yaml")
    assert "enabled" not in _load(chart / "values.yaml")
    assert not (chart / "templates/hpa.yaml.tpl").exists()


def test_ministack_can_run_dind_behind_a_headless_service():
    """The containerd-node path: a privileged dind sidecar and a Service with no port list."""
    chart = CHARTS / "ministack"
    values = _load(chart / "values.yaml")
    assert values["dind"]["enabled"] is False
    assert values["service"]["headless"] is True
    assert values["host"] == ""
    template = (chart / "templates/statefulset.yaml.tpl").read_text()
    assert "privileged: true" in template
    assert "docker-init" in template
    assert "name: DOCKER_HOST" in template
    assert "name: MINISTACK_HOST" in template
    # The dind entrypoint would add an unauthenticated TCP 2375 listener.
    assert "DOCKER_TLS_CERTDIR" not in template
    service = (chart / "templates/service.yaml.tpl").read_text()
    assert "clusterIP: None" in service
    assert ".Values.service.headless" in service
    # ClusterIP or headless only: a routable Service is the deployment's own.
    assert "type:" not in service
    assert "loadBalancerIP" not in service
    assert set(values["service"]) == {"headless", "annotations"}


def test_ministack_exposes_the_usual_helm_escape_hatches():
    chart = CHARTS / "ministack"
    values = _load(chart / "values.yaml")
    assert values["image"]["pullPolicy"] == "IfNotPresent"
    assert values["imagePullSecrets"] == []
    assert values["extraEnv"] == []
    assert values["extraEnvFrom"] == []
    assert values["nodeSelector"] == {}
    assert values["tolerations"] == []
    assert values["affinity"] == {}
    assert values["priorityClassName"] == ""
    assert values["networkPolicy"]["ingress"] == []
    assert values["networkPolicy"]["policyTypes"] == ["Ingress", "Egress"]
    assert values["networkPolicy"]["egress"]
    template = (chart / "templates/statefulset.yaml.tpl").read_text()
    for key in (
        "imagePullSecrets",
        "priorityClassName",
        "nodeSelector",
        "tolerations",
        "affinity",
        "extraEnvFrom",
        "extraEnv",
        "image.pullPolicy",
    ):
        assert key in template, key
    policy = (chart / "templates/networkpolicy.yaml.tpl").read_text()
    assert ".Values.networkPolicy.ingress" in policy
    assert ".Values.networkPolicy.egress" in policy
    assert ".Values.networkPolicy.policyTypes" in policy


def test_component_charts_have_no_umbrella_switch():
    """A chart installed alone renders; only the umbrella disables a dependency."""
    for name in ("ministack", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web"):
        chart = CHARTS / name
        assert "enabled" not in _load(chart / "values.yaml"), name
        for template in (chart / "templates").glob("*.tpl"):
            assert ".Values.enabled" not in template.read_text(), template


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_renders_the_dind_pod_and_the_headless_service():
    chart = CHARTS / "ministack"
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "ministack",
            str(chart),
            "--namespace",
            "ministack",
            "--set",
            "dind.enabled=true",
            "--set",
            "service.headless=true",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    service = next(document for document in documents if document["kind"] == "Service")
    assert service["spec"]["clusterIP"] == "None"
    statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
    containers = {
        container["name"]: container
        for container in statefulset["spec"]["template"]["spec"]["containers"]
    }
    assert containers["dind"]["securityContext"]["privileged"] is True
    env = {item["name"]: item.get("value") for item in containers["ministack"]["env"]}
    assert env["DOCKER_HOST"] == "unix:///var/run/docker.sock"
    # No `host` set: the chart names the Service in the release namespace.
    assert env["MINISTACK_HOST"] == "ministack.ministack.svc.cluster.local"
    mounts = {mount["name"]: mount["mountPath"] for mount in containers["ministack"]["volumeMounts"]}
    assert mounts["docker-sock"] == "/var/run"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_service_is_cluster_ip_or_headless():
    """Headless by default; the chart offers no routable type."""
    chart = CHARTS / "ministack"
    for settings, headless in (
        ((), True),
        (("--set", "service.type=LoadBalancer"), True),
        (("--set", "service.headless=false"), False),
    ):
        result = subprocess.run(
            [shutil.which("helm"), "template", "ministack", str(chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        documents = [document for document in yaml.safe_load_all(result.stdout) if document]
        service = next(document for document in documents if document["kind"] == "Service")
        assert ("clusterIP" in service["spec"]) is headless, settings
        assert "type" not in service["spec"], settings


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_can_create_and_label_its_namespace():
    """An opt-in Namespace object, so the privileged admission is a chart value."""
    chart = CHARTS / "ministack"

    def render(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "ministack",
                str(chart),
                "--namespace",
                "ministack",
                *settings,
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        return [document for document in yaml.safe_load_all(result.stdout) if document]

    assert not any(document["kind"] == "Namespace" for document in render())
    namespace = next(
        document
        for document in render("--set", "namespace.create=true")
        if document["kind"] == "Namespace"
    )
    assert namespace["metadata"]["name"] == "ministack"
    assert namespace["metadata"]["labels"]["pod-security.kubernetes.io/enforce"] == "privileged"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_apparmor_is_a_value():
    """The profile is opt-in: empty omits the field; the two values render."""
    chart = CHARTS / "ministack"

    def security_context(*settings):
        result = subprocess.run(
            [shutil.which("helm"), "template", "ministack", str(chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        statefulset = next(
            document
            for document in yaml.safe_load_all(result.stdout)
            if document and document["kind"] == "StatefulSet"
        )
        return statefulset["spec"]["template"]["spec"]["securityContext"]

    assert "appArmorProfile" not in security_context()
    assert security_context("--set", "appArmorProfile=RuntimeDefault")["appArmorProfile"] == {
        "type": "RuntimeDefault"
    }
    assert security_context("--set", "appArmorProfile=Unconfined")["appArmorProfile"] == {
        "type": "Unconfined"
    }
    assert "appArmorProfile" not in security_context("--set", "appArmorProfile=")


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_renders_the_escape_hatches():
    chart = CHARTS / "ministack"
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "ministack",
            str(chart),
            "--set",
            "image.pullPolicy=Always",
            "--set",
            "imagePullSecrets[0].name=regcred",
            "--set",
            "priorityClassName=high",
            "--set",
            "nodeSelector.disk=ssd",
            "--set",
            "extraEnv[0].name=USE_SSL",
            "--set-string",
            "extraEnv[0].value=1",
            "--set",
            "extraEnvFrom[0].configMapRef.name=extra",
            "--set",
            "networkPolicy.enabled=true",
            "--set-json",
            'networkPolicy.ingress=[{"from":[{"namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"emuplane"}},"podSelector":{"matchLabels":{"app.kubernetes.io/name":"gateway"}}}],"ports":[{"protocol":"TCP","port":4566}]}]',
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
    pod = statefulset["spec"]["template"]["spec"]
    assert pod["priorityClassName"] == "high"
    assert pod["nodeSelector"] == {"disk": "ssd"}
    assert pod["imagePullSecrets"] == [{"name": "regcred"}]
    container = next(item for item in pod["containers"] if item["name"] == "ministack")
    assert container["imagePullPolicy"] == "Always"
    assert {"configMapRef": {"name": "extra"}} in container["envFrom"]
    env = {item["name"]: item.get("value") for item in container["env"]}
    assert env["USE_SSL"] == "1"
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    peers = [peer for rule in policy["spec"]["ingress"] for peer in rule.get("from", [])]
    assert {
        "namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "emuplane"}},
        "podSelector": {"matchLabels": {"app.kubernetes.io/name": "gateway"}},
    } in peers


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_bootstrap_renders_the_escape_hatches():
    chart = CHARTS / "emuplane-bootstrap"
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "bootstrap",
            str(chart),
            "--set",
            "image.pullPolicy=Always",
            "--set",
            "imagePullSecrets[0].name=regcred",
            "--set",
            "priorityClassName=high",
            "--set",
            "nodeSelector.disk=ssd",
            "--set",
            "extraEnv[0].name=USE_SSL",
            "--set-string",
            "extraEnv[0].value=1",
            "--set",
            "extraEnvFrom[0].configMapRef.name=extra",
            "--set",
            "job.ttlSecondsAfterFinished=600",
            "--set",
            "appArmorProfile=Unconfined",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    job = next(document for document in documents if document["kind"] == "Job")
    assert job["spec"]["backoffLimit"] == 10
    assert job["spec"]["ttlSecondsAfterFinished"] == 600
    pod = job["spec"]["template"]["spec"]
    assert pod["priorityClassName"] == "high"
    assert pod["nodeSelector"] == {"disk": "ssd"}
    assert pod["imagePullSecrets"] == [{"name": "regcred"}]
    assert pod["securityContext"]["appArmorProfile"] == {"type": "Unconfined"}

    default = subprocess.run(
        [shutil.which("helm"), "template", "bootstrap", str(chart)],
        capture_output=True,
        text=True,
    )
    assert default.returncode == 0, default.stderr
    default_job = next(
        document
        for document in yaml.safe_load_all(default.stdout)
        if document and document["kind"] == "Job"
    )
    assert "appArmorProfile" not in default_job["spec"]["template"]["spec"]["securityContext"]
    container = next(item for item in pod["containers"] if item["name"] == "bootstrap")
    assert container["imagePullPolicy"] == "Always"
    assert {"configMapRef": {"name": "extra"}} in container["envFrom"]
    env = {item["name"]: item.get("value") for item in container["env"]}
    assert env["USE_SSL"] == "1"
    init = next(item for item in pod["initContainers"] if item["name"] == "wait-for-ministack")
    assert init["imagePullPolicy"] == "Always"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_component_creates_its_own_config_when_unshared():
    """Installed alone, a chart renders <release>-config/-secrets and mounts them."""
    for chart, kind, config, secret in (
        ("emuplane-bootstrap", "Job", "bootstrap-config", None),
        ("emuplane-gateway", "Deployment", "gateway-config", "gateway-secrets"),
        ("emuplane-web", "Deployment", "web-config", "web-secrets"),
    ):
        result = subprocess.run(
            [shutil.which("helm"), "template", chart.removeprefix("emuplane-"), str(CHARTS / chart)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        documents = [document for document in yaml.safe_load_all(result.stdout) if document]
        names = {(document["kind"], document["metadata"]["name"]) for document in documents}
        assert ("ConfigMap", config) in names, chart
        if secret:
            assert ("Secret", secret) in names, chart
        workload = next(document for document in documents if document["kind"] == kind)
        container = workload["spec"]["template"]["spec"]["containers"][-1]
        refs = container["envFrom"]
        assert {"configMapRef": {"name": config}} in refs, chart
        if secret:
            assert {"secretRef": {"name": secret}} in refs, chart


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_umbrella_mounts_one_shared_config():
    """With the names set by the umbrella, the subcharts create nothing of their own."""
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "emuplane",
            str(CHARTS / "emuplane"),
            "--namespace",
            "emuplane",
            "--set",
            "global.microservices.enabled=true",
            "--set",
            "global.backendUrl=http://ministack:4566",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    names = {(document["kind"], document["metadata"]["name"]) for document in documents}
    assert ("ConfigMap", "emuplane-config") in names
    assert ("Secret", "emuplane-secrets") in names
    for generated in ("gateway-config", "gateway-secrets", "web-config", "web-secrets", "bootstrap-config"):
        assert not any(name == generated for _, name in names), generated
    for name in ("emuplane-gateway", "emuplane-web"):
        deployment = next(
            document
            for document in documents
            if document["kind"] == "Deployment" and document["metadata"]["name"] == name
        )
        refs = deployment["spec"]["template"]["spec"]["containers"][-1]["envFrom"]
        assert {"configMapRef": {"name": "emuplane-config"}} in refs, name
        assert {"secretRef": {"name": "emuplane-secrets"}} in refs, name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_bootstrap_policy_reaches_the_emulator():
    """The Job egress is its allowed peers plus DNS, and nothing else."""
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "bootstrap",
            str(CHARTS / "emuplane-bootstrap"),
            "-f",
            str(INSTALLS / "bootstrap/helm/values.yaml"),
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    assert policy["spec"]["policyTypes"] == ["Ingress", "Egress"]
    peers = [peer for rule in policy["spec"]["egress"] for peer in rule.get("to", [])]
    assert {
        "namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "ministack"}},
        "podSelector": {
            "matchLabels": {
                "emuplane.io/role-emulator": "true",
                "app.kubernetes.io/part-of": "emuplane",
            }
        },
    } in peers
    assert policy["spec"]["egress"][-1]["ports"] == [
        {"protocol": "UDP", "port": 53},
        {"protocol": "TCP", "port": 53},
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_admitted_pods_carry_both_labels():
    """The NetworkPolicy peers select on the role + part-of, so every pod must carry both."""
    roles = {
        "emuplane-gateway": "gateway",
        "emuplane-bootstrap": "bootstrap",
        "emuplane-web": "console",
        "ministack": "emulator",
    }
    for chart, kind in (
        ("emuplane-gateway", "Deployment"),
        ("emuplane-bootstrap", "Job"),
        ("emuplane-web", "Deployment"),
        ("ministack", "StatefulSet"),
    ):
        result = subprocess.run(
            [shutil.which("helm"), "template", chart, str(CHARTS / chart)],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        documents = [document for document in yaml.safe_load_all(result.stdout) if document]
        document = next(document for document in documents if document["kind"] == kind)
        labels = document["spec"]["template"]["metadata"]["labels"]
        assert labels["app.kubernetes.io/name"] == chart.removeprefix("emuplane-")
        assert labels["app.kubernetes.io/part-of"] == "emuplane"
        assert labels[f"emuplane.io/role-{roles[chart]}"] == "true"
    full = (CHARTS / "emuplane/templates/emuplane.yaml.tpl").read_text()
    assert full.count("app.kubernetes.io/part-of: emuplane") >= 2
    assert 'emuplane.io/role-gateway: "true"' in full
    assert 'emuplane.io/role-console: "true"' in full


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_split_policies_cross_the_namespace():
    def render(chart, *settings):
        result = subprocess.run(
            [shutil.which("helm"), "template", chart, str(CHARTS / chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        return [document for document in yaml.safe_load_all(result.stdout) if document]

    documents = render(
        "ministack",
        "--set",
        "networkPolicy.enabled=true",
        "--set-json",
        'networkPolicy.ingress=[{"from":[{"namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"emuplane"}},"podSelector":{"matchLabels":{"emuplane.io/role-gateway":"true","app.kubernetes.io/part-of":"emuplane"}}}],"ports":[{"protocol":"TCP","port":4566}]}]',
    )
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    allowed = [
        rule
        for rule in policy["spec"]["ingress"]
        if any("namespaceSelector" in peer for peer in rule.get("from", []))
    ]
    assert len(allowed) == 1
    peer = allowed[0]["from"][0]
    assert peer["namespaceSelector"]["matchLabels"]["kubernetes.io/metadata.name"] == "emuplane"
    assert peer["podSelector"]["matchLabels"] == {
        "emuplane.io/role-gateway": "true",
        "app.kubernetes.io/part-of": "emuplane",
    }
    assert allowed[0]["ports"] == [{"protocol": "TCP", "port": 4566}]

    documents = render(
        "emuplane-gateway",
        "--set",
        "networkPolicy.enabled=true",
        "--set-json",
        'networkPolicy.egress=[{"to":[{"namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"ministack"}},"podSelector":{"matchLabels":{"emuplane.io/role-emulator":"true","app.kubernetes.io/part-of":"emuplane"}}}],"ports":[{"protocol":"TCP","port":4566}]}]',
    )
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    peer = policy["spec"]["egress"][0]["to"][0]
    assert peer["namespaceSelector"]["matchLabels"]["kubernetes.io/metadata.name"] == "ministack"
    assert peer["podSelector"]["matchLabels"] == {
        "emuplane.io/role-emulator": "true",
        "app.kubernetes.io/part-of": "emuplane",
    }


def test_the_umbrella_does_not_bundle_the_emulator():
    """One Helm release is one namespace, so the emulator is its own chart and release."""
    chart = _load(CHARTS / "emuplane/Chart.yaml")
    names = {dep["name"] for dep in chart["dependencies"]}
    assert names == {"emuplane-bootstrap", "emuplane-gateway", "emuplane-web"}
    values = _load(CHARTS / "emuplane/values.yaml")
    assert "emulator-ministack" not in values
    assert "emulator" not in values["global"]

    split = _load(INSTALLS / "ministack/helm/values.yaml")
    peers = [peer for rule in split["networkPolicy"]["ingress"] for peer in rule["from"]]
    assert all(
        peer["namespaceSelector"]["matchLabels"] == {"kubernetes.io/metadata.name": "emuplane"}
        for peer in peers
    )


def test_the_umbrella_has_one_emulator_address_for_every_component():
    """`global.backendUrl` reaches the store, the wait loops and the bootstrap job."""
    values = _load(CHARTS / "emuplane/values.yaml")
    assert values["global"]["backendUrl"] == ""
    assert values["emuplane-bootstrap"]["backendUrl"] == ""
    shared = (CHARTS / "emuplane/templates/shared.yaml.tpl").read_text()
    assert 'include "emuplane.backendUrl"' in shared
    full = (CHARTS / "emuplane/templates/emuplane.yaml.tpl").read_text()
    assert 'include "emuplane.app.backendUrl"' in full
    gateway = (CHARTS / "emuplane-gateway/templates/gateway.yaml.tpl").read_text()
    assert 'include "emuplane-gateway.backendUrl"' in gateway
    bootstrap = (CHARTS / "emuplane-bootstrap/templates/job.yaml.tpl").read_text()
    assert 'include "emuplane-bootstrap.backendUrl"' in bootstrap
    for path in (
        CHARTS / "emuplane/templates/emuplane.yaml.tpl",
        CHARTS / "emuplane-gateway/templates/gateway.yaml.tpl",
        CHARTS / "emuplane-bootstrap/templates/job.yaml.tpl",
    ):
        assert "http://ministack:4566/_ministack/health" not in path.read_text(), path


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_umbrella_derives_its_addresses_and_has_one_config_pair():
    """Bundled addresses are derived, external ones are required, and the pair is shared."""
    chart = CHARTS / "emuplane"

    def render(*settings):
        result = subprocess.run(
            [shutil.which("helm"), "template", "e", str(chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        return [document for document in yaml.safe_load_all(result.stdout) if document]

    def env(deployment):
        return {
            item["name"]: item.get("value")
            for item in deployment["spec"]["template"]["spec"]["containers"][0]["env"]
        }

    bundled = render("--set", "global.backendUrl=http://ministack:4566")
    full = next(document for document in bundled if document["kind"] == "Deployment")
    assert env(full)["EP_STORE_URL"] == "http://ministack:4566"
    # Empty names render <release>-config / <release>-secrets (release `e`).
    assert [d["metadata"]["name"] for d in bundled if d["kind"] == "ConfigMap"] == [
        "e-config"
    ]
    assert [d["metadata"]["name"] for d in bundled if d["kind"] == "Secret"] == [
        "e-secrets"
    ]

    split = render("--set", "global.microservices.enabled=true", "--set", "global.backendUrl=http://ministack:4566")
    web = next(
        document
        for document in split
        if document["kind"] == "Deployment" and document["metadata"]["name"] == "emuplane-web"
    )
    assert env(web)["EP_CLIENT_URL"] == "http://emuplane-gateway:4571"
    assert len([d for d in split if d["kind"] == "ConfigMap"]) == 1
    assert len([d for d in split if d["kind"] == "Secret"]) == 1

    # `global` sets the pair for every component; a component's own value wins.
    named = render(
        "--set",
        "global.backendUrl=http://ministack:4566",
        "--set",
        "global.microservices.enabled=true",
        "--set",
        "global.configMapName=shared",
        "--set",
        "global.secretName=shared-secret",
        "--set",
        "emuplane-gateway.configMapName=gateway-only",
    )
    configs = {d["metadata"]["name"] for d in named if d["kind"] == "ConfigMap"}
    assert configs == {"shared"}
    gateway = next(
        document
        for document in named
        if document["kind"] == "Deployment" and document["metadata"]["name"] == "emuplane-gateway"
    )
    refs = gateway["spec"]["template"]["spec"]["containers"][-1]["envFrom"]
    assert {"configMapRef": {"name": "gateway-only"}} in refs

    external = render(
        "--set",
        "global.backendUrl=http://emu.example:4566",
    )
    full = next(document for document in external if document["kind"] == "Deployment")
    assert env(full)["EP_STORE_URL"] == "http://emu.example:4566"

    missing = subprocess.run(
        [shutil.which("helm"), "template", "e", str(chart)],
        capture_output=True,
        text=True,
    )
    assert missing.returncode != 0
    assert "global.backendUrl" in missing.stderr


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_component_value_overrides_the_global_default():
    """`global` supplies the default; a non-empty component value wins."""
    chart = CHARTS / "emuplane"

    def gateway(*settings):
        result = subprocess.run(
            [shutil.which("helm"), "template", "e", str(chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        document = next(
            item
            for item in yaml.safe_load_all(result.stdout)
            if item and item["kind"] == "Deployment" and item["metadata"]["name"] == "emuplane-gateway"
        )
        pod = document["spec"]["template"]["spec"]
        env = {item["name"]: item.get("value") for item in pod["containers"][0]["env"]}
        return pod["securityContext"].get("appArmorProfile"), env["EP_STORE_URL"]

    common = (
        "--set",
        "global.microservices.enabled=true",
        "--set",
        "global.appArmorProfile=RuntimeDefault",
        "--set",
        "global.backendUrl=http://global:4566",
    )
    assert gateway(*common) == ({"type": "RuntimeDefault"}, "http://global:4566")

    overridden = common + (
        "--set",
        "emuplane-gateway.appArmorProfile=Unconfined",
        "--set",
        "emuplane-gateway.backendUrl=http://component:4566",
    )
    assert gateway(*overridden) == ({"type": "Unconfined"}, "http://component:4566")


def test_ministack_is_immune_to_the_gateway_service_links():
    """Kubernetes injects GATEWAY_PORT from the `gateway` Service; the emulator reads it."""
    sources = [
        CHARTS / "ministack/templates/statefulset.yaml.tpl",
    ]
    for path in sources:
        text = path.read_text(encoding="utf-8")
        assert "enableServiceLinks: false" in text, path
        assert "name: GATEWAY_PORT" in text, path


def test_the_chart_does_not_choose_its_namespace():
    """Helm installs into the release namespace; a chart that creates one strands it in `default`."""
    chart = CHARTS / "emuplane"
    values = _load(chart / "values.yaml")
    assert "namespace" not in values
    assert "createNamespace" not in values
    assert not (chart / "templates/namespace.yaml.tpl").exists()


def test_the_chart_conditions_the_role_images_on_the_one_switch():
    chart = _load(CHARTS / "emuplane/Chart.yaml")
    conditions = {dep["name"]: dep.get("condition") for dep in chart["dependencies"]}
    assert conditions["emuplane-gateway"] == "global.microservices.enabled"
    assert conditions["emuplane-web"] == "global.microservices.enabled"
    assert conditions["emuplane-bootstrap"] is None
    assert "ministack" not in conditions
    values = _load(CHARTS / "emuplane/values.yaml")
    assert values["global"]["backendUrl"] == ""


def test_every_chart_carries_a_timezone():
    """One IANA default, and every rendered workload actually exports TZ."""
    for name in ("emuplane", "ministack", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web"):
        values = _load(CHARTS / name / "values.yaml")
        timezone = values["global"]["timezone"] if name == "emuplane" else values["timezone"]
        assert timezone == "Africa/Nairobi", name
    for name in ("emuplane", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web"):
        templates = "".join(
            path.read_text(encoding="utf-8")
            for path in (CHARTS / name / "templates").glob("*.tpl")
        )
        assert "TZ:" in templates, name
    assert "name: TZ" in (CHARTS / "ministack/templates/statefulset.yaml.tpl").read_text(
        encoding="utf-8"
    )


def test_every_chart_carries_the_publisher_metadata():
    """Artifact Hub reads these; every chart names the same publisher and icon."""
    for name in ("emuplane", "ministack", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web"):
        chart = _load(CHARTS / name / "Chart.yaml")
        assert chart["home"] == "https://mathewmusango.github.io/emuplane/", name
        assert chart["icon"] == "https://mathewmusango.github.io/emuplane/img/mark.png", name
        assert chart["maintainers"] == [
            {"name": "Mathew Musango", "url": "https://mathewmusango.github.io/my-portfolio/"}
        ], name
        links = chart["annotations"]["artifacthub.io/links"]
        for link in ("documentation", "source", "support"):
            assert f"- name: {link}" in links, name


def test_every_chart_shares_the_search_keywords():
    """One searchable set, plus each chart's own facet."""
    shared = {"aws", "emulator", "mock", "testing", "local-development", "kubernetes"}
    for name in ("emuplane", "ministack", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web"):
        keywords = set(_load(CHARTS / name / "Chart.yaml")["keywords"])
        assert shared <= keywords, name
        assert keywords - shared, f"{name} has no specific keyword"


def test_every_chart_is_named_for_the_repository():
    """A chart published to a shared index cannot be called `web` or `full`."""
    for directory in sorted((CHARTS).iterdir()):
        if not directory.is_dir():
            continue
        chart = _load(directory / "Chart.yaml")
        assert chart["name"] == directory.name, directory


def test_the_umbrella_wires_the_sibling_charts_by_file_url():
    """The component charts live once, as siblings; the umbrella vendors them at build time."""
    chart = _load(CHARTS / "emuplane/Chart.yaml")
    for dep in chart["dependencies"]:
        assert dep["repository"] == f"file://../{dep['name']}", dep
        assert dep.get("alias") in {None, "emulator-ministack"}, dep
        sibling = CHARTS / dep["name"] / "Chart.yaml"
        assert _load(sibling)["version"] == dep["version"], dep


def test_every_chart_moves_with_the_release():
    """One version for all five charts, so a published set is internally consistent."""
    versions = json.loads((ROOT / "site" / "versions.json").read_text(encoding="utf-8"))
    for directory in sorted((CHARTS).iterdir()):
        if not directory.is_dir():
            continue
        chart = _load(directory / "Chart.yaml")
        assert chart["version"] == versions[0], directory


def test_the_published_chart_set_is_consistent():
    result = subprocess.run(
        [sys.executable, str(ROOT / "scripts" / "release" / "charts.py"), "--check"],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_every_chart_lints_with_its_values_schema():
    """`helm lint` validates the default values against the schema the chart now ships."""
    for name in ("emuplane", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web", "ministack"):
        settings = (
            ("--set", "global.backendUrl=http://ministack:4566")
            if name == "emuplane"
            else ()
        )
        result = subprocess.run(
            [shutil.which("helm"), "lint", str(CHARTS / name), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr


def test_every_published_chart_has_a_readme():
    """Artifact Hub shows the chart's README on its package page, so the package must carry one."""
    for name in ("emuplane", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web", "ministack"):
        readme = (CHARTS / name / "README.md").read_text(encoding="utf-8")
        assert readme, name
        assert "helm install" in readme, name
        assert f"oci://ghcr.io/mathewmusango/charts/{name}" in readme, name


def test_the_release_pushes_the_charts_to_the_oci_registry():
    """The tag publishes the charts as OCI artifacts, which is the primary install path."""
    workflow = _load(ROOT / ".github" / "workflows" / "release.yml")
    assert workflow["jobs"]["charts"]["permissions"]["packages"] == "write"
    assert workflow["jobs"]["charts"]["permissions"]["id-token"] == "write"
    text = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert "oci://ghcr.io/${{ github.repository_owner }}/charts" in text
    assert "helm push" in text
    # Artifact Hub reads a cosign signature on the OCI chart the same way it reads a .prov.
    assert "cosign sign --yes" in text
    assert "ghcr.io/${GITHUB_REPOSITORY_OWNER}/charts/" in text


def test_the_artifact_hub_claim_names_the_repository():
    text = (CHARTS / "artifacthub-repo.yml").read_text(encoding="utf-8")
    assert "repositoryID: a87590ff-0b55-4226-a111-bb1ba0f2d122" in text
    assert "name: mathewmusango" in text


def test_a_chart_that_waits_for_ministack_may_reach_it():
    """The gateway and the bootstrap Job poll the emulator, so their egress policy has to allow it."""
    installs = {
        "emuplane": CHARTS / "emuplane/values.yaml",
        "emuplane-bootstrap": INSTALLS / "bootstrap/helm/values.yaml",
        "emuplane-web": INSTALLS / "emuplane/helm/values.yaml",
        "emuplane-gateway": INSTALLS / "gateway/helm/values.yaml",
    }
    charts = {policy.parent for policy in (CHARTS).rglob("*networkpolicy.yaml.tpl")}
    assert charts, "no NetworkPolicy template found"
    for directory in sorted(charts):
        waits = any(
            "wait-for-ministack" in sibling.read_text(encoding="utf-8")
            for sibling in directory.glob("*.tpl")
        )
        if not waits:
            continue
        # One policy per chart, whose rules may be values; the install values
        # therefore count as a source too.
        sources = [policy.read_text(encoding="utf-8") for policy in directory.glob("*networkpolicy.yaml.tpl")]
        install = installs.get(directory.parent.name)
        if install and install.is_file():
            sources.append(install.read_text(encoding="utf-8"))
        assert any(
            ("name: ministack" in text or "emuplane.io/role-emulator" in text)
            and "port: 4566" in text
            for text in sources
        ), f"{directory} waits for MiniStack but no policy allows it"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_every_wait_loop_logs_and_compiles():
    """`wait-for-ministack` says what it is doing, and the rendered script is valid Python."""
    seen = 0
    for chart in ("emuplane", "emuplane-bootstrap", "emuplane-gateway", "emuplane-web"):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                chart,
                str(CHARTS / chart),
                *(("--set", "global.backendUrl=http://ministack:4566") if chart == "emuplane" else ()),
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, chart + result.stderr
        for document in yaml.safe_load_all(result.stdout):
            if not document or document["kind"] not in {"Job", "Deployment"}:
                continue
            pod = document["spec"]["template"]["spec"]
            for container in pod.get("initContainers", []):
                if not container["name"].startswith("wait-for-"):
                    continue
                script = container["command"][-1]
                compile(script, "wait-for-ministack", "exec")
                assert "flush=True" in script, chart
                seen += 1
    assert seen >= 2


def test_every_workload_pins_apparmor():
    """A pod that names its seccomp profile names its AppArmor profile too."""
    for path in _paths():
        if path.suffix not in {".yaml", ".tpl"}:
            continue
        text = path.read_text(encoding="utf-8")
        if "seccompProfile" not in text:
            continue
        assert "appArmorProfile" in text, path


def test_each_namespace_gets_the_admission_it_needs():
    """The control plane holds at baseline; the dind namespace is privileged."""
    def admission(path):
        labels = _load(path)["spec"]["syncPolicy"]["managedNamespaceMetadata"]["labels"]
        return labels["pod-security.kubernetes.io/enforce"]

    assert admission(INSTALLS / "emuplane/argo-cd/application.yaml") == "baseline"
    assert admission(INSTALLS / "ministack/argo-cd/application.yaml") == "privileged"
    values = _load(CHARTS / "ministack/values.yaml")
    assert values["namespace"]["podSecurityEnforce"] == "privileged"


def test_the_umbrella_has_one_policy_source():
    """`global.networkPolicy` is the only rule set; the components carry none."""
    values = _load(CHARTS / "emuplane/values.yaml")
    policy = values["global"]["networkPolicy"]
    assert policy["enabled"] is False
    assert policy["provider"] == "default"
    assert policy["policyTypes"] == ["Ingress", "Egress"]
    assert policy["egress"]
    for name in ("emuplane", "emuplane-gateway", "emuplane-bootstrap", "emuplane-web"):
        assert "networkPolicy" not in values[name], name
    template = (CHARTS / "emuplane/templates/emuplane-networkpolicy.yaml.tpl").read_text(
        encoding="utf-8"
    )
    assert "$global.networkPolicy" in template
    for chart in ("emuplane-gateway", "emuplane-web", "emuplane-bootstrap"):
        policy = (CHARTS / chart / "templates/networkpolicy.yaml.tpl").read_text(
            encoding="utf-8"
        )
        assert 'hasKey $global "networkPolicy"' in policy, chart


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_one_global_policy_renders_once_per_workload():
    """Every control workload is selected by its own pod selector, from one rule set."""

    def documents(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "emuplane",
                str(CHARTS / "emuplane"),
                "--namespace",
                "emuplane",
                "--set",
                "global.networkPolicy.enabled=true",
                "--set",
                "global.backendUrl=http://ministack:4566",
                *settings,
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, result.stderr
        return [document for document in yaml.safe_load_all(result.stdout) if document]

    rules = [{"ports": [{"protocol": "TCP", "port": 4570}, {"protocol": "TCP", "port": 4571}]}]
    split = documents("--set", "global.microservices.enabled=true")
    names = {
        document["metadata"]["name"]
        for document in split
        if document["kind"] == "NetworkPolicy"
    }
    assert names == {"emuplane-gateway", "emuplane-web", "emuplane-bootstrap"}
    for document in split:
        if document["kind"] != "NetworkPolicy":
            continue
        assert document["spec"]["ingress"] == rules
        assert document["spec"]["egress"][0]["ports"] == [{"protocol": "TCP", "port": 4566}]
    # The all-in-one pod is the same rule set, selected on its own role.
    full = next(
        document
        for document in documents()
        if document["kind"] == "NetworkPolicy" and document["metadata"]["name"] == "emuplane"
    )
    assert full["spec"]["podSelector"]["matchLabels"]["emuplane.io/role-gateway"] == "true"


def test_the_console_reaches_the_emulator_only_through_the_gateway():
    """The web is a client: it waits for the gateway, and MiniStack does not admit it."""
    chart = CHARTS / "emuplane-web"
    templates = "".join(
        path.read_text(encoding="utf-8") for path in chart.rglob("*.tpl")
    )
    assert 'socket.create_connection(("emuplane-gateway", 4571)' in templates
    assert "wait-for-ministack" not in templates
    assert "ministack" not in (chart / "templates/networkpolicy.yaml.tpl").read_text()
    ingress = _load(INSTALLS / "ministack/helm/values.yaml")["networkPolicy"]["ingress"]
    peers = [peer for rule in ingress for peer in rule.get("from", [])]
    assert [peer["podSelector"]["matchLabels"] for peer in peers] == [
        {"emuplane.io/role-gateway": "true", "app.kubernetes.io/part-of": "emuplane"},
        {"emuplane.io/role-bootstrap": "true", "app.kubernetes.io/part-of": "emuplane"},
    ]
    assert len(peers) == 2, "role-gateway covers the gateway and the full image; bootstrap is the other"
