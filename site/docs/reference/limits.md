---
sidebar_position: 4
title: Limits
---

What this control plane does not do, stated so it is not discovered at the worst
moment. Every entry here was measured, not guessed. The counterpart page is
[Beyond the emulator](../concepts/extensions.md): what Emuplane adds on top of the
emulator, and where each of those rules lives.

## The gateway

- **Request and response bodies are buffered** — no streaming. Fine for state
  files and API payloads, not for multi-gigabyte object transfers.
- **Responses that embed a node's own endpoint** (an API Gateway `execute-api`
  URL, for example) point at that node directly and bypass the gateway.
- **Account root keys are accepted with any secret, by design.** A 12-digit
  access key is that account's root; only issued `AKIA…` keys are verified by IAM.
  The control's own tokens authenticate the console, not AWS.
- **An anonymous `ListBuckets` is refused.** The gateway answers `403 AccessDenied`
  when no access key resolves: `ListBuckets` is account-scoped, so the emulator's
  anonymous gate — which is bucket-scoped — never sees it, and would answer with
  the default principal's list.
- **Anything the gateway enforces, it enforces only there** — tenancy, region
  enablement and MFA delete are not enforced for a client that reaches the
  emulator directly. The shipped composition publishes no emulator port for that
  reason; a lab that publishes `4566` reopens the hole.
- **An image's size on the page is computed from its manifests.** The emulator
  answers `imageSizeInBytes` as the manifest document's own length (a couple of
  kilobytes), so the control sums each image's config and layer sizes, which is what
  ECR reports. A push that shifts a layer the registry already holds writes
  `"size": 0` for it, and a docker-format push writes zeros for every layer — so
  the repository is read as a whole and a digest that reports a size in any of its
  manifests reports it everywhere. A layer nothing in the repository sizes is shown
  as `—` rather than guessed at. `EP_IMAGE_SIZE_CACHE_SECONDS` reuses the answer;
  off by default, so a push shows its size on the next page load.
- **ECR scanning is a setting here, not a service.** The emulator stores
  `imageScanningConfiguration.scanOnPush` and implements neither `StartImageScan`
  nor `DescribeImageScanFindings`, and its images carry no scan status, so the page
  shows the setting and offers neither results nor a manual scan. When the endpoint
  answers them, the Images tab gains *Scan* and a findings view.
- **The registry's credential is an authentication step, not a control.** Docker
  and Podman send the Basic password `aws ecr get-login-password` issues, which
  the emulator answers with one constant for every account — so the gateway can
  tell a logged-in client from an anonymous one, not one account from another.
  The tenant is the first path segment instead. Emuplane-issued, per-account
  registry tokens are the fix.
- **The registry address is Emuplane's, not AWS's.** Where AWS names the tenant and
  region in the hostname (`<account>.dkr.ecr.<region>.amazonaws.com/<repo>`), Emuplane
  puts them in the path: `<gateway host>/<account>/<region>/<repository>`. One host
  needs one DNS record and one certificate for every account, and the two segments are
  the two scopes the console shows. The cost is that a URI copied from the emulator's
  own `repositoryUri` (`…dkr.ecr…amazonaws.com/…`) is not an address this gateway
  answers — the console computes the address, so use the one the pages print.
- **A registry path that names no account is refused**, so a client cannot push to
  `/v2/<repo>` and land in the emulator's default account.
- **The request inspector holds the last 500 requests in memory, and nothing
  more.** It is the gateway's own record: the emulator's internal calls and any
  client that bypasses the gateway are absent, a restart starts it empty, and a
  request appears when it finishes, not while it runs. Header values, query
  values and bodies are never kept — only their names and sizes — so a token, a
  cookie or a signature cannot be read back from the page. A signed-in session
  sees its own account's traffic; only the deployment's bearer token sees every
  account.

## The console menu

- **Only a service with an official mark and a page behind it is offered.** The
  emulator answers far more than the fifteen entries in the menu; a name that
  opened a bare table, or redirected straight back to *All services*, promised a
  page that does not exist. Everything else is reachable over the wire only, and
  the [coverage pages](/docs/reference/) record what each service answers. A menu
  entry is a page plus a mark, never a line in a list.

- **A generic service page is read-only.** Its table is the page; an action belongs
  to a page built for the service (S3, IAM and ECR today), and the catalogue entries
  for the other services are reachable through `/api/exec` only.

- **The ECR page covers private repositories and their images.** Repositories,
  images, the repository policy, the lifecycle policy, tags, tag mutability, scan on
  push and the registry are on the pages; the docker client's own push, pull and
  layer upload are over the wire only, and so is the public registry.

## The account page

- **The account name and contact details are the emulator's answer, not this
  deployment's.** `GetAccountInformation` and `GetContactInformation` return fixed
  values, and there is no write path, so the Account page shows them read-only. The
  name the console itself uses is the account alias, which lives in Emuplane's own
  records.

- **The display name, email and password have no console page.** They are set at
  sign-up, and changing them is `POST /api/profile`; the Account page carries the
  account itself, not the person signed in to it.
- **Three cards from AWS's Account page are absent on purpose.** *IAM user and role
  access to Billing information*, *Reserved instance marketplace settings* and *Account
  contract information* have no operation behind them in the emulator, so the page would
  only be drawing switches that change nothing.

## The IAM console

- **The pages AWS draws for features the emulator does not implement are absent.**
  Access Analyzer (resource analysis, unused access, analyzer settings), the policy
  simulator, root access management, temporary delegation requests and multi-account
  access borrow DNS and organisations the emulator has no operations for. The IAM
  sidebar offers Dashboard, Roles, Policies, IAM users, IAM user groups, Identity
  providers, Account settings and the Credential report — every one a real read.

- **The identity pages create and delete; the rest is the API explorer.** Roles,
  policies, groups, identity providers, the password policy and the account alias
  are read, created and deleted from their pages. Attaching a policy, permissions
  boundaries, instance profiles, login profiles, service-specific credentials and
  server certificates are reachable through the IAM API explorer (`/iam/home`), not
  drawn as controls.

- **The API explorer draws one value per parameter.** Operations whose request is a
  list — several tags, several client IDs, several filter values — take only the
  first member from the form. Everything is still reachable, but a multi-value
  request belongs to the AWS CLI or a client, not the explorer.

- **Alias sign-in URLs stop at a query parameter.** The dashboard links IAM users to
  `/login?account=<alias>`, and the form opens on the IAM step with the account filled
  in. `https://<alias>.emuplane.<domain>/login` needs wildcard DNS/TLS and a Host lookup
  the deployment does not do yet, so it is tracked as issue #285 rather than advertised.

- **MFA is Emuplane's own TOTP check, with no recovery path.** Enrolling a device
  stores its base32 secret on the principal in the accounts table, and signing in
  stops at a six-digit code before the session is minted. **One device per
  principal**: enrolling again replaces the stored secret rather than adding a
  second. Enrolment and removal are **self-service** — the dashboard acts on the
  signed-in user, and there is no admin control for someone else's device. A
  pending challenge lives in memory only, so a control restart mid-sign-in asks
  for the password again. A lost authenticator has no recovery code — remove the
  device from a signed-in session, or clear `mfa_enabled`, `mfa_serial` and
  `mfa_secret` from the account row with the deployment's own tools.

- **The root cannot enrol MFA.** The emulator has no root IAM user to attach a
  device to, so the root dashboard shows the account-summary flag (which counts
  any device in use) and offers no *Add MFA* action; only an IAM user can be
  challenged at sign-in.

- **The MFA devices card is account-wide.** It lists every virtual device the
  emulator holds with its serial and assignment, which is what makes an orphaned
  device removable; it never returns a seed.

- **The sign-in URL uses the emulator's IAM alias.** It is not Emuplane's account
  name, so an account can show one alias in the top bar and a different one in
  this link. Editing or deleting it changes only the emulator's record.

- **A user created outside Emuplane has no console password.** The IAM users page
  lists every IAM user the emulator holds; one made by Terraform or the CLI has no
  console record, so *Set password* does not apply and the row says so. Deleting it
  from the page still clears its keys, policies and groups first.

- **A console-created user carries the emulator's admin policy.** Creating a user
  pairs `CreateUser` with an inline `ministack-admin` policy (`Allow *`), the same
  pairing the console has always used when it issues a key. Narrowing a user's
  permissions is done from the IAM API explorer until per-user policy editing is
  drawn.

## The S3 console

- **S3 on Windows is still under development.** The console is exercised on Linux;
  several S3 controls are unpolished on Windows and will change, so a page that
  looks wrong there is a report to make, not a behaviour to rely on.
- **Uploads take one file at a time, up to 200 MiB.** A file of 8 MiB or less is
  a single request; above that it is a multipart upload in 5 MiB parts, and one
  request body over 25 MiB is refused with `413`.
- **No S3 Metrics, Storage Lens or directory buckets** — the emulator has no
  backend for them, so there is no page to show.
- **`WriteGetObjectResponse` is not a console action.** It is the Lambda runtime's
  callback, and needs an in-flight Object Lambda request's route token.
- **Versioning can be suspended, never disabled.** That is S3's rule, not this
  console's: the card says *Suspended* because that is the state S3 reports.
- **Bucket ABAC is not shown at all.** The endpoint answers no ABAC status
  (`GetBucketAbac`/`PutBucketAbac` do not exist in its S3 router) and evaluates
  `aws:ResourceTag/…` conditions directly, so there is nothing to read and nothing
  to turn on. The console draws no panel rather than a card that explains its own
  uselessness; the control returns as a switch on the Properties tab once the
  endpoint answers an ABAC status.
- **The object ACL dialog acts on one version at a time.** `GetObjectAcl` and
  `PutObjectAcl` accept a `versionId`, and the dialog offers the key's older
  versions beside *Current version*. It does not show every grant on every version
  at once, and a delete marker's own ACL is not reachable.
- **Accelerate, request payment and bucket location have no page.** All three
  answer on the endpoint (measured on the lab), but none would change anything a
  user can see: there is no accelerated endpoint to point at, request payment
  bills nobody in an emulator, and the region is already read from `HeadBucket`.
- **The Versions card lists the subtree, not one level.** `ListObjectVersions` is
  asked with the folder's prefix and no delimiter, so every version beneath the
  folder is listed; the Objects tab beside it still shows one level at a time.
- **An Object Lambda configuration that declares a DTD is refused.** The control
  parses that document with `defusedxml`, which rejects a `<!DOCTYPE` or an
  `<!ENTITY` instead of expanding it, and the console says *the configuration is
  not XML*. S3 Control's own documents never carry a DTD.
- **An incomplete upload can be aborted here, not completed.** Completing it is the
  job of the client that opened it and holds the part list it will send; the console
  shows the parts S3 lists and offers only the abort.
- Coverage is the [S3 coverage](s3-coverage.md) page: an operation that is not
  listed there is not claimed. Nine operations the console drives are absent from
  the emulator's advertised S3 row although it answers them —
  `ListMultipartUploads`, `ListParts`, `GetObjectAcl`, `PutObjectAcl`, the three
  website operations and the two ownership-controls operations — so they are named
  on that page instead of as rows, and `tests/control/test_api.py` pins each
  against the emulator.

## MFA delete

MFA delete is implemented in the control and enforced at the gateway, but it is
**not surfaced on the console**: the Properties tab shows versioning without an MFA
delete row, and the create page does not offer it. The mechanism stays, so turning
it back on is a UI change rather than a rebuild.

It exists in Emuplane at all because the emulator accepts `MfaDelete` on
`PutBucketVersioning` and never answers it on `GetBucketVersioning`; the control
holds the flag on the bucket's own record and the gateway enforces it.

- **The code is not verified.** The guard asks for the `x-amz-mfa` header, not for
  a valid one — no MFA device is enrolled in this control plane.
- **It is enforced at the gateway only**, so a client that reaches the emulator
  directly is not guarded (see above).
- **A version delete or a versioning change needs the header; a bucket delete is
  refused outright.** No standard tool can put a code on `DeleteBucket`, so a
  bucket under MFA delete has to have the flag turned off before it can be
  removed. That is stricter than AWS, which does not name `DeleteBucket` under MFA
  delete — it is deliberate, so the flag cannot be sidestepped by deleting the
  bucket.
- **It guards versions, not keys.** A plain `DeleteObject` still succeeds and
  writes a delete marker, exactly as S3 behaves.
- **The console does not ask for a code.** It acts as the account root, which is
  the credential AWS requires for this change anyway.

## Sign-in

- **An email address is at most 254 characters, with one `@` and a dotted domain.**
  The console refuses anything longer, or without exactly one `@`, a local part and
  two or more non-empty labels on the domain, and answers `400` — the same answer
  for an address that does not look right and for one that is simply too long.
- **MFA enrolment is not implemented.** The sign-in flow has the screen and the
  API has the route, but `POST /api/auth/mfa` answers `501`, and signing in a
  principal that already has MFA enabled is refused with the same message. The
  contract is deliberately in place; the enrolment flow is not built. That gap is
  also why the MFA delete guard above checks for the header's presence rather
  than its code: there is no enrolled device to check it against.
- **Password reset takes an email address only.** A root user resets with the
  address it signed up with; an IAM user has no self-service reset, because the
  form never asks which account or user the address belongs to. The split — root
  by email, IAM by account and user name — is the next change to that screen.

## The emulator

- **Only MiniStack is tested**, currently pinned to `1.5.45-full`. The
  [supported window](compatibility.md) names every release that is tested; an
  older release is deprecated and a newer one is unproven, not broken. The backend
  profile table keeps `generic` and `ministack`; other emulators are unverified
  placeholders, not supported targets.
- **The emulator is a local lab.** Nothing here is a substitute for a real AWS
  account, and no credential leaves the host.

### Operations MiniStack does not implement

Checked against its S3 dispatcher, not against its README. These have no handler:
most fall through to a plain bucket or object request, and the console therefore
has no page for them. They come back as console features the day the endpoint
answers them.

| Area | Missing |
| --- | --- |
| Bucket analytics, inventory, metrics, Intelligent-Tiering | the `…Configuration` family (`?analytics`, `?inventory`, `?metrics`, `?intelligent-tiering`) |
| Bucket policy status | `GetBucketPolicyStatus` (`?policyStatus`) |
| Bucket ABAC | `GetBucketAbac` / `PutBucketAbac` (`?abac`) |
| S3 Metadata | `Create`/`Get`/`DeleteBucketMetadataTableConfiguration` (`?metadataTable`) |
| S3 Express directory buckets | `CreateSession`, `ListDirectoryBuckets`, `RenameObject` |
| Object selection | `SelectObjectContent` (`?select`) |
| BitTorrent | `GetObjectTorrent` (`?torrent`) |
| Per-object encryption update | `UpdateObjectEncryption` (object-level `?encryption`) |
| S3 Control Batch Operations | `/v20180820/jobs` |
| S3 Storage Lens | no API surface at all |
| **MFA delete** | accepted on `PutBucketVersioning` and dropped — no read, no enforcement; Emuplane keeps it (see above) |

Everything else the console shows is answered by the emulator, including
`RestoreObject`, object attributes, object annotations, legal hold and retention,
replication, notifications, logging, website, accelerate, request payment,
ownership controls, access points, Multi-Region access points and Object Lambda.

**A missing operation rarely says so.** Only `SelectObjectContent` answers a clean
refusal (`405 MethodNotAllowed`). Every other unknown subresource **falls through
to the default operation**: a bucket GET is answered as a plain listing (`200`,
a `ListBucketResult`), and an object GET as the object's own bytes (`200`). So a
`200` is not evidence a feature exists — read the document, never the status. That
fall-through is why `?abac` and `?policyStatus` cannot be probed by asking once:
the console shows no panel for them because there is no document to read.

### Services that need a container

Some advertised operations are records that work without Docker, and some need a
container to mean anything. The coverage pages name which is which; this is the
list to check before wondering why a cluster is empty.

| Service | Works without Docker | Needs Docker |
| --- | --- | --- |
| EKS | every advertised operation: a cluster settles `ACTIVE` and its control plane answers | the k3s API server — rootless Podman does not give one (see [EKS on rootless Podman](#eks-on-rootless-podman)) |
| DocumentDB | every advertised operation: clusters and instances are records | the MongoDB container behind a cluster's endpoint |
| Managed Service for Apache Flink | every advertised operation, including start/stop status transitions | a Flink job actually running |
| Bedrock Agent | every advertised operation; ingestion reads the S3 source for real | nothing: agents, flows, prompts and ingestion are control-plane records |
| RDS Data API | `ExecuteStatement`, answered by the in-memory SQL stub | a database container for `BatchExecuteStatement` and the three transaction operations, which bind a real connection |
| ECS Task Metadata V4 | every route, once a token is registered | nothing for the routes themselves; the token comes from a task that is running |
| ECS Container Credentials | the one route | nothing: the emulator answers it for any container UUID and does not validate the token |

### How the container-facing routes are tested

`GET /v4/<token>` is only addressable with a token a running task received in
`ECS_CONTAINER_METADATA_URI_V4`, and a test process is never inside that container.
The suite registers the token through the emulator's own
`ecs_metadata.register_container` with the payloads `services/ecs.py` builds, then
calls the route over HTTP; on a lab the token belongs to the emulator's process, so
those tests skip there. `GET /v2/credentials/<uuid>` needs no token at all: the
emulator serves the task-role document for any UUID, so the test reads it and
asserts its shape.

`PostToConnection`, `GetConnection` and `DeleteConnection` are exercised against a
real upgraded socket on a lab only (`test_apigateway_ws_operations.py`): the
in-process stand-in is plain HTTP, so a connection id cannot exist there.

### EKS on rootless Podman

`CreateCluster` starts a real `rancher/k3s` container and the cluster settles
`ACTIVE`. Two things then stand between that container and an API server. First,
k3s wants the `cpuset` controller, which a rootless session does not delegate to
user units by default: it exits with `failed to find cpuset cgroup (v2)` and the
cluster stays a control-plane record. [Running Podman](../deployment/podman.md#eks-needs-the-cpuset-controller)
has the drop-in that delegates it. After that the in-container kubelet still needs
`KubeletInUserNamespace`, a nested overlay snapshotter and a `kubepods` cgroup it
can own, so no API server comes up and the returned kubeconfig is not expected to
work; a rootful Docker daemon has none of these constraints.

An exec against a container the emulator started fails as well when the
Docker-compatible API is Podman's: it creates containers with `oom_score_adj=200`,
and an exec session cannot lower that without `CAP_SYS_RESOURCE` in the initial
user namespace, so `crun` refuses. EKS reads the cluster certificate through such
an exec, which is why `certificateAuthority.data` can come back empty while the
cluster is genuinely running.

### EKS and the container-backed services on Kubernetes

MiniStack starts those containers through a Docker API. A pod has none, so without
`dind.enabled` the five services stay control-plane records.
`dind.enabled=true` puts a privileged `docker:dind` sidecar in the emulator pod; that pod
must live in a namespace that admits `privileged`
(`pod-security.kubernetes.io/enforce=privileged`), which is why the shipped deployment
gives MiniStack its own `emuplane-emulator` namespace and keeps the control plane at
`baseline`. The emulated EKS API server listens on a port MiniStack assigns at
`CreateCluster`, so the pod needs a headless Service for another pod to reach it; a laptop
needs `kubectl port-forward`. `dind.persistence.enabled` keeps `/var/lib/docker` across a
restart, but Docker comes back with the nested containers stopped — treat a surviving
cluster as unproven until a `DescribeCluster` and a `kubectl get nodes` say otherwise.

With `networkPolicy.enabled`, the bundled policies are namespace-scoped and admit only
port 4566 from the gateway, the all-in-one image and the bootstrap Job. The selectors match
`emuplane.io/role-*` plus `part-of`; the all-in-one pod carries both `role-gateway` and
`role-console`, so one gateway peer covers it. A split deployment
(the control in `emuplane`, the emulator in `emuplane-emulator`) needs a
`namespaceSelector` on both sides, and an EKS client needs the dynamic port admitted as
well; leave the policies off or extend the `ingress`/`egress` lists with those rules.
NetworkPolicy matches labels, not identity: a pod in the same namespace with the same
labels is admitted, and a peer with only a `namespaceSelector` admits every pod in that
namespace. Add a `podSelector` to require labels too, and treat namespace RBAC as the real
boundary.

The clean long-term replacement for the socket is a Kubernetes runtime in MiniStack:
create Pods and Jobs through the API instead of asking the host for a Docker daemon. That
is an upstream MiniStack feature (or a Docker-API-to-Kubernetes shim), not a chart option;
dind stays the interim path. A Kata `RuntimeClass` can contain the privileged dind pod in
a microVM, which lowers the blast radius, but it is isolation rather than a Docker API:
PSS admission still requires the `privileged` namespace, and the node needs Kata installed
and KVM.

For the split with policies on, add an `ingress` peer to the emulator's
`networkPolicy.ingress` that carries `namespaceSelector` for `emuplane` plus the control's
`podSelector`, and give the control's egress a peer with `namespaceSelector` for
`emuplane-emulator`. `kubernetes/install/ministack/helm/values.yaml` and
`kubernetes/install/emuplane/helm/values.yaml` are the worked examples.

Cross-cluster works for the emulator API through a routable Service; the headless Service
and the dynamic EKS ports are cluster-local, and a LoadBalancer exposes only 4566.

### Bedrock Agent versions have no create route

MiniStack serves `ListAgentVersions`, `GetAgentVersion` and
`DeleteAgentVersion`, but nothing in its dispatcher creates a version record —
`PrepareAgent` promotes the draft and leaves `AgentVersion` at `DRAFT`. The three
operations are therefore exercised against a record seeded from the module's own
state store, and they only appear in a lab after a state restore. They are not
counted as blocked on the coverage page because each handler is genuinely tested;
the missing half is the emulator's create path.

### How the emulator decides an S3 authorisation

Measured against a two-account lab (`qa/bucket-policy-matrix.md`); the cells are
re-run by `tests/control/test_bucket_policies.py`.

- **Cross-account access is granted to the account ARN, not the user ARN.** A bucket
  policy whose `Principal` names `arn:aws:iam::<other>:user/x` is not matched;
  naming `arn:aws:iam::<other>:root` is.
- **Cross-account needs both sides:** the bucket policy *and* the caller's identity
  policy must allow. In the owner's account either one is enough — but a statement
  naming only the account delegates to identity policies, while one naming the user
  does not.
- **An explicit `Deny` wins**, in either policy, including over a same-account
  identity `Allow`.

## Addressing

S3 buckets are region-scoped: `ListBuckets` answers per region, and a request
signed for the wrong region gets the `301` AWS returns.

Use **path-style** S3 addressing (`s3_use_path_style = true` in Terraform).
Virtual-hosted requests are parsed best-effort; presigned SigV4 credentials in the
query string are honoured.
