"""Committed Kubernetes config is generic, and the two published charts agree.

A cluster-specific override belongs in a gitignored file (see `.gitignore`), so the
files in `charts/` and `install/kubernetes/` must be importable by someone else.

`charts/` holds exactly two charts: `emuplane`, which renders the microservices shape
only (the bootstrap Job, the gateway and the console from one release plus one shared
ConfigMap/Secret), and `ministack`, the emulator in its own chart and namespace. The
umbrella needs `global.backend.host` and has no chart
dependencies, no component charts and no shape switch. The render invariants pin the
defects the first live run found: a control whose store defaults to its own gateway
instead of the emulator, and a console that reaches the emulator directly.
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
UMBRELLA = CHARTS / "emuplane"
MINISTACK = CHARTS / "ministack"
BACKEND = ("--set", "global.backend.host=ministack:4566")


def _paths():
    for base in (CHARTS, INSTALLS):
        yield from sorted(base.rglob("*"))


def _charts() -> list[Path]:
    """The chart directories: `charts/` holds exactly one directory per published chart."""
    return sorted(
        path
        for path in CHARTS.iterdir()
        if path.is_dir() and (path / "Chart.yaml").is_file() and (path / "values.yaml").is_file()
    )


def _load(path: Path) -> dict:
    return yaml.safe_load(path.read_text(encoding="utf-8"))


def _helm_template(chart: Path, release: str, *settings: str) -> list[dict]:
    result = subprocess.run(
        [shutil.which("helm"), "template", release, str(chart), *settings],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, f"{chart.name}: {result.stderr}"
    return [document for document in yaml.safe_load_all(result.stdout) if document]


def _umbrella(*settings: str) -> list[dict]:
    """Render the control-plane chart; the emulator's Service address is required."""
    return _helm_template(UMBRELLA, "emuplane", *BACKEND, *settings)


def _umbrella_error(*settings: str) -> str:
    """Render the control-plane chart expecting a values validation failure."""
    result = subprocess.run(
        [shutil.which("helm"), "template", "emuplane", str(UMBRELLA), *BACKEND, *settings],
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0, "expected helm template to fail"
    return result.stderr


def _deployment(documents: list[dict], name: str) -> dict:
    return next(
        document
        for document in documents
        if document["kind"] == "Deployment" and document["metadata"]["name"] == name
    )


def _env(document: dict) -> dict:
    return {
        item["name"]: item.get("value")
        for item in document["spec"]["template"]["spec"]["containers"][0]["env"]
    }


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


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_chart_renders_the_control_workloads():
    """The chart always renders the console, the gateway, the bootstrap Job, and the token Job."""
    documents = _umbrella()
    deployments = {
        document["metadata"]["name"]
        for document in documents
        if document["kind"] == "Deployment"
    }
    assert deployments == {"emuplane-web", "emuplane-gateway"}
    jobs = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "Job"
    }
    bootstrap = next(name for name in jobs if name.startswith("emuplane-bootstrap-"))
    assert jobs[bootstrap]["metadata"]["annotations"]["argocd.argoproj.io/sync-wave"] == "1"
    token = next(name for name in jobs if name.startswith("emuplane-tokens-"))
    assert jobs[token]["metadata"]["annotations"]["argocd.argoproj.io/sync-wave"] == "1"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_gateway_signs_its_store_at_the_emulator():
    """`127.0.0.1:4571` is the control's own gateway; the store lives in MiniStack."""
    documents = _umbrella()
    config = next(document for document in documents if document["kind"] == "ConfigMap")
    assert config["data"]["EP_STORE_URL"] == "http://ministack:4566"
    gateway = _deployment(documents, "emuplane-gateway")
    refs = gateway["spec"]["template"]["spec"]["containers"][-1]["envFrom"]
    assert {"configMapRef": {"name": "emuplane-config"}} in refs
    assert any(
        container["name"] == "wait-for-ministack"
        for container in gateway["spec"]["template"]["spec"]["initContainers"]
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_console_reaches_the_emulator_only_through_the_gateway():
    """The console's own route to MiniStack is the gateway; its store URL is unset."""
    documents = _umbrella()
    web = _deployment(documents, "emuplane-web")
    env = _env(web)
    assert env["EP_CLIENT_URL"] == "http://emuplane-gateway:4571"
    assert env["EP_BACKEND_URL"] == ""
    assert env["EP_STORE_URL"] == ""
    inits = [c["name"] for c in web["spec"]["template"]["spec"]["initContainers"]]
    assert "wait-for-store" not in inits
    assert "wait-for-gateway" in inits
    documents = _umbrella("--set", "global.networkPolicy.enabled=true")
    policy = next(
        document
        for document in documents
        if document["kind"] == "NetworkPolicy"
        and document["metadata"]["name"] == "emuplane-web"
    )
    ports = {
        port.get("port")
        for rule in policy["spec"].get("egress", [])
        for port in rule.get("ports", [])
    }
    assert 4566 not in ports, "the console must not have a route to the emulator"


def test_the_chart_has_no_shape_switch_and_exposes_nothing_by_default():
    """The microservices shape is unconditional, and exposure is opt-in."""
    values = _load(UMBRELLA / "values.yaml")
    assert "microservices" not in values["global"], "the shape switch is gone"
    for block in ("web", "gateway", "bootstrap"):
        assert block in values, block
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
    assert "ignoreDifferences" not in spec
    control_values = yaml.safe_load(spec["source"]["helm"]["values"])
    assert "emulator" not in control_values["global"]
    assert "microservices" not in control_values["global"]
    assert control_values["global"]["backend"]["host"] == (
        "ministack.ministack.svc.cluster.local:4566"
    )
    assert control_values["global"]["networkPolicy"]["enabled"] is True

    emulator = _load(INSTALLS / "ministack/argo-cd/application.yaml")
    assert emulator["metadata"]["name"] == "ministack"
    es = emulator["spec"]
    assert es["destination"]["namespace"] == "ministack"
    emulator_values = yaml.safe_load(es["source"]["helm"]["values"])
    assert emulator_values["ministack"]["dind"]["enabled"] is True
    assert emulator_values["ministack"]["service"]["headless"] is True
    assert "host" not in emulator_values
    assert emulator_values["ministack"]["networkPolicy"]["enabled"] is True
    ingress = emulator_values["ministack"]["networkPolicy"]["ingress"]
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
    assert values["ministack"]["dind"]["enabled"] is True
    assert values["ministack"]["service"]["headless"] is True
    assert values["ministack"]["networkPolicy"]["enabled"] is True
    assert spec["syncPolicy"]["managedNamespaceMetadata"]["labels"] == {
        "pod-security.kubernetes.io/enforce": "privileged"
    }


def test_the_argo_installs_pin_the_release_the_site_serves():
    """A tag, not `main`: an install file applies the release it ships with."""
    version = json.loads((ROOT / "site" / "versions.json").read_text(encoding="utf-8"))[0]
    for path in (
        INSTALLS / "emuplane/argo-cd/application.yaml",
        INSTALLS / "ministack/argo-cd/application.yaml",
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
    values = yaml.safe_load(application["spec"]["source"]["helm"]["values"])
    assert _load(INSTALLS / "emuplane/helm/values.yaml") == values
    # The retired component keys are gone from the install, so nothing can re-enable them.
    for name in ("emuplane-bootstrap", "emuplane-gateway", "emuplane-web", "emuplane", "microservices"):
        assert name not in values, f"{name} carries its own values again"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_bootstrap_job_name_changes_with_the_release():
    """A new image tag is a new Job, so the first-setup runs again; a re-sync does not."""

    def name(*settings):
        job = next(
            document
            for document in _umbrella(*settings)
            if document["kind"] == "Job"
        )
        assert job["metadata"]["annotations"]["argocd.argoproj.io/sync-wave"] == "1"
        return job["metadata"]["name"]

    first = name()
    assert first.startswith("emuplane-bootstrap-")
    assert name() == first, "an unchanged re-sync must not create a second Job"
    assert name("--set", "bootstrap.image.tag=0.0.0-bootstrap") != first
    # The shared config shapes the first setup too, so a config change is a new Job.
    assert name("--set", "global.mail.host=smtp.example.com") != first


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_exposure_none_leaves_both_services_cluster_ip():
    """The default exposure publishes nothing; only `loadBalancer` changes the Service type."""
    documents = _umbrella()
    for name in ("emuplane-web", "emuplane-gateway"):
        service = next(
            document
            for document in documents
            if document["kind"] == "Service" and document["metadata"]["name"] == name
        )
        assert service["spec"]["type"] == "ClusterIP", name
        assert "externalTrafficPolicy" not in service["spec"], name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_load_balancer_service_can_keep_the_client_ip():
    """`externalTrafficPolicy` is only valid on a LoadBalancer; the default stays `Cluster`."""

    def service(*settings):
        documents = _umbrella("--set", "exposure.type=loadBalancer", *settings)
        return next(
            document
            for document in documents
            if document["kind"] == "Service" and document["metadata"]["name"] == "emuplane-gateway"
        )

    assert service()["spec"]["type"] == "LoadBalancer"
    assert service()["spec"]["externalTrafficPolicy"] == "Cluster"
    assert (
        service("--set", "gateway.service.externalTrafficPolicy=Local")["spec"][
            "externalTrafficPolicy"
        ]
        == "Local"
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_auth_is_on_whatever_the_exposure():
    """The gateway verifies SigV4 and the emulator authenticates regardless of exposure type."""
    for settings in (
        (),
        ("--set", "exposure.type=loadBalancer"),
        (
            "--set",
            "exposure.type=gateway",
            "--set",
            "exposure.host=emuplane.example.com",
            "--set",
            "exposure.gateway.create=true",
        ),
    ):
        documents = _umbrella(*settings)
        config = next(document for document in documents if document["kind"] == "ConfigMap")
        assert config["data"]["EP_GATEWAY_AUTH"] == "on", settings

    statefulset = next(
        document
        for document in _helm_template(MINISTACK, "ministack", "--namespace", "ministack")
        if document["kind"] == "StatefulSet"
    )
    container = next(
        item
        for item in statefulset["spec"]["template"]["spec"]["containers"]
        if item["name"] == "ministack"
    )
    env = {item["name"]: item.get("value") for item in container["env"]}
    assert env["AUTH"] == "true"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_created_gateway_takes_allowed_routes_on_every_listener():
    """A private Gateway admits routes by `allowedRoutes`; the chart puts it on each listener."""

    def listeners(*settings):
        documents = _umbrella(
            "--set",
            "exposure.type=gateway",
            "--set",
            "exposure.host=emuplane.example.com",
            "--set",
            "exposure.gateway.create=true",
            "--set",
            "exposure.gateway.allowedRoutes.namespaces.from=All",
            *settings,
        )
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
def test_ministack_can_expose_its_service_on_a_gateway():
    """The emulator keeps its own exposure block, so a second cluster can front it."""
    documents = _helm_template(
        MINISTACK,
        "emulator",
        "--namespace",
        "ministack",
        "--set",
        "exposure.type=gateway",
        "--set",
        "exposure.host=ministack.example.com",
        "--set",
        "exposure.gateway.create=true",
    )
    assert any(document["kind"] == "Gateway" for document in documents)
    rendered = next(
        document
        for document in documents
        if document["kind"] == "HTTPRoute" and document["metadata"]["name"] == "emulator-api"
    )
    assert rendered["spec"]["hostnames"] == [
        "ministack.example.com",
        "*.ministack.example.com",
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_ingress_exposure_routes_one_host_and_tls():
    """The emulator chart carries the same four exposure types as the control chart."""
    documents = _helm_template(
        MINISTACK,
        "emulator",
        "--namespace",
        "ministack",
        "--set",
        "exposure.type=ingress",
        "--set",
        "exposure.host=ministack.example.com",
        "--set",
        "exposure.pathPrefix=/ministack",
        "--set",
        "exposure.ingress.className=nginx",
        "--set",
        "exposure.tls.enabled=true",
        "--set",
        "exposure.tls.secretName=emulator-tls",
    )
    service = next(
        document
        for document in documents
        if document["kind"] == "Service" and document["metadata"]["name"] == "emulator-api"
    )
    assert service["spec"]["type"] == "ClusterIP"
    ingress = next(document for document in documents if document["kind"] == "Ingress")
    assert ingress["spec"]["ingressClassName"] == "nginx"
    assert ingress["spec"]["rules"] == [
        {
            "host": "ministack.example.com",
            "http": {
                "paths": [
                    {
                        "path": "/ministack",
                        "pathType": "Prefix",
                        "backend": {
                            "service": {"name": "emulator-api", "port": {"number": 4566}}
                        },
                    }
                ]
            },
        },
        {
            "host": "*.ministack.example.com",
            "http": {
                "paths": [
                    {
                        "path": "/ministack",
                        "pathType": "Prefix",
                        "backend": {
                            "service": {"name": "emulator-api", "port": {"number": 4566}}
                        },
                    }
                ]
            },
        },
    ]
    assert ingress["spec"]["tls"] == [
        {
            "hosts": ["ministack.example.com", "*.ministack.example.com"],
            "secretName": "emulator-tls",
        }
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_cilium_policy_ships_the_same_defaults():
    """`provider: cilium` ships the control peers and DNS, not an empty block."""
    documents = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace",
        "ministack",
        "--set",
        "ministack.networkPolicy.enabled=true",
        "--set",
        "ministack.networkPolicy.provider=cilium",
    )
    policy = next(document for document in documents if document["kind"] == "CiliumNetworkPolicy")
    assert len(policy["spec"]["ingress"]) == 2
    assert {
        "toPorts": [
            {
                "ports": [{"port": "53", "protocol": "UDP"}, {"port": "53", "protocol": "TCP"}],
                "rules": {"dns": [{"matchPattern": "*"}]},
            }
        ]
    } in policy["spec"]["egress"]
    labels = [
        peer["matchLabels"]
        for rule in policy["spec"]["ingress"]
        for peer in rule["fromEndpoints"]
    ]
    assert labels == [
        {"k8s:app.kubernetes.io/part-of": "emuplane", "k8s:emuplane.io/role-gateway": "true"},
        {"k8s:app.kubernetes.io/part-of": "emuplane", "k8s:emuplane.io/role-bootstrap": "true"},
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_dind_registry_preset_under_cilium():
    """The dind sidecar gets a toFQDNs registry rule only when Cilium enforces policy."""
    documents = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace", "ministack",
        "--set", "ministack.networkPolicy.enabled=true",
        "--set", "ministack.networkPolicy.provider=cilium",
        "--set", "ministack.dind.enabled=true",
    )
    policy = next(document for document in documents if document["kind"] == "CiliumNetworkPolicy")
    registry_rule = next(rule for rule in policy["spec"]["egress"] if rule.get("toFQDNs"))
    names = {entry["matchName"] for entry in registry_rule["toFQDNs"]}
    assert {"registry-1.docker.io", "ghcr.io", "quay.io"} <= names
    assert registry_rule["toPorts"] == [{"ports": [{"port": "443", "protocol": "TCP"}]}]

    no_dind = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace", "ministack",
        "--set", "ministack.networkPolicy.enabled=true",
        "--set", "ministack.networkPolicy.provider=cilium",
    )
    plain = next(document for document in no_dind if document["kind"] == "CiliumNetworkPolicy")
    assert not any(rule.get("toFQDNs") for rule in plain["spec"]["egress"])

    custom = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace", "ministack",
        "--set", "ministack.networkPolicy.enabled=true",
        "--set", "ministack.networkPolicy.provider=cilium",
        "--set", "ministack.dind.enabled=true",
        "--set-json", 'ministack.dind.registryFQDNs=["registry.example.com"]',
    )
    custom_policy = next(d for d in custom if d["kind"] == "CiliumNetworkPolicy")
    custom_rule = next(rule for rule in custom_policy["spec"]["egress"] if rule.get("toFQDNs"))
    assert custom_rule["toFQDNs"] == [{"matchName": "registry.example.com"}]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_emulator_install_carries_the_cilium_shape():
    """The split install admits the gateway and bootstrap in both policy shapes."""
    values = _load(INSTALLS / "ministack/helm/values.yaml")
    cilium = values["ministack"]["networkPolicy"]["cilium"]
    labels = [peer["matchLabels"] for rule in cilium["ingress"] for peer in rule["fromEndpoints"]]
    assert labels == [
        {
            "k8s:io.kubernetes.pod.namespace": "emuplane",
            "k8s:app.kubernetes.io/part-of": "emuplane",
            "k8s:emuplane.io/role-gateway": "true",
        },
        {
            "k8s:io.kubernetes.pod.namespace": "emuplane",
            "k8s:app.kubernetes.io/part-of": "emuplane",
            "k8s:emuplane.io/role-bootstrap": "true",
        },
    ]
    assert any(
        rule.get("toPorts") == [{"ports": [{"port": "443", "protocol": "TCP"}]}]
        for rule in cilium["egress"]
    ), "the install does not let dind pull images"

    documents = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace",
        "ministack",
        "-f",
        str(INSTALLS / "ministack/helm/values.yaml"),
        "--set",
        "ministack.networkPolicy.provider=cilium",
    )
    policy = next(document for document in documents if document["kind"] == "CiliumNetworkPolicy")
    assert len(policy["spec"]["ingress"]) == 2, "the install does not admit the control in Cilium"
    egress = policy["spec"]["egress"]
    # dind is on in the install, so the registry reaches the world on 443.
    assert any(
        rule.get("toPorts") == [{"ports": [{"port": "443", "protocol": "TCP"}]}]
        for rule in egress
    )
    assert any(
        rule.get("toPorts")
        == [
            {
                "ports": [{"port": "53", "protocol": "UDP"}, {"port": "53", "protocol": "TCP"}],
                "rules": {"dns": [{"matchPattern": "*"}]},
            }
        ]
        for rule in egress
    )
    # The dind preset allows the registries with toFQDNs, fed by the L7 DNS rule.
    assert any(
        rule.get("toFQDNs")
        and {"matchName": "registry-1.docker.io"} in rule["toFQDNs"]
        and rule.get("toPorts") == [{"ports": [{"port": "443", "protocol": "TCP"}]}]
        for rule in egress
    )

    default = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace",
        "ministack",
        "-f",
        str(INSTALLS / "ministack/helm/values.yaml"),
    )
    policy = next(document for document in default if document["kind"] == "NetworkPolicy")
    assert any(
        rule.get("ports") == [{"protocol": "TCP", "port": 443}] and "to" not in rule
        for rule in policy["spec"]["egress"]
    ), "dind does not reach the world"


def _umbrella_exposure(*settings):
    """Render the umbrella at `exposure.type=gateway`; the base args supply the store address."""
    return _umbrella(
        "--set",
        "exposure.type=gateway",
        "--set",
        "exposure.host=emuplane.example.com",
        "--set",
        "exposure.gateway.create=true",
        *settings,
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_umbrella_gateway_exposure_routes_one_host():
    """One host: the console and the control API under a prefix, the emulator everywhere else."""
    documents = _umbrella_exposure()
    created = next(document for document in documents if document["kind"] == "Gateway")
    assert created["spec"]["gatewayClassName"] == "cilium"
    assert created["spec"]["listeners"] == [{"name": "http", "protocol": "HTTP", "port": 80}]

    routes = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "HTTPRoute"
    }
    assert routes["emuplane-console"]["spec"]["hostnames"] == [
        "emuplane.example.com",
        "*.emuplane.example.com",
    ]
    assert routes["emuplane-console"]["spec"]["rules"][0]["backendRefs"] == [
        {"name": "emuplane-web", "port": 4570}
    ]
    assert routes["emuplane-console"]["spec"]["rules"][0]["matches"] == [
        {"path": {"type": "PathPrefix", "value": "/console"}},
        {"path": {"type": "PathPrefix", "value": "/api"}},
    ]
    assert routes["emuplane-gateway"]["spec"]["hostnames"] == [
        "emuplane.example.com",
        "*.emuplane.example.com",
    ]
    assert routes["emuplane-gateway"]["spec"]["rules"][0]["matches"] == [
        {"path": {"type": "PathPrefix", "value": "/"}}
    ]
    assert routes["emuplane-gateway"]["spec"]["rules"][0]["backendRefs"] == [
        {"name": "emuplane-gateway", "port": 4571}
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_an_inline_metrics_token_creates_a_secret_and_mounts_it_on_both_roles():
    documents = _umbrella(
        "--set", "monitoring.metrics.pull.method=annotations",
        "--set", "monitoring.metrics.pull.token=secret-token",
    )
    secret = next(
        document
        for document in documents
        if document["kind"] == "Secret" and document["metadata"]["name"] == "emuplane-metrics-token"
    )
    assert secret["stringData"] == {"token": "secret-token"}
    for name in ("emuplane-web", "emuplane-gateway"):
        deployment = _deployment(documents, name)
        assert _env(deployment)["EP_METRICS_TOKEN_FILE"] == "/var/run/secrets/emuplane/metrics/token"
        pod = deployment["spec"]["template"]["spec"]
        assert {
            "name": "metrics-token",
            "secret": {
                "secretName": "emuplane-metrics-token",
                "items": [{"key": "token", "path": "token"}],
            },
        } in pod["volumes"]
        assert {
            "name": "metrics-token",
            "mountPath": "/var/run/secrets/emuplane/metrics",
            "readOnly": True,
        } in pod["containers"][0]["volumeMounts"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_an_existing_metrics_token_secret_is_mounted_by_key():
    documents = _umbrella(
        "--set", "monitoring.metrics.pull.method=annotations",
        "--set", "monitoring.metrics.pull.tokenSecret=my-metrics",
        "--set", "monitoring.metrics.pull.tokenKey=metrics-password",
    )
    assert not any(
        document["kind"] == "Secret" and document["metadata"]["name"].endswith("metrics-token")
        for document in documents
    )
    deployment = _deployment(documents, "emuplane-web")
    assert _env(deployment)["EP_METRICS_TOKEN_FILE"] == "/var/run/secrets/emuplane/metrics/token"
    pod = deployment["spec"]["template"]["spec"]
    assert {
        "name": "metrics-token",
        "secret": {
            "secretName": "my-metrics",
            "items": [{"key": "metrics-password", "path": "token"}],
        },
    } in pod["volumes"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_gateway_matches_the_account_prefixed_host():
    """S3 Control addresses `{account}.{host}`; the wildcard is what Terraform's call reaches."""
    documents = _umbrella_exposure("--set", "exposure.tls.enabled=true")
    routes = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "HTTPRoute"
    }
    for name in ("emuplane-console", "emuplane-gateway", "emuplane-redirect"):
        assert "*.emuplane.example.com" in routes[name]["spec"]["hostnames"], name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_wildcard_route_can_be_disabled():
    documents = _umbrella_exposure("--set", "exposure.wildcard=false")
    routes = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "HTTPRoute"
    }
    for name in ("emuplane-console", "emuplane-gateway"):
        assert routes[name]["spec"]["hostnames"] == ["emuplane.example.com"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_one_host_gateway_exposure_needs_a_console_prefix():
    """The console needs a prefix on the shared host, and the Gateway needs an owner."""

    def refused(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "emuplane",
                str(UMBRELLA),
                *BACKEND,
                "--set",
                "exposure.type=gateway",
                "--set",
                "exposure.host=emuplane.example.com",
                *settings,
            ],
            capture_output=True,
            text=True,
        )
        assert result.returncode != 0
        return result.stderr

    assert "pathPrefix" in refused("--set", "exposure.gateway.create=true", "--set", "exposure.console.pathPrefix=")
    # The default `create=false` needs a parent Gateway to attach the routes to.
    assert "parentRefs" in refused()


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
        "emuplane.example.com",
        "*.emuplane.example.com",
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ingress_exposure_routes_one_host_and_tls():
    """`exposure.type=ingress` emits one Ingress for the console and the gateway."""
    documents = _umbrella(
        "--set",
        "exposure.type=ingress",
        "--set",
        "exposure.host=emuplane.example.com",
        "--set",
        "exposure.ingress.className=nginx",
        "--set-json",
        'exposure.ingress.annotations={"nginx.ingress.kubernetes.io/ssl-redirect":"true"}',
        "--set",
        "exposure.tls.enabled=true",
        "--set",
        "exposure.tls.secretName=emuplane-tls",
    )
    assert not [d for d in documents if d["kind"] in {"Gateway", "HTTPRoute"}]
    ingress = next(document for document in documents if document["kind"] == "Ingress")
    assert ingress["spec"]["ingressClassName"] == "nginx"
    assert ingress["metadata"]["annotations"]["nginx.ingress.kubernetes.io/ssl-redirect"] == "true"
    assert ingress["spec"]["tls"] == [
        {
            "hosts": ["emuplane.example.com", "*.emuplane.example.com"],
            "secretName": "emuplane-tls",
        }
    ]
    rule = ingress["spec"]["rules"][0]
    assert rule["host"] == "emuplane.example.com"
    paths = {path["path"]: path["backend"]["service"] for path in rule["http"]["paths"]}
    assert paths["/console"] == {"name": "emuplane-web", "port": {"number": 4570}}
    assert paths["/api"] == {"name": "emuplane-web", "port": {"number": 4570}}
    assert paths["/"] == {"name": "emuplane-gateway", "port": {"number": 4571}}
    wildcard = ingress["spec"]["rules"][1]
    assert wildcard["host"] == "*.emuplane.example.com"
    assert wildcard["http"]["paths"] == [
        {
            "path": "/",
            "pathType": "Prefix",
            "backend": {"service": {"name": "emuplane-gateway", "port": {"number": 4571}}},
        }
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ingress_exposure_needs_a_host():
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "e",
            str(UMBRELLA),
            *BACKEND,
            "--set",
            "exposure.type=ingress",
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode != 0
    assert "host" in result.stderr


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_an_autoscaled_deployment_leaves_replicas_to_the_hpa():
    """A Deployment that names `replicas` is reset by every apply, so the HPA must own it."""
    for block, name in (("web", "emuplane-web"), ("gateway", "emuplane-gateway")):
        documents = _umbrella("--set", f"{block}.autoscaling.enabled=true")
        scaled = _deployment(documents, name)
        assert "replicas" not in scaled["spec"], block
        plain = _deployment(_umbrella(), name)
        assert plain["spec"]["replicas"] == 1, block
        autoscaler = next(
            document
            for document in documents
            if document["kind"] == "HorizontalPodAutoscaler"
            and document["metadata"]["name"] == name
        )
        assert autoscaler["spec"]["scaleTargetRef"]["name"] == name, block
        assert autoscaler["spec"]["minReplicas"] == 1, block
        assert autoscaler["spec"]["maxReplicas"] == 3, block
        assert autoscaler["spec"]["metrics"] == [
            {
                "type": "Resource",
                "resource": {
                    "name": "cpu",
                    "target": {"type": "Utilization", "averageUtilization": 80},
                },
            }
        ], block


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_global_autoscaling_defaults_with_per_workload_overrides():
    """`global.autoscaling` is the default; `web`/`gateway` override any key."""
    documents = _umbrella(
        "--set",
        "global.autoscaling.enabled=true",
        "--set",
        "global.autoscaling.minReplicas=2",
        "--set",
        "global.autoscaling.maxReplicas=5",
        "--set",
        "global.autoscaling.targetCPUUtilizationPercentage=65",
        "--set",
        "global.autoscaling.behavior.scaleDown.stabilizationWindowSeconds=300",
        "--set",
        "web.autoscaling.maxReplicas=9",
        "--set",
        "web.autoscaling.behavior.scaleDown.stabilizationWindowSeconds=60",
    )
    autoscalers = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "HorizontalPodAutoscaler"
    }
    assert set(autoscalers) == {"emuplane-web", "emuplane-gateway"}
    web = autoscalers["emuplane-web"]["spec"]
    gateway = autoscalers["emuplane-gateway"]["spec"]
    assert web["minReplicas"] == 2 and gateway["minReplicas"] == 2
    assert web["maxReplicas"] == 9 and gateway["maxReplicas"] == 5
    assert web["metrics"][0]["resource"]["target"]["averageUtilization"] == 65
    assert web["behavior"] == {"scaleDown": {"stabilizationWindowSeconds": 60}}
    assert gateway["behavior"] == {"scaleDown": {"stabilizationWindowSeconds": 300}}
    for name in ("emuplane-web", "emuplane-gateway"):
        assert "replicas" not in _deployment(documents, name)["spec"], name

    disabled = _umbrella(
        "--set",
        "global.autoscaling.enabled=true",
        "--set",
        "gateway.autoscaling.enabled=false",
    )
    assert [
        document["metadata"]["name"]
        for document in disabled
        if document["kind"] == "HorizontalPodAutoscaler"
    ] == ["emuplane-web"]
    assert _deployment(disabled, "emuplane-gateway")["spec"]["replicas"] == 1
    assert "replicas" not in _deployment(disabled, "emuplane-web")["spec"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_provider_renders_a_scaledobject_instead_of_an_hpa():
    """`provider: keda` renders ScaledObjects, omits `replicas` and maps behavior."""
    triggers = [
        {
            "type": "prometheus",
            "metadata": {
                "serverAddress": "http://prometheus:9090",
                "query": "up",
                "threshold": "1",
            },
        }
    ]
    documents = _umbrella(
        "--set",
        "global.autoscaling.enabled=true",
        "--set",
        "global.autoscaling.provider=keda",
        "--set",
        "web.autoscaling.minReplicas=2",
        "--set",
        "web.autoscaling.maxReplicas=6",
        "--set",
        "gateway.autoscaling.behavior.scaleDown.stabilizationWindowSeconds=120",
        "--set",
        "gateway.autoscaling.keda.pollingInterval=15",
        "--set-json",
        f"gateway.autoscaling.keda.triggers={json.dumps(triggers)}",
    )
    assert not [
        document for document in documents if document["kind"] == "HorizontalPodAutoscaler"
    ]
    scaled = {
        document["metadata"]["name"]: document["spec"]
        for document in documents
        if document["kind"] == "ScaledObject"
    }
    assert set(scaled) == {"emuplane-web", "emuplane-gateway"}
    web = scaled["emuplane-web"]
    assert web["scaleTargetRef"] == {"name": "emuplane-web"}
    assert web["minReplicaCount"] == 2 and web["maxReplicaCount"] == 6
    assert web["pollingInterval"] == 30
    assert web["cooldownPeriod"] == 300
    assert web["triggers"] == [
        {"type": "cpu", "metricType": "Utilization", "metadata": {"value": "80"}}
    ]
    gateway = scaled["emuplane-gateway"]
    assert gateway["pollingInterval"] == 15
    assert gateway["triggers"] == triggers
    assert gateway["advanced"]["horizontalPodAutoscalerConfig"]["behavior"] == {
        "scaleDown": {"stabilizationWindowSeconds": 120}
    }
    for name in ("emuplane-web", "emuplane-gateway"):
        assert "replicas" not in _deployment(documents, name)["spec"], name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_ca_bundle_adds_a_ca_trigger_auth():
    triggers = [
        {
            "type": "prometheus",
            "metadata": {
                "serverAddress": "https://prometheus.example.com",
                "query": "up",
                "threshold": "1",
            },
        }
    ]
    documents = _umbrella(
        "--set", "global.autoscaling.enabled=true",
        "--set", "global.autoscaling.provider=keda",
        "--set", "web.autoscaling.keda.caBundleSecret.name=internal-root-ca",
        "--set", "web.autoscaling.keda.caBundleSecret.key=ca.crt",
        "--set-json", f"web.autoscaling.keda.triggers={json.dumps(triggers)}",
    )
    auths = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "TriggerAuthentication"
    }
    assert set(auths) == {"emuplane-web-prom-ca-auth"}
    assert auths["emuplane-web-prom-ca-auth"]["spec"]["secretTargetRef"] == [
        {"parameter": "ca", "name": "internal-root-ca", "key": "ca.crt"}
    ]
    scaled = next(
        document
        for document in documents
        if document["kind"] == "ScaledObject"
        and document["metadata"]["name"] == "emuplane-web"
    )
    trigger = scaled["spec"]["triggers"][0]
    assert trigger["authenticationRef"] == {"name": "emuplane-web-prom-ca-auth"}
    assert "unsafeSsl" not in trigger["metadata"]
    assert not [document for document in documents if document["kind"] == "Secret"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_insecure_skip_verify_marks_prometheus_and_builds_clickhouse_tls_auth():
    triggers = [
        {
            "type": "prometheus",
            "metadata": {
                "serverAddress": "https://prometheus.example.com",
                "query": "up",
                "threshold": "1",
            },
        },
        {
            "type": "clickhouse",
            "metadata": {
                "host": "clickhouse.monitoring.svc.cluster.local",
                "port": "9000",
                "database": "otel",
                "query": "SELECT 1",
                "targetQueryValue": "50",
            },
        },
    ]
    documents = _umbrella(
        "--set", "global.autoscaling.enabled=true",
        "--set", "global.autoscaling.provider=keda",
        "--set", "global.autoscaling.keda.insecureSkipVerify=true",
        "--set-json", f"web.autoscaling.keda.triggers={json.dumps(triggers)}",
    )
    scaled = next(
        document
        for document in documents
        if document["kind"] == "ScaledObject"
        and document["metadata"]["name"] == "emuplane-web"
    )
    prometheus, clickhouse = scaled["spec"]["triggers"]
    assert prometheus["metadata"]["unsafeSsl"] == "true"
    assert "authenticationRef" not in prometheus
    assert clickhouse["authenticationRef"] == {"name": "emuplane-web-ch-tls-auth"}
    secret = next(
        document
        for document in documents
        if document["kind"] == "Secret"
        and document["metadata"]["name"] == "emuplane-web-ch-tls"
    )
    assert secret["stringData"] == {"tls": "true", "unsafeSsl": "true"}
    auth = next(
        document
        for document in documents
        if document["kind"] == "TriggerAuthentication"
        and document["metadata"]["name"] == "emuplane-web-ch-tls-auth"
    )
    assert auth["spec"]["secretTargetRef"] == [
        {"parameter": "tls", "name": "emuplane-web-ch-tls", "key": "tls"},
        {"parameter": "unsafeSsl", "name": "emuplane-web-ch-tls", "key": "unsafeSsl"},
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_ca_bundle_takes_precedence_over_insecure_skip_verify():
    triggers = [
        {
            "type": "prometheus",
            "metadata": {
                "serverAddress": "https://prometheus.example.com",
                "query": "up",
                "threshold": "1",
            },
        },
        {
            "type": "clickhouse",
            "metadata": {
                "host": "clickhouse.monitoring.svc.cluster.local",
                "query": "SELECT 1",
                "targetQueryValue": "50",
            },
        },
    ]
    documents = _umbrella(
        "--set", "global.autoscaling.enabled=true",
        "--set", "global.autoscaling.provider=keda",
        "--set", "web.autoscaling.keda.insecureSkipVerify=true",
        "--set", "web.autoscaling.keda.caBundleSecret.name=internal-root-ca",
        "--set-json", f"web.autoscaling.keda.triggers={json.dumps(triggers)}",
    )
    scaled = next(
        document
        for document in documents
        if document["kind"] == "ScaledObject"
        and document["metadata"]["name"] == "emuplane-web"
    )
    prometheus, clickhouse = scaled["spec"]["triggers"]
    assert "unsafeSsl" not in prometheus["metadata"]
    assert prometheus["authenticationRef"] == {"name": "emuplane-web-prom-ca-auth"}
    assert clickhouse["authenticationRef"] == {"name": "emuplane-web-ch-tls-auth"}
    secret = next(
        document
        for document in documents
        if document["kind"] == "Secret"
        and document["metadata"]["name"] == "emuplane-web-ch-tls"
    )
    assert secret["stringData"] == {"tls": "true"}
    auth = next(
        document
        for document in documents
        if document["kind"] == "TriggerAuthentication"
        and document["metadata"]["name"] == "emuplane-web-ch-tls-auth"
    )
    assert auth["spec"]["secretTargetRef"] == [
        {"parameter": "tls", "name": "emuplane-web-ch-tls", "key": "tls"},
        {"parameter": "ca", "name": "internal-root-ca", "key": "ca.crt"},
    ]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_trigger_auths_and_fallback_render_once():
    auths = [
        {
            "name": "metrics-auth",
            "spec": {
                "secretTargetRef": [
                    {"parameter": "bearerToken", "name": "keda-prometheus", "key": "bearerToken"}
                ]
            },
        }
    ]
    documents = _umbrella(
        "--set", "global.autoscaling.enabled=true",
        "--set", "global.autoscaling.provider=keda",
        "--set-json", f"global.autoscaling.keda.triggerAuths={json.dumps(auths)}",
        "--set-json", 'global.autoscaling.keda.fallback={"failureThreshold":3,"replicas":1}',
    )
    rendered = [
        document for document in documents if document["kind"] == "TriggerAuthentication"
    ]
    assert [document["metadata"]["name"] for document in rendered] == ["metrics-auth"]
    assert rendered[0]["spec"]["secretTargetRef"] == auths[0]["spec"]["secretTargetRef"]
    for name in ("emuplane-web", "emuplane-gateway"):
        scaled = next(
            document
            for document in documents
            if document["kind"] == "ScaledObject" and document["metadata"]["name"] == name
        )
        assert scaled["spec"]["fallback"] == {"failureThreshold": 3, "replicas": 1}


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_existing_trigger_auth_is_left_alone():
    triggers = [
        {
            "type": "prometheus",
            "metadata": {
                "serverAddress": "https://prometheus.example.com",
                "query": "up",
                "threshold": "1",
            },
            "authenticationRef": {"name": "existing-prom"},
        },
        {
            "type": "clickhouse",
            "metadata": {
                "host": "clickhouse.monitoring.svc.cluster.local",
                "query": "SELECT 1",
                "targetQueryValue": "50",
            },
            "authenticationRef": {"name": "existing-ch"},
        },
    ]
    documents = _umbrella(
        "--set", "global.autoscaling.enabled=true",
        "--set", "global.autoscaling.provider=keda",
        "--set", "web.autoscaling.keda.caBundleSecret.name=internal-root-ca",
        "--set-json", f"web.autoscaling.keda.triggers={json.dumps(triggers)}",
    )
    assert not [
        document for document in documents if document["kind"] == "TriggerAuthentication"
    ]
    assert not [document for document in documents if document["kind"] == "Secret"]
    scaled = next(
        document
        for document in documents
        if document["kind"] == "ScaledObject"
        and document["metadata"]["name"] == "emuplane-web"
    )
    assert scaled["spec"]["triggers"] == triggers


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_keda_scale_to_zero_requires_a_non_cpu_trigger():
    base = [
        shutil.which("helm"),
        "template",
        "emuplane",
        str(UMBRELLA),
        *BACKEND,
        "--set",
        "global.autoscaling.enabled=true",
        "--set",
        "global.autoscaling.provider=keda",
        "--set",
        "web.autoscaling.minReplicas=0",
    ]
    refused = subprocess.run(base, capture_output=True, text=True)
    assert refused.returncode != 0
    assert "non-CPU/memory trigger" in refused.stderr
    triggers = json.dumps(
        [
            {
                "type": "prometheus",
                "metadata": {
                    "serverAddress": "http://prometheus:9090",
                    "query": "up",
                    "threshold": "1",
                },
            }
        ]
    )
    allowed = subprocess.run(
        base + ["--set-json", f"web.autoscaling.keda.triggers={triggers}"],
        capture_output=True,
        text=True,
    )
    assert allowed.returncode == 0, allowed.stderr
    assert "minReplicaCount: 0" in allowed.stdout


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_autoscaling_provider_can_be_overridden_per_workload():
    documents = _umbrella(
        "--set",
        "global.autoscaling.enabled=true",
        "--set",
        "global.autoscaling.provider=keda",
        "--set",
        "gateway.autoscaling.provider=hpa",
    )
    assert [
        document["metadata"]["name"]
        for document in documents
        if document["kind"] == "ScaledObject"
    ] == ["emuplane-web"]
    assert [
        document["metadata"]["name"]
        for document in documents
        if document["kind"] == "HorizontalPodAutoscaler"
    ] == ["emuplane-gateway"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_an_hpa_can_target_a_prometheus_metric_instead_of_cpu():
    """`autoscaling.metrics` replaces the default CPU utilization target."""
    metrics = [
        {
            "type": "Pods",
            "pods": {
                "metric": {"name": "emuplane_http_requests_per_second"},
                "target": {"type": "AverageValue", "averageValue": "50"},
            },
        }
    ]
    documents = _umbrella(
        "--set",
        "gateway.autoscaling.enabled=true",
        "--set-json",
        f"gateway.autoscaling.metrics={json.dumps(metrics)}",
    )
    autoscaler = next(
        document for document in documents if document["kind"] == "HorizontalPodAutoscaler"
    )
    assert autoscaler["metadata"]["name"] == "emuplane-gateway"
    assert autoscaler["spec"]["metrics"] == metrics


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_rollouts_surge_one_pod_before_replacing_the_old_one():
    """maxUnavailable 0 / maxSurge 1 keeps a replica serving while a rollout replaces it."""
    for block, name in (("web", "emuplane-web"), ("gateway", "emuplane-gateway")):
        plain = _deployment(_umbrella(), name)
        assert plain["spec"]["strategy"] == {
            "type": "RollingUpdate",
            "rollingUpdate": {"maxUnavailable": 0, "maxSurge": 1},
        }, block
        percentage = _deployment(
            _umbrella("--set", f"{block}.strategy.rollingUpdate.maxSurge=25%"), name
        )
        assert percentage["spec"]["strategy"]["rollingUpdate"]["maxSurge"] == "25%", block


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_cilium_provider_renders_a_cilium_policy():
    """`provider: cilium` emits cilium.io/v2 with the rules verbatim, not a translation."""
    def documents(*settings):
        result = subprocess.run(
            [
                shutil.which("helm"),
                "template",
                "ministack",
                str(MINISTACK),
                "--namespace",
                "ministack",
                "--set",
                "ministack.networkPolicy.enabled=true",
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
        "ministack.networkPolicy.provider=cilium",
        "--set-json",
        "ministack.networkPolicy.cilium.ingress=" + rules,
    )
    policy = next(document for document in rendered if document["kind"] == "CiliumNetworkPolicy")
    assert policy["apiVersion"] == "cilium.io/v2"
    assert policy["spec"]["endpointSelector"]["matchLabels"] == {
        "k8s:app.kubernetes.io/name": "ministack",
        "k8s:app.kubernetes.io/part-of": "ministack",
        "k8s:emuplane.io/role-emulator": "true",
    }
    assert policy["spec"]["ingress"] == yaml.safe_load(rules)
    assert "podSelector" not in policy["spec"]

    cluster = documents(
        "--set",
        "ministack.networkPolicy.provider=cilium",
        "--set",
        "ministack.networkPolicy.cilium.policyType=CiliumClusterwideNetworkPolicy",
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

    # An explicit empty list is rendered as isolation.
    empty = documents(
        "--set",
        "ministack.networkPolicy.provider=cilium",
        "--set-json",
        "ministack.networkPolicy.cilium.ingress=[]",
        "--set-json",
        "ministack.networkPolicy.cilium.egress=[]",
    )
    policy = next(document for document in empty if document["kind"] == "CiliumNetworkPolicy")
    assert policy["spec"]["ingress"] == []
    assert policy["spec"]["egress"] == []


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pod_annotations_reach_the_pod_template():
    """The shared config/secret is chart-generated, so its checksum rolls the pods."""
    for block, name in (("web", "emuplane-web"), ("gateway", "emuplane-gateway")):
        deployment = _deployment(
            _umbrella("--set-json", block + '.podAnnotations={"example.com/note":"rotated"}'),
            name,
        )
        annotations = deployment["spec"]["template"]["metadata"]["annotations"]
        assert annotations["example.com/note"] == "rotated", block
        assert annotations["checksum/config"], block

    before = _deployment(_umbrella(), "emuplane-gateway")
    after = _deployment(
        _umbrella("--set", "global.mail.host=smtp.example.com"), "emuplane-gateway"
    )
    assert (
        before["spec"]["template"]["metadata"]["annotations"]["checksum/config"]
        != after["spec"]["template"]["metadata"]["annotations"]["checksum/config"]
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_mail_password_is_its_own_secret():
    """Inline `global.mail.password` creates `<release>-smtp-password`; `passwordSecret` mounts yours."""
    inline = _umbrella(
        "--set",
        "global.mail.host=smtp.example.com",
        "--set-string",
        "global.mail.password=secret",
    )
    secrets = [document for document in inline if document["kind"] == "Secret"]
    assert [secret["metadata"]["name"] for secret in secrets] == ["emuplane-smtp-password"]
    assert secrets[0]["type"] == "Opaque"
    assert secrets[0]["stringData"] == {"password": "secret"}
    for name in ("emuplane-web", "emuplane-gateway"):
        pod = _deployment(inline, name)["spec"]["template"]["spec"]
        env = {item["name"]: item.get("value") for item in pod["containers"][0]["env"]}
        assert env["EP_MAIL_PASSWORD_FILE"] == (
            "/var/run/secrets/emuplane/mail-password/password"
        ), name
        assert "EP_MAIL_PASSWORD" not in env, name
        assert {
            "name": "mail-password",
            "secret": {
                "secretName": "emuplane-smtp-password",
                "items": [{"key": "password", "path": "password"}],
            },
        } in pod["volumes"], name

    external = _umbrella(
        "--set",
        "global.mail.passwordSecret=emuplane-smtp-password",
        "--set",
        "global.mail.passwordKey=smtp-password",
        "--set",
        "global.mail.password=leak",
    )
    assert not [document for document in external if document["kind"] == "Secret"]
    assert "leak" not in str(external)
    for name in ("emuplane-web", "emuplane-gateway"):
        pod = _deployment(external, name)["spec"]["template"]["spec"]
        env = {item["name"]: item.get("value") for item in pod["containers"][0]["env"]}
        assert env["EP_MAIL_PASSWORD_FILE"] == (
            "/var/run/secrets/emuplane/mail-password/password"
        ), name
        assert {
            "name": "mail-password",
            "secret": {
                "secretName": "emuplane-smtp-password",
                "items": [{"key": "smtp-password", "path": "password"}],
            },
        } in pod["volumes"], name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_whole_mail_config_can_come_from_an_existing_secret():
    """`global.mail.existingSecret` mounts a Secret you own and leaves EP_MAIL_* off the chart."""
    documents = _umbrella(
        "--set",
        "global.mail.existingSecret=emuplane-smtp",
        "--set",
        "global.mail.host=smtp.example.com",
        "--set",
        "global.mail.password=leak",
    )
    assert not [document for document in documents if document["kind"] == "Secret"]
    assert "leak" not in str(documents)
    config = next(document for document in documents if document["kind"] == "ConfigMap")
    assert not any(key.startswith("EP_MAIL_") for key in config["data"])
    for name in ("emuplane-web", "emuplane-gateway"):
        pod = _deployment(documents, name)["spec"]["template"]["spec"]
        container = pod["containers"][0]
        assert {"name": "mail", "secret": {"secretName": "emuplane-smtp"}} in pod["volumes"], name
        env = {item["name"]: item.get("value") for item in container["env"]}
        assert env["EP_MAIL_PASSWORD_FILE"] == (
            "/var/run/secrets/emuplane/mail/EP_MAIL_PASSWORD"
        ), name
        assert env["EP_MAIL_HOST_FILE"] == (
            "/var/run/secrets/emuplane/mail/EP_MAIL_HOST"
        ), name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_token_never_lands_in_the_config():
    """Only its path does: each token lives in its own Secret, mounted by its workload."""
    config = next(
        document
        for document in _umbrella()
        if document["kind"] == "ConfigMap" and document["metadata"]["name"] == "emuplane-config"
    )
    for key in ("EP_API_TOKEN", "EP_CONTROL_TOKEN"):
        assert key not in config["data"]

    named = _umbrella(
        "--set", "global.tokens.api.secretName=api-token",
        "--set", "global.tokens.api.secretKey=value",
        "--set", "global.tokens.control.secretName=control-token",
    )
    assert not [document for document in named if document["kind"] == "Secret"]
    web = _deployment(named, "emuplane-web")["spec"]["template"]["spec"]
    env = {item["name"]: item.get("value") for item in web["containers"][0]["env"]}
    assert env["EP_API_TOKEN_FILE"] == "/var/run/secrets/emuplane/api/value"
    assert env["EP_CONTROL_TOKEN_FILE"] == "/var/run/secrets/emuplane/control/token"
    assert {"name": "tokens-api", "secret": {"secretName": "api-token"}} in web["volumes"]
    assert {
        "name": "tokens-control",
        "secret": {"secretName": "control-token"},
    } in web["volumes"]
    gateway = _deployment(named, "emuplane-gateway")["spec"]["template"]["spec"]
    assert {
        "name": "tokens-control",
        "secret": {"secretName": "control-token"},
    } in gateway["volumes"]
    # The gateway never needs the API bearer.
    assert not any(volume["name"] == "tokens-api" for volume in gateway["volumes"])


def test_the_chart_generates_both_tokens_by_default():
    """No configured token: one Job writes two named Secrets, one per token."""
    documents = _umbrella()
    web = _deployment(documents, "emuplane-web")["spec"]["template"]["spec"]
    env = {item["name"]: item.get("value") for item in web["containers"][0]["env"]}
    assert env["EP_API_TOKEN_FILE"] == "/var/run/secrets/emuplane/api/token"
    assert env["EP_CONTROL_TOKEN_FILE"] == "/var/run/secrets/emuplane/control/token"
    # Both are written by the Job, so neither renders as a chart object.
    for name in ("emuplane-api-token", "emuplane-control-token"):
        assert not any(
            document["kind"] == "Secret" and document["metadata"]["name"] == name
            for document in documents
        )
    role = next(
        document
        for document in documents
        if document["kind"] == "Role" and document["metadata"]["name"] == "emuplane-tokens"
    )
    assert any(
        rule["verbs"] == ["get", "update"]
        and rule.get("resourceNames") == ["emuplane-api-token", "emuplane-control-token"]
        for rule in role["rules"]
    )
    for name in ("emuplane-web", "emuplane-gateway"):
        pod = _deployment(documents, name)["spec"]["template"]["spec"]
        assert {
            "name": "tokens-control",
            "secret": {"secretName": "emuplane-control-token"},
        } in pod["volumes"], name
    web = _deployment(documents, "emuplane-web")["spec"]["template"]["spec"]
    assert {
        "name": "tokens-api",
        "secret": {"secretName": "emuplane-api-token"},
    } in web["volumes"]
    job = next(
        document
        for document in documents
        if document["kind"] == "Job" and "tokens" in document["metadata"]["name"]
    )
    script = job["spec"]["template"]["spec"]["containers"][0]["command"][-1]
    assert '"name":"emuplane-api-token"' in script
    assert '"name":"emuplane-control-token"' in script


def test_a_mixed_token_setup_generates_only_the_auto_one():
    documents = _umbrella(
        "--set", "global.tokens.control.secretName=control-token",
    )
    job = next(
        document
        for document in documents
        if document["kind"] == "Job" and "tokens" in document["metadata"]["name"]
    )
    script = job["spec"]["template"]["spec"]["containers"][0]["command"][-1]
    assert '"name":"emuplane-api-token"' in script
    assert '"name":"emuplane-control-token"' not in script
    gateway = _deployment(documents, "emuplane-gateway")["spec"]["template"]["spec"]
    assert {
        "name": "tokens-control",
        "secret": {"secretName": "control-token"},
    } in gateway["volumes"]


def test_each_install_carries_its_methods():
    """Every install directory holds the chart's two install methods."""
    for install in ("emuplane", "ministack"):
        present = {
            path.name
            for path in (INSTALLS / install).iterdir()
            if path.is_dir()
        }
        assert {"argo-cd", "helm"} <= present, install


def test_every_chart_ignores_its_private_values():
    """A values override beside a chart must not be packaged into the chart."""
    for chart in _charts():
        ignore = (chart / ".helmignore").read_text(encoding="utf-8")
        for pattern in ("*.local.yaml", "*.lab.yaml"):
            assert pattern in ignore, chart


def test_ministack_is_a_statefulset_only():
    """The emulator keeps one identity and its volumeClaimTemplates; no Deployment path."""
    chart = MINISTACK
    assert (chart / "templates/statefulset.yaml.tpl").exists()
    assert not (chart / "templates/deployment.yaml.tpl").exists()
    assert not (chart / "templates/pvc.yaml.tpl").exists()
    assert "controller" not in _load(chart / "values.yaml")
    assert "autoscaling" not in _load(chart / "values.yaml")
    assert "enabled" not in _load(chart / "values.yaml")
    assert not (chart / "templates/hpa.yaml.tpl").exists()


def test_ministack_can_run_dind_behind_a_headless_service():
    """The containerd-node path: a privileged dind sidecar and a Service with no port list."""
    chart = MINISTACK
    values = _load(chart / "values.yaml")
    assert values["ministack"]["dind"]["enabled"] is False
    assert values["ministack"]["service"]["headless"] is True
    assert "host" not in values
    assert values["exposure"]["host"] == ""
    template = (chart / "templates/statefulset.yaml.tpl").read_text()
    assert "privileged: true" in template
    assert "docker-init" in template
    assert "name: DOCKER_HOST" in template
    assert "name: MINISTACK_HOST" in template
    # The dind entrypoint would add an unauthenticated TCP 2375 listener.
    assert "DOCKER_TLS_CERTDIR" not in template
    service = (chart / "templates/service.yaml.tpl").read_text()
    assert "clusterIP: None" in service
    assert "$v.service.headless" in service
    # ClusterIP or headless only: a routable Service is the deployment's own.
    assert "type:" not in service
    assert "loadBalancerIP" not in service
    assert set(values["ministack"]["service"]) == {"headless", "annotations"}


def test_ministack_exposes_the_usual_helm_escape_hatches():
    chart = MINISTACK
    values = _load(chart / "values.yaml")
    assert values["ministack"]["image"]["pullPolicy"] == "IfNotPresent"
    assert values["ministack"]["commonLabels"] == {}
    assert values["ministack"]["podLabels"] == {}
    assert values["ministack"]["imagePullSecrets"] == []
    assert values["ministack"]["extraEnv"] == []
    assert values["ministack"]["extraEnvFrom"] == []
    assert values["ministack"]["extraVolumes"] == []
    assert values["ministack"]["extraVolumeMounts"] == []
    assert values["ministack"]["nodeSelector"] == {"kubernetes.io/os": "linux"}
    assert values["ministack"]["podSecurityContext"] == {}
    assert values["ministack"]["containerSecurityContext"] == {}
    assert values["ministack"]["tolerations"] == []
    assert values["ministack"]["affinity"] == {}
    assert values["ministack"]["priorityClassName"] == ""
    assert [
        rule["from"][0]["podSelector"]["matchLabels"]
        for rule in values["ministack"]["networkPolicy"]["ingress"]
    ] == [
        {"emuplane.io/role-gateway": "true", "app.kubernetes.io/part-of": "emuplane"},
        {"emuplane.io/role-bootstrap": "true", "app.kubernetes.io/part-of": "emuplane"},
    ]
    assert values["ministack"]["networkPolicy"]["policyTypes"] == ["Ingress", "Egress"]
    assert values["ministack"]["networkPolicy"]["egress"]
    template = (chart / "templates/statefulset.yaml.tpl").read_text()
    for key in (
        "podLabels",
        "imagePullSecrets",
        "priorityClassName",
        "nodeSelector",
        "tolerations",
        "affinity",
        "extraEnvFrom",
        "extraEnv",
        "extraVolumes",
        "extraVolumeMounts",
        "image.pullPolicy",
    ):
        assert key in template, key
    policy = (chart / "templates/networkpolicy.yaml.tpl").read_text()
    assert "$v.networkPolicy" in policy
    assert "$policy.ingress" in policy
    assert "$policy.egress" in policy
    assert "$policy.policyTypes" in policy


def test_the_published_charts_have_no_enable_switch():
    """Every chart renders unconditionally; no parent chart can switch a workload off."""
    for chart in _charts():
        assert "enabled" not in _load(chart / "values.yaml"), chart
        for template in (chart / "templates").glob("*.tpl"):
            assert ".Values.enabled" not in template.read_text(), template


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_renders_the_dind_pod_and_the_headless_service():
    chart = MINISTACK
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "ministack",
            str(chart),
            "--namespace",
            "ministack",
            "--set",
            "ministack.dind.enabled=true",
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
    dind_args = containers["dind"]["args"]
    assert dind_args[:3] == ["--", "sh", "-c"]
    assert "/var/run/docker.pid" in dind_args[3]
    assert "/var/run/docker/containerd/containerd.pid" in dind_args[3]
    assert "exec dockerd" in dind_args[3]
    assert dind_args[-2:] == ["sh", "--host=unix:///var/run/docker.sock"]
    env = {item["name"]: item.get("value") for item in containers["ministack"]["env"]}
    assert env["DOCKER_HOST"] == "unix:///var/run/docker.sock"
    # No exposure: the chart names the Service in the release namespace.
    assert env["MINISTACK_HOST"] == "ministack.ministack.svc.cluster.local"
    mounts = {mount["name"]: mount["mountPath"] for mount in containers["ministack"]["volumeMounts"]}
    assert mounts["docker-sock"] == "/var/run"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_advertises_the_exposure_host_when_enabled():
    """`exposure.host` is `MINISTACK_HOST`; without exposure, the Service DNS name."""

    def host(*settings):
        documents = _helm_template(MINISTACK, "ministack", "--namespace", "ministack", *settings)
        statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
        env = {
            item["name"]: item.get("value")
            for item in statefulset["spec"]["template"]["spec"]["containers"][0]["env"]
        }
        return env["MINISTACK_HOST"]

    assert host() == "ministack.ministack.svc.cluster.local"
    assert (
        host(
            "--set",
            "exposure.type=loadBalancer",
            "--set",
            "exposure.host=emulator.example.com",
        )
        == "emulator.example.com"
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_common_labels_and_pod_labels_land_where_asked():
    """`commonLabels` is on every resource; `podLabels` only on the pod, never a selector."""
    documents = _helm_template(
        MINISTACK,
        "ministack",
        "--namespace",
        "ministack",
        "--set-json",
        'ministack.commonLabels={"team":"platform"}',
        "--set-json",
        'ministack.podLabels={"tier":"emulator"}',
    )
    statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
    assert statefulset["metadata"]["labels"]["team"] == "platform"
    pod = statefulset["spec"]["template"]["metadata"]["labels"]
    assert pod["team"] == "platform"
    assert pod["tier"] == "emulator"
    assert "tier" not in statefulset["spec"]["selector"]["matchLabels"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_dind_sidecar_is_marked_on_the_pod():
    """dind is a sidecar, so the marker is a pod label, present only when it is enabled."""

    def pod_labels(*settings):
        documents = _helm_template(MINISTACK, "ministack", "--namespace", "ministack", *settings)
        statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
        return statefulset["spec"]["template"]["metadata"]["labels"]

    assert "emuplane.io/dind" not in pod_labels()
    assert pod_labels("--set", "ministack.dind.enabled=true")["emuplane.io/dind"] == "true"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_persists_its_data_and_keeps_its_claim():
    """The save flags default on and the PVC outlives the StatefulSet."""

    def statefulset(*settings):
        documents = _helm_template(MINISTACK, "ministack", "--namespace", "ministack", *settings)
        return next(document for document in documents if document["kind"] == "StatefulSet")

    default = statefulset()
    pod = default["spec"]["template"]["spec"]
    env = {item["name"]: item.get("value") for item in pod["containers"][0]["env"]}
    assert env["PERSIST_STATE"] == "1"
    assert env["STATE_DIR"] == "/var/lib/ministack/state"
    assert env["S3_PERSIST"] == "1"
    assert env["S3_DATA_DIR"] == "/var/lib/ministack/s3"
    assert "LOCALSTACK_PERSIST" not in env
    assert default["spec"]["persistentVolumeClaimRetentionPolicy"] == {
        "whenDeleted": "Retain",
        "whenScaled": "Retain",
    }
    assert default["spec"]["volumeClaimTemplates"][0]["metadata"]["name"] == "data"
    # Host user namespace is the default; the knob opts into a namespace instead.
    assert "hostUsers" not in pod
    assert statefulset("--set", "ministack.hostUsers=false")["spec"]["template"]["spec"][
        "hostUsers"
    ] is False

    # A privileged dind container cannot run in a user namespace.
    dind = statefulset(
        "--set", "ministack.dind.enabled=true",
        "--set", "ministack.hostUsers=false",
    )["spec"]["template"]["spec"]
    assert "hostUsers" not in dind


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_service_is_cluster_ip_or_headless():
    """Headless by default; the chart offers no routable type."""
    chart = MINISTACK
    for settings, headless in (
        ((), True),
        (("--set", "service.type=LoadBalancer"), True),
        (("--set", "ministack.service.headless=false"), False),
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
    chart = MINISTACK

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
        for document in render("--set", "ministack.namespace.create=true")
        if document["kind"] == "Namespace"
    )
    assert namespace["metadata"]["name"] == "ministack"
    assert namespace["metadata"]["labels"]["pod-security.kubernetes.io/enforce"] == "privileged"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_apparmor_is_a_value():
    """The profile is opt-in: empty omits the field; the two values render."""
    chart = MINISTACK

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
    assert security_context("--set", "ministack.appArmorProfile=RuntimeDefault")["appArmorProfile"] == {
        "type": "RuntimeDefault"
    }
    assert security_context("--set", "ministack.appArmorProfile=Unconfined")["appArmorProfile"] == {
        "type": "Unconfined"
    }
    assert "appArmorProfile" not in security_context("--set", "ministack.appArmorProfile=")


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_renders_the_escape_hatches():
    chart = MINISTACK
    result = subprocess.run(
        [
            shutil.which("helm"),
            "template",
            "ministack",
            str(chart),
            "--set",
            "ministack.image.pullPolicy=Always",
            "--set",
            "ministack.imagePullSecrets[0].name=regcred",
            "--set",
            "ministack.priorityClassName=high",
            "--set",
            "ministack.nodeSelector.disk=ssd",
            "--set",
            "ministack.extraEnv[0].name=USE_SSL",
            "--set-string",
            "ministack.extraEnv[0].value=1",
            "--set",
            "ministack.extraEnvFrom[0].configMapRef.name=extra",
            "--set-json",
            'ministack.extraVolumes=[{"name":"ca","configMap":{"name":"internal-root-ca"}}]',
            "--set-json",
            'ministack.extraVolumeMounts=[{"name":"ca","mountPath":"/etc/ssl/emuplane","readOnly":true}]',
            "--set",
            "ministack.networkPolicy.enabled=true",
            "--set-json",
            'ministack.networkPolicy.ingress=[{"from":[{"namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"emuplane"}},"podSelector":{"matchLabels":{"app.kubernetes.io/name":"gateway"}}}],"ports":[{"protocol":"TCP","port":4566}]}]',
        ],
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    documents = [document for document in yaml.safe_load_all(result.stdout) if document]
    statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
    pod = statefulset["spec"]["template"]["spec"]
    assert pod["priorityClassName"] == "high"
    assert pod["nodeSelector"] == {"kubernetes.io/os": "linux", "disk": "ssd"}
    assert pod["imagePullSecrets"] == [{"name": "regcred"}]
    container = next(item for item in pod["containers"] if item["name"] == "ministack")
    assert container["imagePullPolicy"] == "Always"
    assert {"configMapRef": {"name": "extra"}} in container["envFrom"]
    env = {item["name"]: item.get("value") for item in container["env"]}
    assert env["USE_SSL"] == "1"
    assert {"name": "ca", "configMap": {"name": "internal-root-ca"}} in pod["volumes"]
    assert {
        "name": "ca",
        "mountPath": "/etc/ssl/emuplane",
        "readOnly": True,
    } in container["volumeMounts"]
    policy = next(document for document in documents if document["kind"] == "NetworkPolicy")
    peers = [peer for rule in policy["spec"]["ingress"] for peer in rule.get("from", [])]
    assert {
        "namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "emuplane"}},
        "podSelector": {"matchLabels": {"app.kubernetes.io/name": "gateway"}},
    } in peers


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_ministack_renders_the_security_context_escape_hatches():
    """The upstream image runs as root, so the hardening contexts are opt-in values."""
    documents = _helm_template(
        MINISTACK,
        "ministack",
        "--set", "ministack.podSecurityContext.runAsUser=10001",
        "--set", "ministack.containerSecurityContext.readOnlyRootFilesystem=true",
    )
    statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
    pod = statefulset["spec"]["template"]["spec"]
    assert pod["securityContext"]["runAsUser"] == 10001
    assert pod["securityContext"]["seccompProfile"] == {"type": "RuntimeDefault"}
    emulator = next(c for c in pod["containers"] if c["name"] == "ministack")
    assert emulator["securityContext"] == {
        "allowPrivilegeEscalation": False,
        "readOnlyRootFilesystem": True,
    }
    env = {item["name"]: item.get("value") for item in emulator["env"]}
    assert env["PYTHONDONTWRITEBYTECODE"] == "1"
    assert {"name": "tmp", "emptyDir": {}} in pod["volumes"]
    assert {"name": "tmp", "mountPath": "/tmp"} in emulator["volumeMounts"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_bootstrap_renders_the_escape_hatches():
    documents = _umbrella(
        "--set",
        "bootstrap.image.pullPolicy=Always",
        "--set",
        "global.imagePullSecrets[0].name=regcred",
        "--set",
        "bootstrap.priorityClassName=high",
        "--set",
        "bootstrap.nodeSelector.disk=ssd",
        "--set",
        "bootstrap.extraEnv[0].name=USE_SSL",
        "--set-string",
        "bootstrap.extraEnv[0].value=1",
        "--set",
        "bootstrap.extraEnvFrom[0].configMapRef.name=extra",
        "--set",
        "bootstrap.job.ttlSecondsAfterFinished=600",
        "--set",
        "global.appArmorProfile=Unconfined",
    )
    job = next(document for document in documents if document["kind"] == "Job")
    assert job["spec"]["backoffLimit"] == 10
    assert job["spec"]["ttlSecondsAfterFinished"] == 600
    pod = job["spec"]["template"]["spec"]
    assert pod["priorityClassName"] == "high"
    assert pod["nodeSelector"] == {"kubernetes.io/os": "linux", "disk": "ssd"}
    assert pod["imagePullSecrets"] == [{"name": "regcred"}]
    assert pod["securityContext"]["appArmorProfile"] == {"type": "Unconfined"}

    default = next(
        document for document in _umbrella() if document["kind"] == "Job"
    )
    assert default["spec"]["template"]["spec"]["securityContext"]["appArmorProfile"] == {
        "type": "RuntimeDefault"
    }
    container = next(item for item in pod["containers"] if item["name"] == "bootstrap")
    assert container["imagePullPolicy"] == "Always"
    assert {"configMapRef": {"name": "extra"}} in container["envFrom"]
    env = {item["name"]: item.get("value") for item in container["env"]}
    assert env["USE_SSL"] == "1"
    init = next(item for item in pod["initContainers"] if item["name"] == "wait-for-ministack")
    assert init["imagePullPolicy"] == "Always"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_umbrella_mounts_one_config_map():
    """One ConfigMap for the whole release, mounted by every workload; no chart Secret by default."""
    documents = _umbrella()
    names = {(document["kind"], document["metadata"]["name"]) for document in documents}
    assert ("ConfigMap", "emuplane-config") in names
    assert len([document for document in documents if document["kind"] == "ConfigMap"]) == 1
    assert not [document for document in documents if document["kind"] == "Secret"]

    job = next(document for document in documents if document["kind"] == "Job")
    job_refs = job["spec"]["template"]["spec"]["containers"][-1]["envFrom"]
    assert {"configMapRef": {"name": "emuplane-config"}} in job_refs
    for name in ("emuplane-web", "emuplane-gateway"):
        pod = _deployment(documents, name)["spec"]["template"]["spec"]
        refs = pod["containers"][-1]["envFrom"]
        assert {"configMapRef": {"name": "emuplane-config"}} in refs, name
        assert not any(volume["name"] == "shared-secrets" for volume in pod.get("volumes", [])), name


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_bootstrap_policy_reaches_the_emulator():
    """The Job egress is the operator's emulator peer (the install values) plus DNS."""
    documents = _umbrella("-f", str(INSTALLS / "emuplane/helm/values.yaml"))
    policy = next(
        document
        for document in documents
        if document["kind"] == "NetworkPolicy"
        and document["metadata"]["name"] == "emuplane-bootstrap"
    )
    assert policy["spec"]["policyTypes"] == ["Ingress", "Egress"]
    peers = [peer for rule in policy["spec"]["egress"] for peer in rule.get("to", [])]
    assert peers == [
        {"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "ministack"}}}
    ]
    assert any(
        rule.get("ports") == [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]
        for rule in policy["spec"]["egress"]
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_admitted_pods_carry_both_labels():
    """The NetworkPolicy peers select on the role + part-of, so every pod must carry both."""
    documents = _umbrella()
    for name, app, role in (
        ("emuplane-web", "web", "console"),
        ("emuplane-gateway", "gateway", "gateway"),
    ):
        deployment = _deployment(documents, name)
        labels = deployment["spec"]["template"]["metadata"]["labels"]
        assert labels["app.kubernetes.io/name"] == app
        assert labels["app.kubernetes.io/part-of"] == "emuplane"
        assert labels[f"emuplane.io/role-{role}"] == "true"

    job = next(document for document in documents if document["kind"] == "Job")
    assert job["metadata"]["name"].startswith("emuplane-bootstrap-")
    labels = job["spec"]["template"]["metadata"]["labels"]
    assert labels["app.kubernetes.io/name"] == "bootstrap"
    assert labels["app.kubernetes.io/part-of"] == "emuplane"
    assert labels["emuplane.io/role-bootstrap"] == "true"

    statefulset = next(
        document
        for document in _helm_template(MINISTACK, "ministack", "--namespace", "ministack")
        if document["kind"] == "StatefulSet"
    )
    labels = statefulset["spec"]["template"]["metadata"]["labels"]
    assert labels["app.kubernetes.io/name"] == "ministack"
    assert labels["app.kubernetes.io/part-of"] == "ministack"
    assert labels["emuplane.io/role-emulator"] == "true"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_split_policies_cross_the_namespace():
    documents = _helm_template(
        MINISTACK,
        "ministack",
        "--set",
        "ministack.networkPolicy.enabled=true",
        "--set-json",
        'ministack.networkPolicy.ingress=[{"from":[{"namespaceSelector":{"matchLabels":{"kubernetes.io/metadata.name":"emuplane"}},"podSelector":{"matchLabels":{"emuplane.io/role-gateway":"true","app.kubernetes.io/part-of":"emuplane"}}}],"ports":[{"protocol":"TCP","port":4566}]}]',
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

    documents = _umbrella("-f", str(INSTALLS / "emuplane/helm/values.yaml"))
    policy = next(
        document
        for document in documents
        if document["kind"] == "NetworkPolicy"
        and document["metadata"]["name"] == "emuplane-gateway"
    )
    peer = next(
        rule["to"][0]
        for rule in policy["spec"]["egress"]
        if rule.get("to")
    )
    assert peer == {
        "namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "ministack"}}
    }


def test_the_umbrella_does_not_bundle_the_emulator():
    """One Helm release is one namespace, so the emulator is its own chart and release."""
    chart = _load(UMBRELLA / "Chart.yaml")
    assert "dependencies" not in chart
    assert not (UMBRELLA / "Chart.lock").exists()
    values = _load(UMBRELLA / "values.yaml")
    assert "emulator-ministack" not in values
    assert "emulator" not in values["global"]

    split = _load(INSTALLS / "ministack/helm/values.yaml")
    peers = [
        peer
        for rule in split["ministack"]["networkPolicy"]["ingress"]
        for peer in rule["from"]
    ]
    assert all(
        peer["namespaceSelector"]["matchLabels"] == {"kubernetes.io/metadata.name": "emuplane"}
        for peer in peers
    )


def test_the_umbrella_has_one_emulator_address_for_every_component():
    """`global.backend.host` is the only store address; every workload reads it through one helper."""
    values = _load(UMBRELLA / "values.yaml")
    assert values["global"]["backend"]["host"] == ""
    assert values["global"]["backend"]["tls"] == {"enabled": False, "insecure": True}
    for block in ("web", "gateway", "bootstrap"):
        assert "backend" not in values[block], f"{block} carries its own store address again"
        assert "backendUrl" not in values[block], f"{block} carries its own store address again"
    for name in ("shared.yaml.tpl", "gateway.yaml.tpl", "bootstrap-job.yaml.tpl"):
        text = (UMBRELLA / "templates" / name).read_text(encoding="utf-8")
        assert 'include "emuplane.backendUrl"' in text, name
    for path in (UMBRELLA / "templates").glob("*.tpl"):
        assert "http://ministack:4566/_ministack/health" not in path.read_text(
            encoding="utf-8"
        ), path


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_umbrella_derives_its_addresses_and_has_one_config_pair():
    """The store address is required, the pair is one per release, and its name is a value."""

    def render(*settings):
        return _helm_template(UMBRELLA, "e", *settings)

    generated = render("--set", "global.backend.host=ministack:4566")
    config = next(document for document in generated if document["kind"] == "ConfigMap")
    assert config["data"]["EP_STORE_URL"] == "http://ministack:4566"
    gateway = _deployment(generated, "emuplane-gateway")
    assert {"configMapRef": {"name": "e-config"}} in gateway["spec"]["template"]["spec"][
        "containers"
    ][-1]["envFrom"]
    web = _deployment(generated, "emuplane-web")
    assert _env(web)["EP_CLIENT_URL"] == "http://emuplane-gateway:4571"
    # Empty names render <release>-config (release `e`); the chart owns no shared Secret.
    assert [d["metadata"]["name"] for d in generated if d["kind"] == "ConfigMap"] == ["e-config"]
    assert not [d for d in generated if d["kind"] == "Secret"]

    # `global.configMap.name` renames it for the whole release.
    named = render(
        "--set",
        "global.backend.host=ministack:4566",
        "--set",
        "global.configMap.name=shared",
    )
    configs = {d["metadata"]["name"] for d in named if d["kind"] == "ConfigMap"}
    assert configs == {"shared"}
    for name in ("emuplane-web", "emuplane-gateway"):
        pod = _deployment(named, name)["spec"]["template"]["spec"]
        refs = pod["containers"][-1]["envFrom"]
        assert {"configMapRef": {"name": "shared"}} in refs, name
        assert not any(volume["name"] == "shared-secrets" for volume in pod.get("volumes", [])), name
    job = next(document for document in named if document["kind"] == "Job")
    assert {"configMapRef": {"name": "shared"}} in job["spec"]["template"]["spec"]["containers"][-1][
        "envFrom"
    ]

    # `create: false` mounts a ConfigMap you already created instead of rendering it.
    existing = render(
        "--set",
        "global.backend.host=ministack:4566",
        "--set",
        "global.configMap.name=shared",
        "--set",
        "global.configMap.create=false",
    )
    assert not [d for d in existing if d["kind"] == "ConfigMap"]
    assert not [d for d in existing if d["kind"] == "Secret"]
    pod = _deployment(existing, "emuplane-web")["spec"]["template"]["spec"]
    assert {"configMapRef": {"name": "shared"}} in pod["containers"][-1]["envFrom"]
    assert not any(volume["name"] == "shared-secrets" for volume in pod.get("volumes", []))

    # `global.backend.tls.enabled` makes the URL https, and `insecure` controls verification.
    secure = render("--set", "global.backend.host=ministack:4566", "--set", "global.backend.tls.enabled=true")
    config = next(document for document in secure if document["kind"] == "ConfigMap")
    assert config["data"]["EP_STORE_URL"] == "https://ministack:4566"
    assert config["data"]["EP_BACKEND_TLS_VERIFY"] == "off"
    checked = render(
        "--set",
        "global.backend.host=ministack:4566",
        "--set",
        "global.backend.tls.enabled=true",
        "--set",
        "global.backend.tls.insecure=false",
    )
    config = next(document for document in checked if document["kind"] == "ConfigMap")
    assert config["data"]["EP_BACKEND_TLS_VERIFY"] == "on"
    legacy = render(
        "--set",
        "global.backend.host=ministack:4566",
        "--set",
        "global.backend.ssl.enabled=true",
        "--set",
        "global.backend.ssl.verify=true",
    )
    config = next(document for document in legacy if document["kind"] == "ConfigMap")
    assert config["data"]["EP_STORE_URL"] == "https://ministack:4566"
    assert config["data"]["EP_BACKEND_TLS_VERIFY"] == "on"
    assert "not both" in _umbrella_error(
        "--set", "global.backend.host=ministack:4566",
        "--set", "global.backend.ssl.verify=true",
        "--set", "global.backend.tls.enabled=true",
    )

    missing = subprocess.run(
        [shutil.which("helm"), "template", "e", str(UMBRELLA)],
        capture_output=True,
        text=True,
    )
    assert missing.returncode != 0
    assert "global.backend.host" in missing.stderr


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_global_values_reach_every_workload():
    """AppArmor is one global setting, and the console's gateway URL is the in-chart Service."""

    def app_armor(document):
        return document["spec"]["template"]["spec"]["securityContext"].get("appArmorProfile")

    documents = _helm_template(UMBRELLA, "e", *BACKEND)
    for name in ("emuplane-web", "emuplane-gateway"):
        assert app_armor(_deployment(documents, name)) == {"type": "RuntimeDefault"}, name
    for job in (document for document in documents if document["kind"] == "Job"):
        assert app_armor(job) == {"type": "RuntimeDefault"}, job["metadata"]["name"]

    empty = _helm_template(UMBRELLA, "e", *BACKEND, "--set", "global.appArmorProfile=")
    for name in ("emuplane-web", "emuplane-gateway"):
        assert app_armor(_deployment(empty, name)) is None, name
    for job in (document for document in empty if document["kind"] == "Job"):
        assert app_armor(job) is None, job["metadata"]["name"]
    assert "appArmorProfile" not in _load(UMBRELLA / "values.yaml")["gateway"]
    assert _env(_deployment(documents, "emuplane-web"))["EP_CLIENT_URL"] == (
        "http://emuplane-gateway:4571"
    )
    assert "clientUrl" not in _load(UMBRELLA / "values.yaml")["web"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pods_use_a_user_namespace_unless_disabled():
    """`hostUsers: false` is the hardened default; true is the cluster escape hatch."""
    documents = _umbrella()
    for name in ("emuplane-web", "emuplane-gateway"):
        assert (
            _deployment(documents, name)["spec"]["template"]["spec"]["hostUsers"] is False
        ), name
    for job in (document for document in documents if document["kind"] == "Job"):
        assert job["spec"]["template"]["spec"]["hostUsers"] is False, job["metadata"]["name"]

    opted_out = _umbrella("--set", "global.hostUsers=true")
    for name in ("emuplane-web", "emuplane-gateway"):
        assert "hostUsers" not in _deployment(opted_out, name)["spec"]["template"]["spec"], name
    for job in (document for document in opted_out if document["kind"] == "Job"):
        assert "hostUsers" not in job["spec"]["template"]["spec"], job["metadata"]["name"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_every_control_workload_pins_the_image_user_and_group():
    """The image runs as 10001; the pod spec names it so an image swap cannot drop it."""
    for document in _umbrella():
        if document["kind"] not in {"Deployment", "Job"}:
            continue
        context = document["spec"]["template"]["spec"]["securityContext"]
        assert context["runAsUser"] == 10001, document["metadata"]["name"]
        assert context["runAsGroup"] == 10001, document["metadata"]["name"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_gateway_and_emulator_have_a_startup_probe():
    """A slow start is separated from liveness, as the console already does."""
    gateway = _deployment(_umbrella(), "emuplane-gateway")
    container = next(c for c in gateway["spec"]["template"]["spec"]["containers"] if c["name"] == "gateway")
    assert container["startupProbe"]["tcpSocket"] == {"port": "gateway"}
    assert container["startupProbe"]["failureThreshold"] == 30
    statefulset = next(
        document for document in _helm_template(MINISTACK, "ministack") if document["kind"] == "StatefulSet"
    )
    emulator = next(
        c for c in statefulset["spec"]["template"]["spec"]["containers"] if c["name"] == "ministack"
    )
    assert emulator["startupProbe"]["httpGet"]["path"] == "/_ministack/health"
    assert emulator["startupProbe"]["httpGet"]["port"] == "emulator"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_an_image_digest_pins_the_reference_and_keeps_the_tag_as_a_comment():
    """A digest is the immutable reference; the tag stays beside it, like a pinned action."""
    sha = "sha256:" + "a" * 64
    sha_dind = "sha256:" + "b" * 64
    gateway_tag = _load(UMBRELLA / "values.yaml")["gateway"]["image"]["tag"]
    bootstrap_tag = _load(UMBRELLA / "values.yaml")["bootstrap"]["image"]["tag"]
    web_tag = _load(UMBRELLA / "values.yaml")["web"]["image"]["tag"]
    web_digest = _load(UMBRELLA / "values.yaml")["web"]["image"]["digest"]
    emu_sha = "sha256:" + "c" * 64
    result = subprocess.run(
        [
            shutil.which("helm"), "template", "emuplane", str(UMBRELLA), *BACKEND,
            "--set-string", f"gateway.image.digest={sha}",
            "--set-string", f"bootstrap.image.digest={emu_sha}",
        ],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stderr
    assert f'image: "ghcr.io/mathewmusango/emuplane/gateway@{sha}" # {gateway_tag}' in result.stdout
    assert f'image: "ghcr.io/mathewmusango/emuplane/bootstrap@{emu_sha}" # {bootstrap_tag}' in result.stdout
    if web_digest:
        assert f'image: "ghcr.io/mathewmusango/emuplane/web@{web_digest}" # {web_tag}' in result.stdout
    else:
        assert f'image: "ghcr.io/mathewmusango/emuplane/web:{web_tag}"' in result.stdout
    fallback = subprocess.run(
        [
            shutil.which("helm"), "template", "emuplane", str(UMBRELLA), *BACKEND,
            "--set-string", "web.image.digest=",
        ],
        capture_output=True, text=True,
    )
    assert fallback.returncode == 0, fallback.stderr
    assert f'image: "ghcr.io/mathewmusango/emuplane/web:{web_tag}"' in fallback.stdout
    # A digest change must rename the immutable Job, so the first-setup runs again.
    def jobs(*settings):
        return sorted(d["metadata"]["name"] for d in _umbrella(*settings) if d["kind"] == "Job")
    assert not (set(jobs()) & set(jobs("--set-string", f"bootstrap.image.digest={emu_sha}")))

    tag = _load(MINISTACK / "values.yaml")["ministack"]["image"]["tag"]
    dind_tag = _load(MINISTACK / "values.yaml")["ministack"]["dind"]["image"]["tag"]
    result = subprocess.run(
        [
            shutil.which("helm"), "template", "ministack", str(MINISTACK),
            "--set", "ministack.dind.enabled=true",
            "--set-string", f"ministack.image.digest={sha}",
            "--set-string", f"ministack.dind.image.digest={sha_dind}",
        ],
        capture_output=True, text=True,
    )
    assert result.returncode == 0, result.stderr
    assert f'image: "docker.io/ministackorg/ministack@{sha}" # {tag}' in result.stdout
    assert f'image: "docker@{sha_dind}" # {dind_tag}' in result.stdout


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_pod_security_change_renames_the_jobs():
    """A Job's pod template is immutable, so its name hash must cover the security contexts."""

    def job_names(*settings):
        return sorted(
            document["metadata"]["name"]
            for document in _umbrella(*settings)
            if document["kind"] == "Job"
        )

    default = job_names()
    assert len(default) == 2
    for setting in (
        "bootstrap.podSecurityContext.runAsUser=20002",
        "global.appArmorProfile=Unconfined",
    ):
        changed = job_names("--set", setting)
        assert len(changed) == 2
        assert set(default) & set(changed) == set(), setting


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_common_labels_and_pod_labels_land_where_they_are_asked_for():
    """`global.commonLabels` is on every resource; pod labels only on the pods, never a selector."""
    app_version = str(_load(UMBRELLA / "Chart.yaml")["appVersion"])
    documents = _helm_template(
        UMBRELLA,
        "e",
        *BACKEND,
        "--set",
        "global.commonLabels.team=platform",
        "--set",
        "global.podLabels.tier=control",
    )
    config = next(document for document in documents if document["kind"] == "ConfigMap")
    assert config["metadata"]["labels"] == {
        "app.kubernetes.io/name": "emuplane",
        "app.kubernetes.io/component": "config",
        "app.kubernetes.io/part-of": "emuplane",
        "app.kubernetes.io/instance": "e",
        "app.kubernetes.io/version": app_version,
        "app.kubernetes.io/managed-by": "Helm",
        "team": "platform",
    }
    deployment = _deployment(documents, "emuplane-web")
    assert deployment["spec"]["selector"]["matchLabels"] == {"app.kubernetes.io/name": "web"}
    pod = deployment["spec"]["template"]["metadata"]["labels"]
    assert pod["tier"] == "control"
    assert pod["team"] == "platform"
    assert pod["app.kubernetes.io/version"] == app_version
    assert pod["app.kubernetes.io/component"] == "console"
    assert pod["app.kubernetes.io/instance"] == "e"
    assert pod["app.kubernetes.io/managed-by"] == "Helm"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_workload_can_override_its_pod_labels():
    """A per-workload pod label wins per key; pull secrets are one global setting."""
    documents = _helm_template(
        UMBRELLA,
        "e",
        *BACKEND,
        "--set",
        "global.podLabels.tier=control",
        "--set",
        "web.podLabels.tier=console",
        "--set",
        "global.imagePullSecrets[0].name=shared",
    )
    web = _deployment(documents, "emuplane-web")["spec"]["template"]
    assert web["metadata"]["labels"]["tier"] == "console"
    assert web["spec"]["imagePullSecrets"] == [{"name": "shared"}]
    gateway = _deployment(documents, "emuplane-gateway")["spec"]["template"]
    assert gateway["metadata"]["labels"]["tier"] == "control"
    assert gateway["spec"]["imagePullSecrets"] == [{"name": "shared"}]

    job = next(document for document in documents if document["kind"] == "Job")
    assert job["spec"]["template"]["spec"]["imagePullSecrets"] == [{"name": "shared"}]
    assert "imagePullSecrets" not in _load(UMBRELLA / "values.yaml")["gateway"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_workload_takes_extra_env_and_the_job_takes_pod_annotations():
    """Every pod takes extra env/from, and the bootstrap Job also takes pod annotations."""
    documents = _helm_template(
        UMBRELLA,
        "e",
        *BACKEND,
        "--set",
        "web.extraEnv[0].name=WEB_FLAG",
        "--set-string",
        "web.extraEnv[0].value=1",
        "--set",
        "gateway.extraEnvFrom[0].configMapRef.name=extra",
        "--set-json",
        'bootstrap.podAnnotations={"example.com/note":"setup"}',
    )
    web = _deployment(documents, "emuplane-web")["spec"]["template"]["spec"]["containers"][0]
    assert {item["name"]: item.get("value") for item in web["env"]}["WEB_FLAG"] == "1"
    gateway = _deployment(documents, "emuplane-gateway")["spec"]["template"]["spec"]["containers"][0]
    assert {"configMapRef": {"name": "extra"}} in gateway["envFrom"]
    job = next(document for document in documents if document["kind"] == "Job")
    assert job["spec"]["template"]["metadata"]["annotations"]["example.com/note"] == "setup"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_every_workload_takes_extra_volumes_and_mounts():
    for workload in ("web", "gateway", "bootstrap"):
        documents = _umbrella(
            "--set-json",
            f'{workload}.extraVolumes=[{{"name":"ca","configMap":{{"name":"internal-root-ca"}}}}]',
            "--set-json",
            f'{workload}.extraVolumeMounts=[{{"name":"ca","mountPath":"/etc/ssl/emuplane","readOnly":true}}]',
        )
        if workload == "bootstrap":
            pod = next(document for document in documents if document["kind"] == "Job")[
                "spec"
            ]["template"]["spec"]
        else:
            pod = _deployment(documents, f"emuplane-{workload}")["spec"]["template"]["spec"]
        container = pod["containers"][-1]
        assert {"name": "ca", "configMap": {"name": "internal-root-ca"}} in pod["volumes"]
        assert {
            "name": "ca",
            "mountPath": "/etc/ssl/emuplane",
            "readOnly": True,
        } in container["volumeMounts"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_monitoring_tls_verify_renders_the_otlp_tls_gate():
    base = (
        "--set", "monitoring.endpoint=https://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
    )
    config = next(
        document for document in _umbrella(*base) if document["kind"] == "ConfigMap"
    )
    assert config["data"]["EP_OTEL_TLS_VERIFY"] == "on"
    documents = _umbrella(*base, "--set", "monitoring.tlsVerify=false")
    config = next(
        document for document in documents if document["kind"] == "ConfigMap"
    )
    assert config["data"]["EP_OTEL_TLS_VERIFY"] == "off"


def test_ministack_is_immune_to_the_gateway_service_links():
    """Kubernetes injects GATEWAY_PORT from the `gateway` Service; the emulator reads it."""
    sources = [
        MINISTACK / "templates/statefulset.yaml.tpl",
    ]
    for path in sources:
        text = path.read_text(encoding="utf-8")
        assert "enableServiceLinks: false" in text, path
        assert "name: GATEWAY_PORT" in text, path


def test_the_chart_does_not_choose_its_namespace():
    """Helm installs into the release namespace; a chart that creates one strands it in `default`."""
    values = _load(UMBRELLA / "values.yaml")
    assert "namespace" not in values
    assert "createNamespace" not in values
    assert not (UMBRELLA / "templates/namespace.yaml.tpl").exists()


def test_every_chart_declares_the_supported_kubernetes_floor():
    """The pod-level appArmorProfile field needs 1.30, and both charts move together."""
    for chart in _charts():
        assert _load(chart / "Chart.yaml")["kubeVersion"] == ">=1.30.0-0", chart


def test_every_chart_carries_a_timezone():
    """One IANA default, and every rendered workload actually exports TZ."""
    values = {chart.name: _load(chart / "values.yaml") for chart in _charts()}
    assert values["emuplane"]["global"]["timezone"] == "UTC"
    assert values["ministack"]["ministack"]["timezone"] == "UTC"
    umbrella = "".join(
        path.read_text(encoding="utf-8") for path in (UMBRELLA / "templates").glob("*.tpl")
    )
    assert "TZ:" in umbrella
    assert "name: TZ" in (MINISTACK / "templates/statefulset.yaml.tpl").read_text(encoding="utf-8")


def test_every_chart_carries_the_publisher_metadata():
    """Artifact Hub reads these; every chart names the same publisher and a shipped icon."""
    image_root = "https://mathewmusango.github.io/emuplane/img/"
    for chart in _charts():
        manifest = _load(chart / "Chart.yaml")
        assert manifest["home"] == "https://mathewmusango.github.io/emuplane/", chart
        icon = manifest["icon"]
        assert icon.startswith(image_root), chart
        assert (ROOT / "site/static/img" / icon[len(image_root):]).is_file(), chart
        assert manifest["maintainers"] == [
            {"name": "Mathew Musango", "url": "https://mathewmusango.github.io/my-portfolio/"}
        ], chart
        links = manifest["annotations"]["artifacthub.io/links"]
        for link in ("documentation", "source", "support"):
            assert f"- name: {link}" in links, chart


def test_every_chart_lists_its_images_for_artifact_hub():
    """Artifact Hub scans the images named in the annotation, not the templated values."""
    expected = {
        "emuplane": {
            "ghcr.io/mathewmusango/emuplane/web",
            "ghcr.io/mathewmusango/emuplane/gateway",
            "ghcr.io/mathewmusango/emuplane/bootstrap",
        },
        "ministack": {"docker.io/ministackorg/ministack"},
    }
    versions = json.loads((ROOT / "site" / "versions.json").read_text(encoding="utf-8"))
    for directory in _charts():
        manifest = _load(directory / "Chart.yaml")
        listed = manifest["annotations"]["artifacthub.io/images"]
        images = {line.split("image:", 1)[1].strip() for line in listed.splitlines() if "image:" in line}
        assert {image.rsplit(":", 1)[0] for image in images} == expected[directory.name], directory
        if directory.name == "emuplane":
            assert all(image.endswith(f":{versions[0]}") for image in images), directory
        else:
            tag = _load(directory / "values.yaml")["ministack"]["image"]["tag"]
            assert images == {f"docker.io/ministackorg/ministack:{tag}"}, directory


def test_every_chart_shares_the_search_keywords():
    """One searchable set, plus each chart's own facet."""
    shared = {"aws", "emulator", "mock", "testing", "local-development", "kubernetes"}
    for chart in _charts():
        keywords = set(_load(chart / "Chart.yaml")["keywords"])
        assert shared <= keywords, chart
        assert keywords - shared, f"{chart.name} has no specific keyword"


def test_every_chart_is_named_for_the_repository():
    """A chart published to a shared index cannot be called `web` or `full`."""
    for directory in _charts():
        chart = _load(directory / "Chart.yaml")
        assert chart["name"] == directory.name, directory


def test_every_chart_moves_with_the_release():
    """One version for both charts, so a published set is internally consistent."""
    versions = json.loads((ROOT / "site" / "versions.json").read_text(encoding="utf-8"))
    charts = _charts()
    assert {chart.name for chart in charts} == {"emuplane", "ministack"}
    for directory in charts:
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
    for chart in _charts():
        settings = BACKEND if chart.name == "emuplane" else ()
        result = subprocess.run(
            [shutil.which("helm"), "lint", str(chart), *settings],
            capture_output=True,
            text=True,
        )
        assert result.returncode == 0, chart.name + result.stderr


def test_every_published_chart_has_a_readme():
    """Artifact Hub shows the chart's README on its package page, so the package must carry one."""
    for chart in _charts():
        readme = (chart / "README.md").read_text(encoding="utf-8")
        assert readme, chart
        assert "helm install" in readme, chart
        assert f"oci://ghcr.io/mathewmusango/charts/{chart.name}" in readme, chart


def test_the_release_pushes_the_charts_to_the_oci_registry():
    """The tag publishes the charts as OCI artifacts, which is the primary install path."""
    workflow = _load(ROOT / ".github" / "workflows" / "release.yml")
    assert workflow["jobs"]["charts"]["permissions"]["packages"] == "write"
    assert workflow["jobs"]["charts"]["permissions"]["id-token"] == "write"
    text = (ROOT / ".github" / "workflows" / "release.yml").read_text(encoding="utf-8")
    assert "--destination dist/charts" in text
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
    """The chart knows the emulator's address, not its network: the operator supplies the egress."""
    documents = _umbrella("-f", str(INSTALLS / "emuplane/helm/values.yaml"))
    policies = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "NetworkPolicy"
    }
    for name in ("emuplane-gateway", "emuplane-bootstrap"):
        assert any(
            rule.get("ports") == [{"protocol": "TCP", "port": 4566}]
            and any("namespaceSelector" in peer for peer in rule.get("to", []))
            for rule in policies[name]["spec"]["egress"]
        ), name
    assert any(
        "wait-for-ministack" in path.read_text(encoding="utf-8")
        for path in (UMBRELLA / "templates").glob("*.tpl")
    ), "no workload waits for MiniStack"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_every_wait_loop_logs_and_compiles():
    """`wait-for-` says what it is doing, and the rendered script is valid Python."""
    seen = 0
    for chart in _charts():
        settings = BACKEND if chart.name == "emuplane" else ()
        for document in _helm_template(chart, chart.name, *settings):
            if document["kind"] not in {"Job", "Deployment"}:
                continue
            pod = document["spec"]["template"]["spec"]
            for container in pod.get("initContainers", []):
                if not container["name"].startswith("wait-for-"):
                    continue
                script = container["command"][-1]
                compile(script, container["name"], "exec")
                assert "flush=True" in script, chart.name
                seen += 1
    # The Job waits for MiniStack, the gateway for MiniStack and the store, the console for the gateway.
    assert seen == 4


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_token_job_script_compiles_and_reports():
    """The generated-Secret Job runs inline Python, so it must be valid and say what it did."""
    job = next(
        document
        for document in _umbrella()
        if document["kind"] == "Job" and "tokens" in document["metadata"]["name"]
    )
    script = job["spec"]["template"]["spec"]["containers"][0]["command"][-1]
    compile(script, "tokens", "exec")
    assert "flush=True" in script
    assert "KUBERNETES_SERVICE_HOST" in script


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
    values = _load(MINISTACK / "values.yaml")
    assert values["ministack"]["namespace"]["podSecurityEnforce"] == "privileged"


def test_the_umbrella_has_one_policy_source():
    """`global.networkPolicy` is the baseline; each workload adds its own rules."""
    values = _load(UMBRELLA / "values.yaml")
    assert "networkPolicy" not in values, "a second top-level rule set"
    policy = values["global"]["networkPolicy"]
    assert policy["enabled"] is False
    assert policy["provider"] == "default"
    assert policy["policyTypes"] == ["Ingress", "Egress"]
    # Default-deny: no baseline ingress, DNS only on egress.
    assert policy["ingress"] == []
    assert policy["egress"] == [
        {"ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]}
    ]
    # The workload blocks only add rules; the switch and provider stay global.
    for name in ("web", "gateway", "bootstrap"):
        workload = values[name]["networkPolicy"]
        assert "enabled" not in workload, name
        assert "provider" not in workload, name
        assert "policyTypes" not in workload, name
    template = (UMBRELLA / "templates" / "networkpolicy.yaml.tpl").read_text(encoding="utf-8")
    assert 'dig "networkPolicy" (dict) $global' in template
    assert "$base.enabled" in template


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_one_baseline_renders_least_privilege_per_workload():
    """Default-deny reaches each workload with only the traffic it needs."""
    documents = _umbrella("--set", "global.networkPolicy.enabled=true")
    policies = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "NetworkPolicy"
    }
    assert set(policies) == {"emuplane-gateway", "emuplane-web", "emuplane-bootstrap"}
    dns = {"ports": [{"protocol": "UDP", "port": 53}, {"protocol": "TCP", "port": 53}]}
    for document in policies.values():
        assert document["spec"]["policyTypes"] == ["Ingress", "Egress"]
        assert dns in document["spec"]["egress"]

    selectors = {
        name: document["spec"]["podSelector"]["matchLabels"]
        for name, document in policies.items()
    }
    assert selectors["emuplane-web"]["emuplane.io/role-console"] == "true"
    assert selectors["emuplane-gateway"]["emuplane.io/role-gateway"] == "true"
    assert selectors["emuplane-bootstrap"]["emuplane.io/role-bootstrap"] == "true"

    web = policies["emuplane-web"]["spec"]
    assert web["ingress"] == [{"ports": [{"protocol": "TCP", "port": 4570}]}]
    assert any(rule.get("ports") == [{"protocol": "TCP", "port": 4571}] for rule in web["egress"])

    # The emulator is not this chart's to know: without an operator rule, egress is DNS only.
    gateway = policies["emuplane-gateway"]["spec"]
    assert gateway["ingress"] == [{"ports": [{"protocol": "TCP", "port": 4571}]}]
    assert gateway["egress"] == [dns]

    bootstrap = policies["emuplane-bootstrap"]["spec"]
    assert bootstrap["ingress"] == []
    assert bootstrap["egress"] == [dns]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_cilium_provider_ships_the_same_least_privilege_defaults():
    """`provider: cilium` renders the per-workload rules in Cilium's shape, not just DNS."""
    documents = _umbrella(
        "--set",
        "global.networkPolicy.enabled=true",
        "--set",
        "global.networkPolicy.provider=cilium",
    )
    policies = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "CiliumNetworkPolicy"
    }
    assert set(policies) == {"emuplane-web", "emuplane-gateway", "emuplane-bootstrap"}

    web = policies["emuplane-web"]["spec"]
    assert {"toPorts": [{"ports": [{"port": "4570", "protocol": "TCP"}]}]} in web["ingress"]
    assert any(
        rule.get("toPorts") == [{"ports": [{"port": "4571", "protocol": "TCP"}]}]
        for rule in web["egress"]
    )

    gateway = policies["emuplane-gateway"]["spec"]
    assert {"toPorts": [{"ports": [{"port": "4571", "protocol": "TCP"}]}]} in gateway["ingress"]
    assert not any(
        rule.get("toPorts") == [{"ports": [{"port": "4566", "protocol": "TCP"}]}]
        for rule in gateway["egress"]
    )

    bootstrap = policies["emuplane-bootstrap"]["spec"]
    assert bootstrap["ingress"] == []
    assert not any(
        rule.get("toPorts") == [{"ports": [{"port": "4566", "protocol": "TCP"}]}]
        for rule in bootstrap["egress"]
    )

    dns = {
        "toPorts": [
            {
                "ports": [
                    {"port": "53", "protocol": "UDP"},
                    {"port": "53", "protocol": "TCP"},
                ],
                "rules": {"dns": [{"matchPattern": "*"}]},
            }
        ]
    }
    for policy in policies.values():
        assert dns in policy["spec"]["egress"], "a bare DNS rule cannot fill the FQDN cache"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_configured_mail_relay_joins_only_the_console_egress():
    """`global.mail.host` opens the relay for the workload that sends mail."""
    documents = _umbrella(
        "--set",
        "global.networkPolicy.enabled=true",
        "--set",
        "global.networkPolicy.provider=cilium",
        "--set",
        "global.mail.host=smtp.example.com",
        "--set",
        "global.mail.port=587",
    )
    policies = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "CiliumNetworkPolicy"
    }
    mail = {
        "toFQDNs": [{"matchName": "smtp.example.com"}],
        "toPorts": [{"ports": [{"port": "587", "protocol": "TCP"}]}],
    }
    assert mail in policies["emuplane-web"]["spec"]["egress"]
    for name in ("emuplane-gateway", "emuplane-bootstrap"):
        assert mail not in policies[name]["spec"]["egress"]

    documents = _umbrella(
        "--set",
        "global.networkPolicy.enabled=true",
        "--set",
        "global.mail.host=smtp.example.com",
        "--set",
        "global.mail.port=587",
    )
    policies = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "NetworkPolicy"
    }
    relay = {"ports": [{"protocol": "TCP", "port": 587}]}
    assert relay in policies["emuplane-web"]["spec"]["egress"]
    for name in ("emuplane-gateway", "emuplane-bootstrap"):
        assert relay not in policies[name]["spec"]["egress"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_mail_is_not_opened_without_a_relay():
    """No `global.mail.host` means no relay egress in either policy shape."""
    documents = _umbrella(
        "--set",
        "global.networkPolicy.enabled=true",
        "--set",
        "global.networkPolicy.provider=cilium",
    )
    web = next(
        document
        for document in documents
        if document["kind"] == "CiliumNetworkPolicy"
        and document["metadata"]["name"] == "emuplane-web"
    )
    assert not any(rule.get("toFQDNs") for rule in web["spec"]["egress"])

    documents = _umbrella("--set", "global.networkPolicy.enabled=true")
    web = next(
        document
        for document in documents
        if document["kind"] == "NetworkPolicy"
        and document["metadata"]["name"] == "emuplane-web"
    )
    assert not any(
        port.get("port") == 587 for rule in web["spec"]["egress"] for port in rule.get("ports", [])
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_supplied_mail_rule_is_not_duplicated():
    """An operator rule that names the relay is kept once, not appended to."""
    documents = _umbrella(
        "--set",
        "global.networkPolicy.enabled=true",
        "--set",
        "global.networkPolicy.provider=cilium",
        "--set",
        "global.mail.host=smtp.example.com",
        "--set-json",
        'global.networkPolicy.cilium.egress=[{"toFQDNs":[{"matchName":"smtp.example.com"}],'
        '"toPorts":[{"ports":[{"port":"587","protocol":"TCP"}]}]}]',
    )
    web = next(
        document
        for document in documents
        if document["kind"] == "CiliumNetworkPolicy"
        and document["metadata"]["name"] == "emuplane-web"
    )
    matches = [
        rule
        for rule in web["spec"]["egress"]
        if any(fqdn.get("matchName") == "smtp.example.com" for fqdn in rule.get("toFQDNs", []))
    ]
    assert len(matches) == 1


def test_the_console_calls_through_the_gateway_and_reads_the_store_directly():
    """The console's client calls go through the gateway; its store reads are direct."""
    web = (UMBRELLA / "templates/web.yaml.tpl").read_text(encoding="utf-8")
    assert 'socket.create_connection(("emuplane-gateway", 4571)' in web
    assert "wait-for-ministack" not in web
    web_egress = _load(UMBRELLA / "values.yaml")["web"]["networkPolicy"]["egress"]
    peers = [peer for rule in web_egress for peer in rule.get("to", [])]
    assert all(
        peer["podSelector"]["matchLabels"]["emuplane.io/role-gateway"] == "true"
        for peer in peers
    ), "the console's client egress peer is the gateway"
    ingress = _load(INSTALLS / "ministack/helm/values.yaml")["ministack"]["networkPolicy"]["ingress"]
    peers = [peer for rule in ingress for peer in rule.get("from", [])]
    assert [peer["podSelector"]["matchLabels"] for peer in peers] == [
        {"emuplane.io/role-gateway": "true", "app.kubernetes.io/part-of": "emuplane"},
        {"emuplane.io/role-bootstrap": "true", "app.kubernetes.io/part-of": "emuplane"},
    ]
    assert len(peers) == 2, "the gateway and Job reach the emulator; the console goes via the gateway"


def test_each_workload_carries_its_networkpolicy_defaults():
    """Every workload's policy is a value pair in `values.yaml`, in both syntaxes."""
    values = _load(UMBRELLA / "values.yaml")
    for name in ("web", "gateway", "bootstrap"):
        block = values[name]["networkPolicy"]
        assert "ingress" in block and "egress" in block, name
        assert "ingress" in block["cilium"] and "egress" in block["cilium"], name

    # The emulator peer is not a chart default: an operator rule supplies it, so no value
    # names the emulator and the chart knows only `global.backend.host`.
    assert "namespace" not in values["global"]["backend"]
    for name in ("gateway", "bootstrap"):
        assert values[name]["networkPolicy"]["egress"] == [], name
        assert values[name]["networkPolicy"]["cilium"]["egress"] == [], name
    install = _load(INSTALLS / "emuplane/helm/values.yaml")
    for name in ("gateway", "bootstrap"):
        rule = install[name]["networkPolicy"]["egress"][0]
        assert rule["ports"] == [{"protocol": "TCP", "port": 4566}]
        assert rule["to"] == [
            {"namespaceSelector": {"matchLabels": {"kubernetes.io/metadata.name": "ministack"}}}
        ]
        assert install[name]["networkPolicy"]["cilium"]["egress"][0]["toEndpoints"] == [
            {"matchLabels": {"k8s:io.kubernetes.pod.namespace": "ministack"}}
        ]


def test_the_control_chart_carries_no_emulator_label_knowledge():
    """The emulator is a namespace and a port to this chart; its pod labels are its own."""
    for path in sorted(UMBRELLA.rglob("*")):
        if path.is_file() and path.suffix in {".yaml", ".tpl", ".json"}:
            assert "role-emulator" not in path.read_text(encoding="utf-8"), path


def test_the_exposure_block_is_the_only_public_host():
    """`exposure.host` names the one public host; there is no `global.host` duplicate."""
    values = _load(UMBRELLA / "values.yaml")
    assert "host" not in values["global"]
    assert values["exposure"]["host"] == ""
    helper = (UMBRELLA / "templates" / "_helpers.tpl").read_text(encoding="utf-8")
    assert 'dig "host" "" (.Values.global' not in helper


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_stdout_logging_is_global_and_per_service():
    default = _umbrella()
    for name in ("emuplane-web", "emuplane-gateway"):
        assert "EP_LOG_STDOUT" not in _env(_deployment(default, name))
    everyone = _umbrella("--set", "global.logs.stdout=false")
    for name in ("emuplane-web", "emuplane-gateway"):
        assert _env(_deployment(everyone, name))["EP_LOG_STDOUT"] == "off"
    one = _umbrella("--set", "gateway.logs.stdout=false")
    assert "EP_LOG_STDOUT" not in _env(_deployment(one, "emuplane-web"))
    assert _env(_deployment(one, "emuplane-gateway"))["EP_LOG_STDOUT"] == "off"
    restored = _umbrella(
        "--set", "global.logs.stdout=false", "--set", "web.logs.stdout=true"
    )
    assert "EP_LOG_STDOUT" not in _env(_deployment(restored, "emuplane-web"))
    assert _env(_deployment(restored, "emuplane-gateway"))["EP_LOG_STDOUT"] == "off"


def test_pull_annotations_only_add_prometheus_annotations():
    documents = _umbrella("--set", "monitoring.metrics.pull.method=annotations")
    for name, port in (("emuplane-web", "4570"), ("emuplane-gateway", "4571")):
        annotations = _deployment(documents, name)["spec"]["template"]["metadata"][
            "annotations"
        ]
        assert annotations["prometheus.io/scrape"] == "true"
        assert annotations["prometheus.io/path"] == "/metrics"
        assert annotations["prometheus.io/port"] == port
    assert not [document for document in documents if document["kind"] == "PodMonitor"]
    assert not [document for document in documents if document["kind"] == "ServiceMonitor"]
    plain = _umbrella()
    for name in ("emuplane-web", "emuplane-gateway"):
        annotations = _deployment(plain, name)["spec"]["template"]["metadata"][
            "annotations"
        ]
        assert "prometheus.io/scrape" not in annotations


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pull_pod_monitor_renders_one_monitor_per_workload():
    documents = _umbrella(
        "--set", "monitoring.metrics.pull.method=podMonitor",
        "--set", "monitoring.metrics.pull.labels.release=monitoring",
        "--set", "monitoring.metrics.pull.interval=15s",
        "--set", "monitoring.metrics.pull.scrapeTimeout=5s",
    )
    monitors = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "PodMonitor"
    }
    assert set(monitors) == {"emuplane-web", "emuplane-gateway"}
    for workload in ("web", "gateway"):
        monitor = monitors[f"emuplane-{workload}"]
        assert monitor["spec"]["selector"]["matchLabels"] == {
            "app.kubernetes.io/name": workload,
            "app.kubernetes.io/part-of": "emuplane",
        }
        endpoint = monitor["spec"]["podMetricsEndpoints"][0]
        assert endpoint["port"] == workload
        assert endpoint["path"] == "/metrics"
        assert endpoint["interval"] == "15s"
        assert endpoint["scrapeTimeout"] == "5s"
        assert "authorization" not in endpoint
        assert monitor["metadata"]["labels"]["release"] == "monitoring"
    for name in ("emuplane-web", "emuplane-gateway"):
        annotations = _deployment(documents, name)["spec"]["template"]["metadata"][
            "annotations"
        ]
        assert "prometheus.io/scrape" not in annotations


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pull_service_monitor_renders_one_monitor_per_workload():
    documents = _umbrella(
        "--set", "monitoring.metrics.pull.method=serviceMonitor",
        "--set", "monitoring.metrics.pull.labels.release=monitoring",
        "--set", "monitoring.metrics.pull.interval=15s",
        "--set", "monitoring.metrics.pull.scrapeTimeout=5s",
    )
    monitors = {
        document["metadata"]["name"]: document
        for document in documents
        if document["kind"] == "ServiceMonitor"
    }
    assert set(monitors) == {"emuplane-web", "emuplane-gateway"}
    for workload in ("web", "gateway"):
        monitor = monitors[f"emuplane-{workload}"]
        assert monitor["spec"]["selector"]["matchLabels"] == {
            "app.kubernetes.io/name": workload,
            "app.kubernetes.io/part-of": "emuplane",
        }
        endpoint = monitor["spec"]["endpoints"][0]
        assert endpoint["port"] == workload
        assert endpoint["path"] == "/metrics"
        assert endpoint["interval"] == "15s"
        assert endpoint["scrapeTimeout"] == "5s"
        assert "authorization" not in endpoint
        assert monitor["metadata"]["labels"]["release"] == "monitoring"
    assert not [document for document in documents if document["kind"] == "PodMonitor"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pull_requires_exactly_one_method():
    assert "monitoring.metrics.pull.method must be" in _umbrella_error(
        "--set", "monitoring.metrics.pull.method=both"
    )
    assert "cannot both be true" in _umbrella_error(
        "--set", "monitoring.metrics.scrapeAnnotations=true",
        "--set", "monitoring.metrics.podMonitor.enabled=true",
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_metrics_monitors_use_the_metrics_token():
    for method, kind, key in (
        ("podMonitor", "PodMonitor", "podMetricsEndpoints"),
        ("serviceMonitor", "ServiceMonitor", "endpoints"),
    ):
        documents = _umbrella(
            "--set", f"monitoring.metrics.pull.method={method}",
            "--set", "monitoring.metrics.pull.token=secret-token",
        )
        monitor = next(document for document in documents if document["kind"] == kind)
        assert monitor["spec"][key][0]["authorization"] == {
            "type": "Bearer",
            "credentials": {"name": "emuplane-metrics-token", "key": "token"},
        }
        custom = _umbrella(
            "--set", f"monitoring.metrics.pull.method={method}",
            "--set", "monitoring.metrics.pull.tokenSecret=my-token",
            "--set", "monitoring.metrics.pull.tokenKey=metrics",
        )
        monitor = next(document for document in custom if document["kind"] == kind)
        assert monitor["spec"][key][0]["authorization"]["credentials"] == {
            "name": "my-token",
            "key": "metrics",
        }


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pull_metrics_can_push_logs_and_traces():
    documents = _umbrella(
        "--set", "monitoring.metrics.pull.method=podMonitor",
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.traces.otlp.enabled=true",
    )
    data = next(document for document in documents if document["kind"] == "ConfigMap")["data"]
    assert data["OTEL_METRICS_EXPORTER"] == "none"
    assert data["OTEL_LOGS_EXPORTER"] == "otlp"
    assert data["OTEL_TRACES_EXPORTER"] == "otlp"
    assert [document for document in documents if document["kind"] == "PodMonitor"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_headers_come_from_a_secret_when_named():
    documents = _umbrella(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.headersSecret=otel-headers",
        "--set", "monitoring.headersKey=creds",
    )
    data = next(document for document in documents if document["kind"] == "ConfigMap")["data"]
    assert "OTEL_EXPORTER_OTLP_HEADERS" not in data
    for name in ("emuplane-web", "emuplane-gateway"):
        env = _deployment(documents, name)["spec"]["template"]["spec"]["containers"][0]["env"]
        headers = next(item for item in env if item["name"] == "OTEL_EXPORTER_OTLP_HEADERS")
        assert headers["valueFrom"] == {
            "secretKeyRef": {"name": "otel-headers", "key": "creds"}
        }
    inline = _umbrella(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.headers=Authorization=Bearer test",
    )
    data = next(document for document in inline if document["kind"] == "ConfigMap")["data"]
    assert data["OTEL_EXPORTER_OTLP_HEADERS"] == "Authorization=Bearer test"
    per_signal = _umbrella(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.traces.otlp.enabled=true",
        "--set", "monitoring.headers=Authorization=Bearer shared",
        "--set", "monitoring.traces.otlp.headersSecret=tempo-headers",
    )
    data = next(document for document in per_signal if document["kind"] == "ConfigMap")["data"]
    assert data["OTEL_EXPORTER_OTLP_HEADERS"] == "Authorization=Bearer shared"
    assert "OTEL_EXPORTER_OTLP_TRACES_HEADERS" not in data
    env = _deployment(per_signal, "emuplane-web")["spec"]["template"]["spec"]["containers"][0]["env"]
    traces = next(item for item in env if item["name"] == "OTEL_EXPORTER_OTLP_TRACES_HEADERS")
    assert traces["valueFrom"] == {
        "secretKeyRef": {"name": "tempo-headers", "key": "OTEL_EXPORTER_OTLP_HEADERS"}
    }
    inline_signal = _umbrella(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.logs.otlp.headers=X-Scope-OrgID=tenant",
    )
    data = next(document for document in inline_signal if document["kind"] == "ConfigMap")["data"]
    assert data["OTEL_EXPORTER_OTLP_LOGS_HEADERS"] == "X-Scope-OrgID=tenant"
    assert "cannot both be set" in _umbrella_error(
        "--set", "monitoring.headers=Authorization=Bearer test",
        "--set", "monitoring.headersSecret=otel-headers",
    )
    assert "cannot both be set" in _umbrella_error(
        "--set", "monitoring.logs.otlp.headers=X-Scope-OrgID=tenant",
        "--set", "monitoring.logs.otlp.headersSecret=loki-headers",
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_pull_metrics_ignores_the_shared_push_endpoint():
    documents = _umbrella(
        "--set", "monitoring.metrics.pull.method=annotations",
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
    )
    data = next(document for document in documents if document["kind"] == "ConfigMap")["data"]
    assert data["OTEL_EXPORTER_OTLP_ENDPOINT"] == "http://collector:4318"
    assert data["OTEL_METRICS_EXPORTER"] == "none"
    assert "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT" not in data
    assert data["OTEL_LOGS_EXPORTER"] == "otlp"
    assert data["OTEL_TRACES_EXPORTER"] == "none"
    assert "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT" not in data


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_a_push_signal_requires_an_endpoint_and_http_json():
    assert "monitoring.metrics.push is enabled but has no endpoint" in _umbrella_error(
        "--set", "monitoring.metrics.push.enabled=true"
    )
    assert "monitoring.logs.otlp is enabled but has no endpoint" in _umbrella_error(
        "--set", "monitoring.logs.otlp.enabled=true"
    )
    assert "monitoring.traces.otlp is enabled but has no endpoint" in _umbrella_error(
        "--set", "monitoring.traces.otlp.enabled=true"
    )
    assert "monitoring.protocol must be http/json" in _umbrella_error(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.metrics.push.enabled=true",
        "--set", "monitoring.protocol=grpc",
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_legacy_monitoring_values_map_to_the_new_sections():
    pull = _umbrella(
        "--set", "monitoring.metrics.token=legacy-token",
        "--set", "monitoring.metrics.podMonitor.enabled=true",
    )
    assert next(d for d in pull if d["kind"] == "PodMonitor")
    secret = next(
        d for d in pull if d["kind"] == "Secret" and d["metadata"]["name"] == "emuplane-metrics-token"
    )
    assert secret["stringData"] == {"token": "legacy-token"}
    push = _umbrella(
        "--set", "monitoring.otel.endpoint=http://collector:4318",
    )
    data = next(d for d in push if d["kind"] == "ConfigMap")["data"]
    assert data["OTEL_EXPORTER_OTLP_ENDPOINT"] == "http://collector:4318"
    assert data["OTEL_METRICS_EXPORTER"] == "otlp"
    assert "monitoring.otel cannot be combined" in _umbrella_error(
        "--set", "monitoring.otel.endpoint=http://collector:4318",
        "--set", "monitoring.traces.otlp.enabled=true",
    )
    assert "legacy monitoring.metrics" in _umbrella_error(
        "--set", "monitoring.metrics.token=legacy-token",
        "--set", "monitoring.metrics.pull.method=annotations",
    )


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_store_url_reaches_every_workload():
    """The shared ConfigMap carries EP_STORE_URL, and all three workloads mount it."""
    documents = _umbrella()
    config = next(document for document in documents if document["kind"] == "ConfigMap")
    assert config["data"]["EP_STORE_URL"] == "http://ministack:4566"
    refs = {
        name: _deployment(documents, name)["spec"]["template"]["spec"]["containers"][-1][
            "envFrom"
        ]
        for name in ("emuplane-web", "emuplane-gateway")
    }
    for name, env_from in refs.items():
        assert {"configMapRef": {"name": "emuplane-config"}} in env_from, name
    job = next(document for document in documents if document["kind"] == "Job")
    assert {"configMapRef": {"name": "emuplane-config"}} in job["spec"]["template"][
        "spec"
    ]["containers"][-1]["envFrom"]


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_the_emulator_auth_is_a_value():
    """The emulator authenticates by default; `auth.enabled` is the switch."""

    def auth(*settings):
        documents = _helm_template(MINISTACK, "ministack", "--namespace", "ministack", *settings)
        statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
        env = {
            item["name"]: item.get("value")
            for item in statefulset["spec"]["template"]["spec"]["containers"][0]["env"]
        }
        return env["AUTH"]

    assert auth() == "true"
    assert auth("--set", "ministack.auth.enabled=false") == "false"


def test_ministack_log_level_is_a_value():
    documents = _helm_template(MINISTACK, "ministack", "--namespace", "ministack")
    statefulset = next(document for document in documents if document["kind"] == "StatefulSet")
    env = {
        item["name"]: item.get("value")
        for item in statefulset["spec"]["template"]["spec"]["containers"][0]["env"]
    }
    assert env["LOG_LEVEL"] == "INFO"
    debug = _helm_template(
        MINISTACK, "ministack", "--namespace", "ministack", "--set", "ministack.logLevel=DEBUG"
    )
    statefulset = next(document for document in debug if document["kind"] == "StatefulSet")
    env = {
        item["name"]: item.get("value")
        for item in statefulset["spec"]["template"]["spec"]["containers"][0]["env"]
    }
    assert env["LOG_LEVEL"] == "DEBUG"


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_debug_is_global_and_per_service():
    default = _umbrella()
    for name in ("emuplane-web", "emuplane-gateway"):
        env = _env(_deployment(default, name))
        assert "EP_DEBUG" not in env
        assert "EP_LOG_LEVEL" not in env
    everyone = _umbrella("--set", "global.debug.enabled=true")
    for name in ("emuplane-web", "emuplane-gateway"):
        env = _env(_deployment(everyone, name))
        assert env["EP_DEBUG"] == "true"
        assert env["EP_LOG_LEVEL"] == "debug"
    one = _umbrella("--set", "web.debug.enabled=true")
    assert _env(_deployment(one, "emuplane-web"))["EP_DEBUG"] == "true"
    assert "EP_DEBUG" not in _env(_deployment(one, "emuplane-gateway"))
    restored = _umbrella(
        "--set", "global.debug.enabled=true", "--set", "gateway.debug.enabled=false"
    )
    assert _env(_deployment(restored, "emuplane-web"))["EP_DEBUG"] == "true"
    assert "EP_DEBUG" not in _env(_deployment(restored, "emuplane-gateway"))


@pytest.mark.skipif(shutil.which("helm") is None, reason="helm is not installed")
def test_push_values_render_into_the_shared_configmap():
    """Push values reach the shared ConfigMap; signals need a base or their own endpoint."""
    default = next(document for document in _umbrella() if document["kind"] == "ConfigMap")
    assert "OTEL_EXPORTER_OTLP_ENDPOINT" not in default["data"]
    documents = _umbrella(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.metrics.push.enabled=true",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.traces.otlp.enabled=true",
        "--set", "monitoring.protocol=http/json",
        "--set", "monitoring.serviceName=emuplane-test",
        "--set", "monitoring.headers=Authorization=Bearer test",
        "--set", "monitoring.resourceAttributes=deployment.environment=dev",
        "--set", "monitoring.metrics.push.intervalMillis=15000",
        "--set", "monitoring.logs.otlp.intervalMillis=2000",
        "--set", "monitoring.traces.otlp.intervalMillis=3000",
        "--set", "monitoring.timeoutMillis=5000",
    )
    data = next(document for document in documents if document["kind"] == "ConfigMap")["data"]
    assert data["OTEL_SERVICE_NAME"] == "emuplane-test"
    assert data["OTEL_SDK_DISABLED"] == "false"
    assert data["OTEL_METRICS_EXPORTER"] == "otlp"
    assert data["OTEL_LOGS_EXPORTER"] == "otlp"
    assert data["OTEL_TRACES_EXPORTER"] == "otlp"
    assert data["OTEL_EXPORTER_OTLP_ENDPOINT"] == "http://collector:4318"
    assert "OTEL_EXPORTER_OTLP_METRICS_ENDPOINT" not in data
    assert "OTEL_EXPORTER_OTLP_TRACES_ENDPOINT" not in data
    assert "OTEL_EXPORTER_OTLP_LOGS_ENDPOINT" not in data
    assert data["OTEL_EXPORTER_OTLP_PROTOCOL"] == "http/json"
    assert data["OTEL_EXPORTER_OTLP_HEADERS"] == "Authorization=Bearer test"
    assert data["OTEL_EXPORTER_OTLP_TIMEOUT"] == "5000"
    assert data["OTEL_METRIC_EXPORT_INTERVAL"] == "15000"
    assert data["OTEL_BLRP_SCHEDULE_DELAY"] == "2000"
    assert data["OTEL_BSP_SCHEDULE_DELAY"] == "3000"
    assert data["OTEL_TRACES_SAMPLER"] == "parentbased_always_on"
    assert "OTEL_TRACES_SAMPLER_ARG" not in data
    assert data["OTEL_RESOURCE_ATTRIBUTES"] == "deployment.environment=dev"

    def otel_env(*settings):
        rendered = _umbrella(*settings)
        return next(
            document for document in rendered if document["kind"] == "ConfigMap"
        )["data"]

    signals = otel_env(
        "--set", "monitoring.endpoint=http://collector:4318",
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.traces.otlp.enabled=true",
        "--set", "monitoring.traces.otlp.sampler=parentbased_traceidratio",
        "--set", "monitoring.traces.otlp.samplerArg=0.1",
        "--set", "monitoring.metrics.push.endpoint=http://prometheus:9090/api/v1/otlp/v1/metrics",
        "--set", "monitoring.traces.otlp.endpoint=http://tempo:4318/v1/traces",
    )
    assert signals["OTEL_METRICS_EXPORTER"] == "none"
    assert signals["OTEL_LOGS_EXPORTER"] == "otlp"
    assert signals["OTEL_TRACES_EXPORTER"] == "otlp"
    assert signals["OTEL_EXPORTER_OTLP_ENDPOINT"] == "http://collector:4318"
    assert signals["OTEL_EXPORTER_OTLP_METRICS_ENDPOINT"] == (
        "http://prometheus:9090/api/v1/otlp/v1/metrics"
    )
    assert signals["OTEL_EXPORTER_OTLP_TRACES_ENDPOINT"] == "http://tempo:4318/v1/traces"
    assert signals["OTEL_TRACES_SAMPLER"] == "parentbased_traceidratio"
    assert signals["OTEL_TRACES_SAMPLER_ARG"] == "0.1"

    logs_only = otel_env(
        "--set", "monitoring.logs.otlp.enabled=true",
        "--set", "monitoring.logs.otlp.endpoint=http://loki:3100/otlp/v1/logs",
    )
    assert logs_only["OTEL_LOGS_EXPORTER"] == "otlp"
    assert logs_only["OTEL_EXPORTER_OTLP_LOGS_ENDPOINT"] == "http://loki:3100/otlp/v1/logs"
    assert "OTEL_METRICS_EXPORTER" not in logs_only
    assert "OTEL_TRACES_EXPORTER" not in logs_only
    assert "OTEL_EXPORTER_OTLP_ENDPOINT" not in logs_only

    disabled = next(
        document
        for document in _umbrella(
            "--set", "monitoring.endpoint=http://collector:4318",
            "--set", "monitoring.sdkDisabled=true",
        )
        if document["kind"] == "ConfigMap"
    )
    assert disabled["data"]["OTEL_SDK_DISABLED"] == "true"
    for signal in ("METRICS", "TRACES", "LOGS"):
        assert disabled["data"][f"OTEL_{signal}_EXPORTER"] == "none"
