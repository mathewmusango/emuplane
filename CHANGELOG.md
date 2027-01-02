# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html), and a released section
is generated from the issues that release closed. Notes that predate an issue sit
under `main`, and are the only part of this file written by hand.

## [main]

### Changed

- Support the newest MiniStack window, 1.5.42 through 1.5.46, with `ListDeadLetterSourceQueues` and the 1.5.46 behaviour changes ([#510](https://github.com/mathewmusango/emuplane/issues/510))
- The release guard rejects a tag that is not `vX.Y.Z` before anything is built ([#509](https://github.com/mathewmusango/emuplane/issues/509))

### Fixed

- Deployment documentation follows the served release and the runtime the reader selected ([#511](https://github.com/mathewmusango/emuplane/issues/511))

## [v0.19.0] - 2027-01-02

### Added

- observability: opt-in OpenTelemetry traces and metrics across the control, gateway, bootstrap and console ([#552](https://github.com/mathewmusango/emuplane/issues/552)) ([1812295](https://github.com/mathewmusango/emuplane/commit/18122954f8272ea4522167dc5183004cc113f650))
- [Feature]: CloudFormation console pages for all stack operations ([#916](https://github.com/mathewmusango/emuplane/issues/916)) ([d0835c8](https://github.com/mathewmusango/emuplane/commit/d0835c832b7c234a45d076ecaf3c650559b0f84f))
- CloudWatch console: Logs, Metrics, dashboards and log analytics pages ([#920](https://github.com/mathewmusango/emuplane/issues/920)) ([678f9d4](https://github.com/mathewmusango/emuplane/commit/678f9d4fa21864385c7ca34db852417b19a6d591))
- CloudWatch dashboards: a visual widget editor, enabled Add widget, auto-refresh and a Custom range ([#922](https://github.com/mathewmusango/emuplane/issues/922)) ([63e1560](https://github.com/mathewmusango/emuplane/commit/63e1560d3794877df922d3f2a6476c6e0b78248f))
- Console account menu: sign-out scopes, no Switch Role, light-mode actions ([#930](https://github.com/mathewmusango/emuplane/issues/930)) ([3ab2711](https://github.com/mathewmusango/emuplane/commit/3ab27112645921777197cb3ccc0f490473f5576d))
- Console: services menu, size preferences, Global region and the account surface ([#939](https://github.com/mathewmusango/emuplane/issues/939)) ([ef61371](https://github.com/mathewmusango/emuplane/commit/ef61371d655e1913181afcb143fb920e5e8176ae))
- Console Home: a refresh timer, and widgets you unlock to move or delete ([#940](https://github.com/mathewmusango/emuplane/issues/940)) ([f29ca11](https://github.com/mathewmusango/emuplane/commit/f29ca11e35cb8bbd207f9710c02c5c70cc74494b))
- The AWS Organizations console, with the Account page merged in ([#943](https://github.com/mathewmusango/emuplane/issues/943)) ([b46ab61](https://github.com/mathewmusango/emuplane/commit/b46ab616f44adeacf77d8b6ad93da006f1515f2b))
- Console: a CloudShell icon in the top bar ([#947](https://github.com/mathewmusango/emuplane/issues/947)) ([344372a](https://github.com/mathewmusango/emuplane/commit/344372aaf16ef47921901dc394f8ac8d0f4ab66a))
- Console: editable emails for root and IAM users ([#949](https://github.com/mathewmusango/emuplane/issues/949)) ([45c56ee](https://github.com/mathewmusango/emuplane/commit/45c56eec98e65a7d80f156920912bfeb64069dbb))
- Console: Emuplane-managed root sign-in for organization member accounts ([#953](https://github.com/mathewmusango/emuplane/issues/953)) ([4bd87cd](https://github.com/mathewmusango/emuplane/commit/4bd87cdc4188556f6ee124bfc53284d135f3bfd0))

### Changed

- Charts: decouple emuplane and ministack (one contract: global.backendUrl) ([#576](https://github.com/mathewmusango/emuplane/issues/576)) ([fea9d9c](https://github.com/mathewmusango/emuplane/commit/fea9d9c2fa3df46a72574142afd1ccd3739ca4e1))
- Console shell: per-tab identities, account chrome and the docked CloudShell ([#918](https://github.com/mathewmusango/emuplane/issues/918)) ([6045775](https://github.com/mathewmusango/emuplane/commit/6045775841ae51ce64e9b0355c74a4a393ff338e))
- Console: hide the CloudWatch menu entries and tabs the emulator does not implement ([#924](https://github.com/mathewmusango/emuplane/issues/924)) ([63019c4](https://github.com/mathewmusango/emuplane/commit/63019c48227fb29d042d11304418c9b1fb15d8b1))
- console: CloudFormation navigation and Stacks list follow the AWS console ([#932](https://github.com/mathewmusango/emuplane/issues/932)) ([8714dcc](https://github.com/mathewmusango/emuplane/commit/8714dcc56d2715eef9eaf5ac9a6d53b89bf0719c))
- console: Create stack is the AWS four-step wizard ([#933](https://github.com/mathewmusango/emuplane/issues/933)) ([358e741](https://github.com/mathewmusango/emuplane/commit/358e74180a8ca47ddaa4a34e5c638127303d6bc2))
- Console: the service catalogue lists services only ([#945](https://github.com/mathewmusango/emuplane/issues/945)) ([1c7429b](https://github.com/mathewmusango/emuplane/commit/1c7429b311ae463ed89929bf0c5f889fdcb22ad5))

### Fixed

- The Helm repository serves the signed chart packages attached to the release, so a version keeps its pinned image digests and its bytes. ([#896](https://github.com/mathewmusango/emuplane/issues/896)) ([c2cc57a](https://github.com/mathewmusango/emuplane/commit/c2cc57a9f01c1c396ae4452db9971362ae26ab4f))
- CloudFormation Stacks: the overview counts filter the table ([#926](https://github.com/mathewmusango/emuplane/issues/926)) ([76332fa](https://github.com/mathewmusango/emuplane/commit/76332fa87fe0d10d0f1839638354998345ad298b))
- Console: Back must not sign out or restore a signed-out console ([#928](https://github.com/mathewmusango/emuplane/issues/928)) ([739bd48](https://github.com/mathewmusango/emuplane/commit/739bd481a034198d176bc6e2287e20691ceecc7a))
- Control: a management account cannot be closed while member accounts remain ([#951](https://github.com/mathewmusango/emuplane/issues/951)) ([84d96da](https://github.com/mathewmusango/emuplane/commit/84d96da037e221a61b8668b62e8c3dd6deebbc16))

### Security

- OSV-Scanner's dependency scan is clean again: minimatch is bumped and the html-minifier-terser advisories are recorded as an accepted build-time risk. ([#905](https://github.com/mathewmusango/emuplane/issues/905)) ([749f6ca](https://github.com/mathewmusango/emuplane/commit/749f6cadf609a4e69d24c88d976d513d6903a7a7))

## [v0.18.0] - 2026-12-26

### Added

- Secrets Manager console: full operation coverage and AWS-style pages ([#824](https://github.com/mathewmusango/emuplane/issues/824)) ([91dcfaa](https://github.com/mathewmusango/emuplane/commit/91dcfaa9ebbb0d5cb087a5e7a82655660fdee368))
- Console: KMS keys, aliases, policies, rotation, imported material and grants ([#827](https://github.com/mathewmusango/emuplane/issues/827)) ([2b00edf](https://github.com/mathewmusango/emuplane/commit/2b00edfcea604b8b1c783601b63f514793a29f66))
- observability: add OpenTelemetry metrics and a /metrics endpoint ([#832](https://github.com/mathewmusango/emuplane/issues/832)) ([450eb0a](https://github.com/mathewmusango/emuplane/commit/450eb0a9945ac19d97963bd805c662c6fc790109))
- observability: opt-in metrics auth and a monitoring values block ([#834](https://github.com/mathewmusango/emuplane/issues/834)) ([dc9a84f](https://github.com/mathewmusango/emuplane/commit/dc9a84f39b0a762db8d18bc396bf7de7fdf58bd6))
- console: add the EC2 and VPC pages with AWS-parity VPC behaviour ([#836](https://github.com/mathewmusango/emuplane/issues/836)) ([6801ef8](https://github.com/mathewmusango/emuplane/commit/6801ef845d350cb8c100b0db19e3f1a71b0e4e96))
- console: close the VPC console follow-ups ([#838](https://github.com/mathewmusango/emuplane/issues/838)) ([7a9d793](https://github.com/mathewmusango/emuplane/commit/7a9d793beee191576754f27e82f2acd8220f3938))
- console: EC2 and VPC follow-ups, browser shell and network interface guards ([#844](https://github.com/mathewmusango/emuplane/issues/844)) ([e35944e](https://github.com/mathewmusango/emuplane/commit/e35944eaeedab709785f31240b425121cadc80a7))
- docs: add a service dependency map ([#845](https://github.com/mathewmusango/emuplane/issues/845)) ([b297204](https://github.com/mathewmusango/emuplane/commit/b29720467cdd650de391f4b74339b518cbc66928))
- observability: export logs over OTLP/HTTP JSON ([#856](https://github.com/mathewmusango/emuplane/issues/856)) ([fe029bb](https://github.com/mathewmusango/emuplane/commit/fe029bbe6cc8669877df92b37c0915efc8b299fb))
- observability: debug log events and a stdout gate ([#858](https://github.com/mathewmusango/emuplane/issues/858)) ([37c23c4](https://github.com/mathewmusango/emuplane/commit/37c23c41173cfa37abb99a92ccf007c2c5bf18ef))
- observability: export request traces over OTLP/HTTP JSON ([#864](https://github.com/mathewmusango/emuplane/issues/864)) ([57e5cea](https://github.com/mathewmusango/emuplane/commit/57e5cea95a24aee0193be07037d2f426fd183831))
- charts: signal-oriented monitoring, HPA/KEDA autoscaling and pinned image digests ([#866](https://github.com/mathewmusango/emuplane/issues/866)) ([a371c96](https://github.com/mathewmusango/emuplane/commit/a371c966e1e585fdc7233db658c00cf03623b2dc))
- Standardize gateway service URLs under /_emuplane/<service>/ and make every console URL copyable ([#884](https://github.com/mathewmusango/emuplane/issues/884)) ([48b36fc](https://github.com/mathewmusango/emuplane/commit/48b36fce8b47c4d4a308de2aa7c2e5563d370675))

### Changed

- charts: Kubernetes docs follow-ups, KEDA TLS/auth and extra mounts ([#870](https://github.com/mathewmusango/emuplane/issues/870)) ([d8e9f38](https://github.com/mathewmusango/emuplane/commit/d8e9f386075ae586a6de396204b6ad3fe7c6cacf))

### Fixed

- IAM MFA: finish the flow on a real account (orphan devices, re-enrolment, recovery) ([#291](https://github.com/mathewmusango/emuplane/issues/291)) ([27b2bc7](https://github.com/mathewmusango/emuplane/commit/27b2bc7e330db3a93fc608781ae9009493759224))
- release: compare the frozen docs by content, not only by file list ([#820](https://github.com/mathewmusango/emuplane/issues/820)) ([afcaff4](https://github.com/mathewmusango/emuplane/commit/afcaff4676beee4d21414ff47cf2559056b5be0d))
- docs: refresh the README references and correct the 12-digit account-id key rule ([#829](https://github.com/mathewmusango/emuplane/issues/829)) ([ba21341](https://github.com/mathewmusango/emuplane/commit/ba213413a4aaabb92a9441bad053a9290b7ea880))
- control: return the full /api/exec body so large XML parses ([#839](https://github.com/mathewmusango/emuplane/issues/839)) ([8bcd18d](https://github.com/mathewmusango/emuplane/commit/8bcd18d81be3f25085e26584f4d54d0109500651))
- dind sidecar cannot restart after a container restart: stale dockerd and containerd pids in the shared /var/run ([#886](https://github.com/mathewmusango/emuplane/issues/886)) ([9409e9a](https://github.com/mathewmusango/emuplane/commit/9409e9adf8371693d28204383ab7580208304b58))
- Changelog page fails MDX when an issue title contains an angle-bracket tag ([#888](https://github.com/mathewmusango/emuplane/issues/888)) ([28c8a82](https://github.com/mathewmusango/emuplane/commit/28c8a82d0eff4e9223ac354cbfd7b206c1624a0a))

## [v0.17.0] - 2026-12-19

### Added

- charts: complete the Artifact Hub listing with values schemas, signing and official status ([#548](https://github.com/mathewmusango/emuplane/issues/548))
- web: retry automatically when the emulator is briefly unreachable ([#604](https://github.com/mathewmusango/emuplane/issues/604)) ([8528b75](https://github.com/mathewmusango/emuplane/commit/8528b7564b239e2cb5444d24ca341aadbfc374d8))
- Console footer: request inspector entry and a viewport-fitting shell ([#636](https://github.com/mathewmusango/emuplane/issues/636)) ([caaa839](https://github.com/mathewmusango/emuplane/commit/caaa83908e83d013c5141aab1c66a9758c4e6086))
- CloudShell: a browser terminal signed as the current account ([#637](https://github.com/mathewmusango/emuplane/issues/637)) ([d123404](https://github.com/mathewmusango/emuplane/commit/d1234042061452254930759ee331e7362b9b31c5))
- Console GUI coverage for the services the Terraform stacks deploy ([#638](https://github.com/mathewmusango/emuplane/issues/638))
- Console: Route 53 hosted zones and record sets ([#640](https://github.com/mathewmusango/emuplane/issues/640)) ([f784a1e](https://github.com/mathewmusango/emuplane/commit/f784a1e265e782b756366c2e0e8610c68451ea4b))
- Console: CloudFront distributions, invalidations and policies ([#641](https://github.com/mathewmusango/emuplane/issues/641)) ([920ec4a](https://github.com/mathewmusango/emuplane/commit/920ec4af8d5cb88af18e84090e03798d6cab8425))
- Console: API Gateway APIs, routes, integrations and stages ([#643](https://github.com/mathewmusango/emuplane/issues/643)) ([5aee842](https://github.com/mathewmusango/emuplane/commit/5aee84298188edb53c9f58429f4344018966d0ed))
- IAM: open an attached policy's document from the permissions tab ([#746](https://github.com/mathewmusango/emuplane/issues/746)) ([7aacf36](https://github.com/mathewmusango/emuplane/commit/7aacf363e4fb682bbac1150fff8175c61e724568))
- Charts: make the wildcard exposure host a value ([#747](https://github.com/mathewmusango/emuplane/issues/747)) ([a241198](https://github.com/mathewmusango/emuplane/commit/a2411980f38f9c62a7d59d17f3978ea1f952cb87))
- charts: publish the container images to Artifact Hub ([#752](https://github.com/mathewmusango/emuplane/issues/752)) ([45b0b1e](https://github.com/mathewmusango/emuplane/commit/45b0b1e0bef3b923b54d055a31093a71bee5f717))
- Console: shared policy editor and auto-populated resource pickers across services ([#758](https://github.com/mathewmusango/emuplane/issues/758)) ([f01840b](https://github.com/mathewmusango/emuplane/commit/f01840bcb150e592e7a706446a8d16b415fdc1f4))
- Console: ACM certificates, tags and validation state ([#759](https://github.com/mathewmusango/emuplane/issues/759)) ([bf9700b](https://github.com/mathewmusango/emuplane/commit/bf9700b74fcd8330022cbe6f2ff2bc3e1ae1cc3e))
- feat: propagate x-amzn-requestid and emit JSON request logs ([#777](https://github.com/mathewmusango/emuplane/issues/777)) ([5004cd8](https://github.com/mathewmusango/emuplane/commit/5004cd8517327e45b074af90d257a97ada1d57b5))
- gateway: public service URLs returned by the emulator are not reachable through the gateway ([#789](https://github.com/mathewmusango/emuplane/issues/789)) ([f392c74](https://github.com/mathewmusango/emuplane/commit/f392c74a6a6f956d1b03cfcf847eba9041f2d146))
- Console: guided tour for a new install and for features added by an upgrade ([#797](https://github.com/mathewmusango/emuplane/issues/797)) ([c844062](https://github.com/mathewmusango/emuplane/commit/c8440629920c4f78797a321d17f616963b9edf56))
- CloudShell: clipboard, file transfer, and a session that survives navigating away ([#801](https://github.com/mathewmusango/emuplane/issues/801)) ([d4bd51d](https://github.com/mathewmusango/emuplane/commit/d4bd51de23c1363c08f313c6ac5a044bcc433361))
- CloudShell: open from any service page, minimize to the footer and open in a new tab ([#803](https://github.com/mathewmusango/emuplane/issues/803)) ([038de7e](https://github.com/mathewmusango/emuplane/commit/038de7e80a2822c309a4fc5e5955faeec3a77ad8))

### Changed

- console: smooth page transitions, no white flash ([#550](https://github.com/mathewmusango/emuplane/issues/550))
- perf: split console routes and guard the initial bundle budget ([#774](https://github.com/mathewmusango/emuplane/issues/774)) ([ea7d318](https://github.com/mathewmusango/emuplane/commit/ea7d3184db4857972add26087f039fe46c694f08))
- Kubernetes hardening: image digest pins, startup probes, emulator security contexts, kubeconform and Cilium dind ([#793](https://github.com/mathewmusango/emuplane/issues/793)) ([6daefa8](https://github.com/mathewmusango/emuplane/commit/6daefa8e84492104415f04699275d2871225d381))
- Docs: show main above released versions in the version menu and name the changelog scratch section main ([#798](https://github.com/mathewmusango/emuplane/issues/798)) ([079c060](https://github.com/mathewmusango/emuplane/commit/079c060340f7a1a6e7d5c096c3c7c675801f11be))
- Docs: give Guides its own navbar tab ([#810](https://github.com/mathewmusango/emuplane/issues/810)) ([f145159](https://github.com/mathewmusango/emuplane/commit/f14515901f6d4610c600dedbb30b32265ccbcf48))
- docs: refresh the console screenshots and cover the four new console services ([#815](https://github.com/mathewmusango/emuplane/issues/815)) ([aab5236](https://github.com/mathewmusango/emuplane/commit/aab5236e0e0711b70b696f8eb850cab00a27de20))

### Fixed

- CloudFront response headers policy reads back empty custom/remove headers blocks, so every plan updates it ([#633](https://github.com/mathewmusango/emuplane/issues/633)) ([d5dfa83](https://github.com/mathewmusango/emuplane/commit/d5dfa8368014e284d75f49df9de9690c8d42f10e))
- Request inspector is empty in the split deployment — the traffic log is process-local ([#635](https://github.com/mathewmusango/emuplane/issues/635)) ([5a2790c](https://github.com/mathewmusango/emuplane/commit/5a2790c732e9bb59bf5aa2756b477293b80d0694))
- fix: modernize the auth screens and complete the console documentation screenshots ([#745](https://github.com/mathewmusango/emuplane/issues/745)) ([3b5bb45](https://github.com/mathewmusango/emuplane/commit/3b5bb45ad9b6b421e33b6f9a76eedddea9d6c238))
- gateway: OIDC web-identity STS and session credentials are rejected with EP_GATEWAY_AUTH=on ([#753](https://github.com/mathewmusango/emuplane/issues/753)) ([e1d089e](https://github.com/mathewmusango/emuplane/commit/e1d089e51a6b3384eb424be6d2b459b90a1cecb9))
- console: the shell blinks on navigation because it remounts on every route ([#754](https://github.com/mathewmusango/emuplane/issues/754)) ([de8b730](https://github.com/mathewmusango/emuplane/commit/de8b730e01cc8c582f022115116b79fa45e3dec0))
- test: add browser E2E and accessibility coverage for the console ([#776](https://github.com/mathewmusango/emuplane/issues/776)) ([c30b2eb](https://github.com/mathewmusango/emuplane/commit/c30b2eb7cf484f6b0d2af8ccc5c99858d0ed59f4))
- Console: use the copy icon for every clipboard action ([#806](https://github.com/mathewmusango/emuplane/issues/806)) ([5a22623](https://github.com/mathewmusango/emuplane/commit/5a2262365127088ffef95dee0d04d498ff2292dc))
- Coverage: count unbuilt GUI actions as gaps instead of non-console operations ([#808](https://github.com/mathewmusango/emuplane/issues/808)) ([2d74328](https://github.com/mathewmusango/emuplane/commit/2d74328da6dd2b6417090eb7ed60f4d305726e14))
- docs: fix two stale statements flagged in the 0.17.0 review ([#813](https://github.com/mathewmusango/emuplane/issues/813)) ([9727add](https://github.com/mathewmusango/emuplane/commit/9727add347c27f1a95e216d1e4ea2b280f64ebde))

### Security

- fix: enforce SigV4 request time window and presigned URL expiry ([#775](https://github.com/mathewmusango/emuplane/issues/775)) ([bd6a894](https://github.com/mathewmusango/emuplane/commit/bd6a894ca5c78a8d4378727333b8ed7328ea1441))

## [v0.16.0] - 2026-12-17

### Added

- Console: the rest of the Lambda function lifecycle ([#639](https://github.com/mathewmusango/emuplane/issues/639)) ([d169beb](https://github.com/mathewmusango/emuplane/commit/d169beb7bf1253373b496b2f37ee40c5411905c9))
- Console: DynamoDB table settings and the item paths beyond scan ([#642](https://github.com/mathewmusango/emuplane/issues/642)) ([865c077](https://github.com/mathewmusango/emuplane/commit/865c077ea4edcbfd4d6864cf68751fa8b6ae25f4))
- Console: CloudWatch Logs groups, streams, events and a bounded tail ([#644](https://github.com/mathewmusango/emuplane/issues/644)) ([b64dec3](https://github.com/mathewmusango/emuplane/commit/b64dec3332f00d81997bab70ed99de288a776c7b))
- Persist the emulator store across StatefulSet restart and deletion ([#704](https://github.com/mathewmusango/emuplane/issues/704)) ([ff9b678](https://github.com/mathewmusango/emuplane/commit/ff9b678bf7cecc8f1d4afca0dcd000657083f44a))
- Lambda console: full operation coverage and AWS-style pages ([#721](https://github.com/mathewmusango/emuplane/issues/721)) ([704c8f1](https://github.com/mathewmusango/emuplane/commit/704c8f1da60cc3781d28dad593ed2215ac40f49b))
- DynamoDB console: full operation coverage and AWS-style pages ([#722](https://github.com/mathewmusango/emuplane/issues/722)) ([bf73fac](https://github.com/mathewmusango/emuplane/commit/bf73faca6b536b054a7147c6f2e16734eee17759))
- ElastiCache console: pages, create flows and full operation coverage ([#723](https://github.com/mathewmusango/emuplane/issues/723)) ([69597b3](https://github.com/mathewmusango/emuplane/commit/69597b39ba27b3852c39819424909f822b737bf6))
- CloudWatch Metrics console: metrics, alarms and dashboards ([#724](https://github.com/mathewmusango/emuplane/issues/724)) ([c8b0c3b](https://github.com/mathewmusango/emuplane/commit/c8b0c3bc614d2447ee936199718cae646070f3fd))
- Console: complete official service icons and catalogue coverage journey ([#729](https://github.com/mathewmusango/emuplane/issues/729)) ([3339dba](https://github.com/mathewmusango/emuplane/commit/3339dba246783199b47622fece3a99146c1719a1))
- Console polish: shell layout, documentation switch and dependency-service CLI/SDK coverage ([#731](https://github.com/mathewmusango/emuplane/issues/731)) ([fe83314](https://github.com/mathewmusango/emuplane/commit/fe833146f73376cb77711f58666f64a558127ec3))

### Changed

- Password reset: root by email, IAM by account and user name ([#136](https://github.com/mathewmusango/emuplane/issues/136)) ([533f539](https://github.com/mathewmusango/emuplane/commit/533f5390e6dc4a05781968301aab154d5f97ba33))
- Publish the role images as their own packages ([#653](https://github.com/mathewmusango/emuplane/issues/653)) ([f757a7f](https://github.com/mathewmusango/emuplane/commit/f757a7f2c45034fc6223d61a67c6d9b5f86bc514))

### Fixed

- S3 Control requests to the account-prefixed host 404 at the Kubernetes Gateway ([#632](https://github.com/mathewmusango/emuplane/issues/632)) ([9864d33](https://github.com/mathewmusango/emuplane/commit/9864d33531539101ab4de472c00f35aedb068ab0))
- The release races one shared latest tag across every role image ([#650](https://github.com/mathewmusango/emuplane/issues/650)) ([5acae87](https://github.com/mathewmusango/emuplane/commit/5acae879ea0ff49b78e4d9f09b514afdda2c1538))
- Cilium policy: make DNS an L7 rule and open the configured mail relay ([#684](https://github.com/mathewmusango/emuplane/issues/684)) ([5846422](https://github.com/mathewmusango/emuplane/commit/5846422824caa32c54100f0da14a8c7445f67e30))
- The emulator NetworkPolicy admits a console peer that never connects ([#705](https://github.com/mathewmusango/emuplane/issues/705)) ([8ee1a0a](https://github.com/mathewmusango/emuplane/commit/8ee1a0a8f2444899cdbfff66eff0249c1ab5f3b2))
- Console: restore missing DynamoDB and Lambda actions and align the coverage pages ([#713](https://github.com/mathewmusango/emuplane/issues/713)) ([08ece30](https://github.com/mathewmusango/emuplane/commit/08ece3004da228dac4daa6bf2dec91492d4a093d))

### Security

- Security: stop printing the generated reset password to the terminal ([#657](https://github.com/mathewmusango/emuplane/issues/657)) ([5e0670a](https://github.com/mathewmusango/emuplane/commit/5e0670a5c0f5096151c548603ee6a554e86630c1))
- Charts publish unsigned to Artifact Hub ([#668](https://github.com/mathewmusango/emuplane/issues/668)) ([28bbbc7](https://github.com/mathewmusango/emuplane/commit/28bbbc7c21ff0964c8e3e1062e92d652d3b0de00))
- Security: pin the control workloads to the image's high UID and GID ([#672](https://github.com/mathewmusango/emuplane/issues/672)) ([9f8beea](https://github.com/mathewmusango/emuplane/commit/9f8beeae43e141fb416c1b0768431a5e07c8222c))
- security: mount the mail secret as files, not environment values ([#690](https://github.com/mathewmusango/emuplane/issues/690)) ([4fc6015](https://github.com/mathewmusango/emuplane/commit/4fc60159ea0e7ce38727a5c6d4225afc3243ffd7))
- security: run the control pods in a user namespace ([#691](https://github.com/mathewmusango/emuplane/issues/691)) ([e46f428](https://github.com/mathewmusango/emuplane/commit/e46f4284672ceb0c21e8cefa67ecc3c03f264354))
- security: ask for the RuntimeDefault AppArmor profile ([#692](https://github.com/mathewmusango/emuplane/issues/692)) ([31292bc](https://github.com/mathewmusango/emuplane/commit/31292bc3a94a3745753401239f4164b862249225))

## [v0.15.2] - 2026-12-12

### Fixed

- About reports dev: the version file is written where state.py does not read it ([#645](https://github.com/mathewmusango/emuplane/issues/645)) ([4d1a537](https://github.com/mathewmusango/emuplane/commit/4d1a537d6d511640605dc6a0aed2af80c1301be1))
- Auto tokens write one Secret with two keys instead of a named Secret per token ([#647](https://github.com/mathewmusango/emuplane/issues/647)) ([ba57b77](https://github.com/mathewmusango/emuplane/commit/ba57b777b886845faa35c164db4144ddbbb778b9))

## [v0.15.1] - 2026-12-11

### Security

- security: the chart fetch follows any scheme a published index names ([#622](https://github.com/mathewmusango/emuplane/issues/622)) ([0466733](https://github.com/mathewmusango/emuplane/commit/046673304b9c360083576494cf7922cf9f7ea093))

## [v0.15.0] - 2026-12-11

### Added

- charts: OCI distribution and an honest Artifact Hub listing ([#542](https://github.com/mathewmusango/emuplane/issues/542)) ([7f8c5ec](https://github.com/mathewmusango/emuplane/commit/7f8c5ec73e0dd935b78c4e3c2bc4f3c818b5028e))
- s3: preview objects by type, drop the Content tab, and add a parent row ([#551](https://github.com/mathewmusango/emuplane/issues/551)) ([7bdd639](https://github.com/mathewmusango/emuplane/commit/7bdd6391362f6dae1fb4df4c3fe7e2e1f8121974))
- Add a read-only service catalogue ([#556](https://github.com/mathewmusango/emuplane/issues/556)) ([2a7ca4c](https://github.com/mathewmusango/emuplane/commit/2a7ca4c9d69728689e9233722d52db0846f97ea2))
- Add Gateway exposure and generated values docs ([#558](https://github.com/mathewmusango/emuplane/issues/558)) ([02d2393](https://github.com/mathewmusango/emuplane/commit/02d2393dc20a7f686212e467441d0975014dd0d8))
- Bearer token from a Secret (EP_API_TOKEN / EP_API_TOKEN_FILE) ([#577](https://github.com/mathewmusango/emuplane/issues/577)) ([9b7aac3](https://github.com/mathewmusango/emuplane/commit/9b7aac3741794c2b5e0c9d48343a1eda36eb8ac6))
- Separate the API bearer token from the gateway control token ([#606](https://github.com/mathewmusango/emuplane/issues/606)) ([6047a83](https://github.com/mathewmusango/emuplane/commit/6047a8396d0742013bd60d1cbcd94e698ccf0653))

### Changed

- charts: one emuplane chart, Kubernetes microservices only ([#562](https://github.com/mathewmusango/emuplane/issues/562)) ([6415c6f](https://github.com/mathewmusango/emuplane/commit/6415c6fd087fc6df6bd98bfd46edb9a82880aacf))
- The Helm charts always run the gateway behind the verifier ([#571](https://github.com/mathewmusango/emuplane/issues/571)) ([852eb00](https://github.com/mathewmusango/emuplane/commit/852eb0006ad01ce635ea0736aa3d88ce924c6828))
- Expose one host: /, /control-api, /gateway ([#578](https://github.com/mathewmusango/emuplane/issues/578)) ([94764a3](https://github.com/mathewmusango/emuplane/commit/94764a3d7a225ac98988181b00f320064b8e4e0f))
- Gateway is the brain for S3: MFA delete, owner audit, principal-signed console calls ([#580](https://github.com/mathewmusango/emuplane/issues/580)) ([a15ad6b](https://github.com/mathewmusango/emuplane/commit/a15ad6b9a24708f2ebd40840f84226307c803636))
- Account: own the name, contact, colour and closure ([#584](https://github.com/mathewmusango/emuplane/issues/584)) ([ffe47a3](https://github.com/mathewmusango/emuplane/commit/ffe47a39dc687c48904dc9a839ac4fb6d6a3b78a))
- Charts: keep emuplane and ministack independent with explicit policy defaults ([#595](https://github.com/mathewmusango/emuplane/issues/595)) ([61eb7fc](https://github.com/mathewmusango/emuplane/commit/61eb7fc1cf9a752d2da4adaedc8c2ce9da88a5db))

### Fixed

- Keep the current URL when the signed-in identity changes ([#292](https://github.com/mathewmusango/emuplane/issues/292)) ([804c857](https://github.com/mathewmusango/emuplane/commit/804c857f09cb7e0417587d66c1b536f50ba70158))
- Read a bucket's real region and open objects inline ([#557](https://github.com/mathewmusango/emuplane/issues/557)) ([9f3c504](https://github.com/mathewmusango/emuplane/commit/9f3c5042b5d4a802f2da3ba23d6c73094e57ee7c))
- Console links must stay under /console, and the account colour must be real ([#591](https://github.com/mathewmusango/emuplane/issues/591)) ([84ee56b](https://github.com/mathewmusango/emuplane/commit/84ee56bf14489a67d08aacee3a179c3cee5fb09f))
- Console: land sign-up on /console and load the brand mark under the prefix ([#596](https://github.com/mathewmusango/emuplane/issues/596)) ([b88183b](https://github.com/mathewmusango/emuplane/commit/b88183bf5def488872de014db877bf2c1f5fa045))
- IAM provisioning fails in the split: CreateUser dials the console's localhost ([#605](https://github.com/mathewmusango/emuplane/issues/605)) ([f136269](https://github.com/mathewmusango/emuplane/commit/f136269ba5446c9d3ad7fb44f396e5a9cba0b8f6))
- docs: a burst of merges cancels the queued site deploy ([#611](https://github.com/mathewmusango/emuplane/issues/611)) ([be7b1a0](https://github.com/mathewmusango/emuplane/commit/be7b1a0f94138ce8b358a55d3032e2805ce51421))

## [v0.14.0] - 2026-12-05

### Added

- Sign the release images with Cosign ([#475](https://github.com/mathewmusango/emuplane/issues/475)) ([de15a7f](https://github.com/mathewmusango/emuplane/commit/de15a7f08613b4a78ace836576a3e126367bd62c))
- One chart per component, published as a chart repository ([#477](https://github.com/mathewmusango/emuplane/issues/477)) ([ee18bb9](https://github.com/mathewmusango/emuplane/commit/ee18bb947e50ee3228117c4929b43deca6b919b5))
- Run the emulator in its own privileged namespace with dind ([#493](https://github.com/mathewmusango/emuplane/issues/493)) ([1f554a9](https://github.com/mathewmusango/emuplane/commit/1f554a94838fde6b1d5e4b249c3eb350a0bf908e))

### Changed

- Pods name their AppArmor profile ([#468](https://github.com/mathewmusango/emuplane/issues/468)) ([61803f6](https://github.com/mathewmusango/emuplane/commit/61803f65d67509f731327195a9e52f9f7b255a14))
- The namespace enforces Pod Security baseline ([#471](https://github.com/mathewmusango/emuplane/issues/471)) ([10ed6bc](https://github.com/mathewmusango/emuplane/commit/10ed6bccfded2b084c17441a3a4df22e2da8542d))
- The namespace can start closed: opt-in default-deny ([#473](https://github.com/mathewmusango/emuplane/issues/473)) ([269ce8c](https://github.com/mathewmusango/emuplane/commit/269ce8c84ffa0c09b24430e7b0bd97a7573a992c))
- The gateway verifies SigV4 ([#481](https://github.com/mathewmusango/emuplane/issues/481)) ([17ef606](https://github.com/mathewmusango/emuplane/commit/17ef6065b170a7070af38f2bb623947afbfb8e90))
- The control refuses to front an emulator that answers unsigned calls ([#482](https://github.com/mathewmusango/emuplane/issues/482)) ([27c8311](https://github.com/mathewmusango/emuplane/commit/27c8311b48cbcc64c075618fe1f26a11060ce1ff))

### Fixed

- The web NetworkPolicy blocks the web's own health poll ([#463](https://github.com/mathewmusango/emuplane/issues/463)) ([b323547](https://github.com/mathewmusango/emuplane/commit/b323547f9ccc938b4e525cf08c284dfce554d29e))
- The console talks to the emulator through the gateway, health included ([#466](https://github.com/mathewmusango/emuplane/issues/466)) ([069660b](https://github.com/mathewmusango/emuplane/commit/069660b5776a83ef52d19ad0e06276257f1d2379))

### Security

- Docs site: override dompurify and websocket-driver for OSV ([#500](https://github.com/mathewmusango/emuplane/issues/500)) ([2587b4e](https://github.com/mathewmusango/emuplane/commit/2587b4e79a1bc34e1a51e5503563d7d5d20abec4))

## [v0.13.0] - 2026-12-02

### Added

- Start one role at a time: --role / EP_ROLE ([#432](https://github.com/mathewmusango/emuplane/issues/432)) ([cba8f5e](https://github.com/mathewmusango/emuplane/commit/cba8f5e4684753a694b2c8bc9dca37bd79a90824))
- Publish one image per role ([#436](https://github.com/mathewmusango/emuplane/issues/436)) ([0bb3653](https://github.com/mathewmusango/emuplane/commit/0bb3653539cdc36ef4c71b044749925eafd5823b))
- A compose file for the role images ([#446](https://github.com/mathewmusango/emuplane/issues/446)) ([4a5f5a9](https://github.com/mathewmusango/emuplane/commit/4a5f5a9e1ee260978cdd2fc2c2e83d587bb58c85))
- Kubernetes deployment assets for the role images ([#448](https://github.com/mathewmusango/emuplane/issues/448)) ([b2832c4](https://github.com/mathewmusango/emuplane/commit/b2832c4ac3f605a996ebeef96f2eecd3ce892ece))

### Changed

- The gateway is the only path to the emulator's APIs, DynamoDB included ([#133](https://github.com/mathewmusango/emuplane/issues/133)) ([34afcc8](https://github.com/mathewmusango/emuplane/commit/34afcc8528390fbaa87cfadacfb86749d799662a))

### Fixed

- Recently visited only records the generic resource list ([#423](https://github.com/mathewmusango/emuplane/issues/423)) ([0e77eaf](https://github.com/mathewmusango/emuplane/commit/0e77eaf00eed407d553f01e0aa83297bb5728524))
- Release: plan leaves a superseded release pull request open ([#438](https://github.com/mathewmusango/emuplane/issues/438)) ([af0c732](https://github.com/mathewmusango/emuplane/commit/af0c73273e7eaff7b471ca1b6028161f81e08d04))

## [v0.12.0] - 2026-12-01

### Added

- Declare the MiniStack support window as a per-version compatibility chain ([#361](https://github.com/mathewmusango/emuplane/issues/361)) ([dc81ddb](https://github.com/mathewmusango/emuplane/commit/dc81ddb2704ccd3625ec1e3ae5344cb383732602))
- Make the suite green across MiniStack 1.5.41–1.5.45 ([#364](https://github.com/mathewmusango/emuplane/issues/364)) ([2482bef](https://github.com/mathewmusango/emuplane/commit/2482befd36a1f23f6162a568ad14d049e5c4ae31))
- ECR: a repositories page, laid out as the AWS console's ([#366](https://github.com/mathewmusango/emuplane/issues/366)) ([b5b7925](https://github.com/mathewmusango/emuplane/commit/b5b79255f683b2d5f3b49cf5a013b8568234ec3d))
- The gateway serves the ECR registry protocol, and the architecture is a test ([#367](https://github.com/mathewmusango/emuplane/issues/367)) ([cb7025a](https://github.com/mathewmusango/emuplane/commit/cb7025a9d83d4c1ea4865d8f9af09a17f58ed3b3))
- The control says which of the two failures happened, and waits for the emulator at startup ([#368](https://github.com/mathewmusango/emuplane/issues/368)) ([7b1cec2](https://github.com/mathewmusango/emuplane/commit/7b1cec28a028143f38915a171a80533b7404175b))
- ECR image sizes come from every manifest the repository holds, and the images tab can cache them ([#369](https://github.com/mathewmusango/emuplane/issues/369)) ([4e86911](https://github.com/mathewmusango/emuplane/commit/4e8691167bf592df0c2af06db7fa0b597cbb0603))

### Changed

- MiniStack compatibility: 1.5.40, 1.5.41 and 1.5.42, with a per-version change table ([#286](https://github.com/mathewmusango/emuplane/issues/286))
- The backend and the version are read, not configured ([#373](https://github.com/mathewmusango/emuplane/issues/373)) ([7dbddd9](https://github.com/mathewmusango/emuplane/commit/7dbddd91b2cdbb0b2fa8517a26003d6cb2fe4e0c))
- A pull request should run the floor and the ceiling, not the whole emulator window ([#396](https://github.com/mathewmusango/emuplane/issues/396)) ([e7cc4ac](https://github.com/mathewmusango/emuplane/commit/e7cc4ac5fcae249b1f47b11dc13e2d2f19c354a1))
- Every resource page should say where its documentation lives ([#411](https://github.com/mathewmusango/emuplane/issues/411)) ([14a183d](https://github.com/mathewmusango/emuplane/commit/14a183de2f3c68b94c18cc6a0adcaea7d79eb04e))
- One table convention across the console, with a modern theme ([#414](https://github.com/mathewmusango/emuplane/issues/414)) ([027f6da](https://github.com/mathewmusango/emuplane/commit/027f6da9ea538cd0b1f0b1a87086065443c6eb0e))
- Resource pages carry their region in the address, and ECR tables select one row ([#419](https://github.com/mathewmusango/emuplane/issues/419)) ([68b9fe2](https://github.com/mathewmusango/emuplane/commit/68b9fe2bb806f0bd20268f148cfbda2b369a1c5f))

### Fixed

- The region comes from the address bar, and a resource page fixes it ([#370](https://github.com/mathewmusango/emuplane/issues/370)) ([a0507fb](https://github.com/mathewmusango/emuplane/commit/a0507fb4843a1054f7314050640019b79dccbfdc))
- The badge workflow cannot push: GH_TOKEN is set for one step, not the job ([#390](https://github.com/mathewmusango/emuplane/issues/390)) ([8c8d4ed](https://github.com/mathewmusango/emuplane/commit/8c8d4edf0bd010ea351852730ade9ed6637e4ec8))
- Release: plan reads a GitHub API error as "no pull request" and tries to create a duplicate ([#392](https://github.com/mathewmusango/emuplane/issues/392)) ([5b6f10e](https://github.com/mathewmusango/emuplane/commit/5b6f10efd856bde5781e2b94fc2559f2f20b1557))
- The generated badges run their versions together ([#394](https://github.com/mathewmusango/emuplane/issues/394)) ([7a2c103](https://github.com/mathewmusango/emuplane/commit/7a2c103a094b53a885b623b9e1c20717fa7f0378))
- The version dividers in the generated badges are too faint to see ([#397](https://github.com/mathewmusango/emuplane/issues/397)) ([9d88702](https://github.com/mathewmusango/emuplane/commit/9d8870286e36147e65aee615e7a114183bccffed))
- A bookends-only run would grey out the three middle emulator versions on the badge ([#400](https://github.com/mathewmusango/emuplane/issues/400)) ([76394ed](https://github.com/mathewmusango/emuplane/commit/76394ed63ee3558a4adc0b2481e0096973408bd6))
- The badge never repaints the middle releases: the nightly does not publish ([#402](https://github.com/mathewmusango/emuplane/issues/402)) ([e54bcce](https://github.com/mathewmusango/emuplane/commit/e54bccef13b4b91b1584b3e2d40871f3907935a2))
- Badges list the oldest version first; the newest should lead ([#404](https://github.com/mathewmusango/emuplane/issues/404)) ([81ccc07](https://github.com/mathewmusango/emuplane/commit/81ccc077688cda603165f3ab008978c26e34d7ce))
- The emulator badge's label should be lowercase, like the interpreter's ([#406](https://github.com/mathewmusango/emuplane/issues/406)) ([d45ee6b](https://github.com/mathewmusango/emuplane/commit/d45ee6b8b8430be6573811cdd6f541a214e8c4a9))
- Back to a resource list makes the region flip between two values ([#413](https://github.com/mathewmusango/emuplane/issues/413)) ([842a5f0](https://github.com/mathewmusango/emuplane/commit/842a5f09c1cadc643aef0e4c5b131b69c782b8ab))
- Bump cross-spawn past the published advisory in the docs toolchain ([#417](https://github.com/mathewmusango/emuplane/issues/417)) ([3ff5b88](https://github.com/mathewmusango/emuplane/commit/3ff5b8888847b2bac481f5c4ca9bd93475f7910a))

## [v0.11.0] - 2026-11-27

### Added

- A request inspector for the gateway: see the wire traffic ([#297](https://github.com/mathewmusango/emuplane/issues/297)) ([371140c](https://github.com/mathewmusango/emuplane/commit/371140cc7522d92cc6e6fda692b296b0fb9ab78b))
- An OpenAPI document for the control API, generated from the route table ([#353](https://github.com/mathewmusango/emuplane/issues/353)) ([a060644](https://github.com/mathewmusango/emuplane/commit/a0606447eaecb0c478b75592852e7ffec353f364))

## [v0.10.0] - 2026-11-26

### Added

- Coverage: every CloudFormation operation row has a page and a test ([#302](https://github.com/mathewmusango/emuplane/issues/302)) ([af6740b](https://github.com/mathewmusango/emuplane/commit/af6740bb37d912b82564e84b530831a40b303a4a))
- Coverage: the Core services ([#303](https://github.com/mathewmusango/emuplane/issues/303)) ([e134719](https://github.com/mathewmusango/emuplane/commit/e134719a43239eff5894e23beac373bee4ec294d))
- Coverage: the Extended services ([#304](https://github.com/mathewmusango/emuplane/issues/304)) ([c5e8967](https://github.com/mathewmusango/emuplane/commit/c5e8967392348982f919afaafcf45f461c77c10b))
- Coverage: the Infrastructure services ([#305](https://github.com/mathewmusango/emuplane/issues/305)) ([11b5e9c](https://github.com/mathewmusango/emuplane/commit/11b5e9ce89117ae3e7799c5be2d3d3eb14f8e645))
- Coverage: EKS, DocumentDB and Managed Service for Apache Flink ([#306](https://github.com/mathewmusango/emuplane/issues/306)) ([6e32a56](https://github.com/mathewmusango/emuplane/commit/6e32a565739e3ca428ba62a101eaf69772e58683))
- Coverage: the Bedrock control plane (66 operations) ([#307](https://github.com/mathewmusango/emuplane/issues/307)) ([52fc40d](https://github.com/mathewmusango/emuplane/commit/52fc40d33c9328400bb867b06c4af834ffbbfd22))
- Coverage: the Bedrock Agent control plane (72 operations) ([#308](https://github.com/mathewmusango/emuplane/issues/308)) ([785347f](https://github.com/mathewmusango/emuplane/commit/785347fb326437264137f26ec7855f70c6f99391))
- Docs: every section has a landing page, and coverage is its own section ([#314](https://github.com/mathewmusango/emuplane/issues/314)) ([2655b6b](https://github.com/mathewmusango/emuplane/commit/2655b6bc12a3d56e1eeee7b1e9bf172ef8e5c427))
- Docs: a Docker-compatible Podman socket for the services that run containers ([#315](https://github.com/mathewmusango/emuplane/issues/315)) ([602ad85](https://github.com/mathewmusango/emuplane/commit/602ad859c35dd584d439ab110ccbcfccb248c541))
- Coverage: Resource Groups ([#329](https://github.com/mathewmusango/emuplane/issues/329)) ([f751b4f](https://github.com/mathewmusango/emuplane/commit/f751b4fd593bb25a3440ec74e48fe49328ad9224))
- Deploy: a full compose file that mounts the runtime socket ([#331](https://github.com/mathewmusango/emuplane/issues/331)) ([8ca9009](https://github.com/mathewmusango/emuplane/commit/8ca9009e1cdf194dc146d67f53697ae13aff2c2d))

### Changed

- Console: About reports the instance readings, Home stops doing so ([#313](https://github.com/mathewmusango/emuplane/issues/313)) ([8320168](https://github.com/mathewmusango/emuplane/commit/83201682c8b51f94328f9a21b26efa92a4ce6794))

## [v0.9.0] - 2026-11-23

### Added

- An IAM console: users, roles, policies, groups, providers, settings, MFA and sign-in links ([#134](https://github.com/mathewmusango/emuplane/issues/134))

## [v0.8.0] - 2026-11-22

### Added

- About shows the emulator's version but not Emuplane's ([#267](https://github.com/mathewmusango/emuplane/issues/267))
- The Account page reads the four account operations the emulator answers ([#274](https://github.com/mathewmusango/emuplane/issues/274))
- Home has no Emuplane widget, and the health line does not name the backend ([#279](https://github.com/mathewmusango/emuplane/issues/279))

### Changed

- The account dropdown offers Service quotas and Billing, which go nowhere ([#265](https://github.com/mathewmusango/emuplane/issues/265))
- The System menu is gone and Settings is Billing and Cost Management › Account ([#270](https://github.com/mathewmusango/emuplane/issues/270))

### Fixed

- Taking out the System group also removed About from the sidebar ([#272](https://github.com/mathewmusango/emuplane/issues/272))
- The Account page drops the profile and key cards, and /Account was a 404 ([#276](https://github.com/mathewmusango/emuplane/issues/276))

## [v0.7.0] - 2026-11-21

### Added

- The reference has an STS coverage page ([#254](https://github.com/mathewmusango/emuplane/issues/254))

### Changed

- The services menu lists only services with a mark and a page ([#257](https://github.com/mathewmusango/emuplane/issues/257))

### Fixed

- The release plan bumps the compose tags but not the tag a page names ([#259](https://github.com/mathewmusango/emuplane/issues/259))
- The STS page reads not yet where the console is not the answer ([#261](https://github.com/mathewmusango/emuplane/issues/261))

## [v0.6.1] - 2026-11-21

### Fixed

- The release artifacts job never checked out the repository ([#245](https://github.com/mathewmusango/emuplane/issues/245))

## [v0.6.0] - 2026-11-21

### Added

- Ship the compose files as a release asset ([#234](https://github.com/mathewmusango/emuplane/issues/234))

### Fixed

- The Console not built page names a path this repository dropped ([#235](https://github.com/mathewmusango/emuplane/issues/235))

### Security

- Audit Python dependencies with OSV-Scanner ([#236](https://github.com/mathewmusango/emuplane/issues/236))

## [v0.5.1] - 2026-11-21

### Security

- The dev server's uuid is past the advisory ([#211](https://github.com/mathewmusango/emuplane/issues/211))
- The image ships libssl and zlib versions Alpine has already fixed ([#214](https://github.com/mathewmusango/emuplane/issues/214))
- The Python dependency is pinned by version, not by hash ([#216](https://github.com/mathewmusango/emuplane/issues/216))
- Two workflows grant write to the default token at the top level ([#218](https://github.com/mathewmusango/emuplane/issues/218))
- The badge and changelog clients inherit TLS verification from the interpreter ([#226](https://github.com/mathewmusango/emuplane/issues/226))

## [v0.5.0] - 2026-11-20

### Changed

- The image carries the v-prefixed tag too ([#189](https://github.com/mathewmusango/emuplane/issues/189))

### Fixed

- The quickstart names image tags that never shipped ([#201](https://github.com/mathewmusango/emuplane/issues/201))

## [v0.4.0] - 2026-11-20

### Changed

- The README hero is a bare heading; give it a banner ([#191](https://github.com/mathewmusango/emuplane/issues/191))
- The docs intro opens on a bare heading, like the README did ([#193](https://github.com/mathewmusango/emuplane/issues/193))

### Fixed

- The version menu claims 0.3.2, a version that does not exist ([#174](https://github.com/mathewmusango/emuplane/issues/174))

## [v0.3.1] - 2026-11-20

### Fixed

- The changelog page misses v0.3.0, so the docs deploy is red ([#165](https://github.com/mathewmusango/emuplane/issues/165))
- Release plan writes CHANGELOG.md but never regenerates the changelog page ([#168](https://github.com/mathewmusango/emuplane/issues/168))
- The Docs navbar item still points at /docs/next after the 0.3.0 freeze ([#169](https://github.com/mathewmusango/emuplane/issues/169))

## [v0.3.0] - 2026-11-19

### Added

- The reference has IAM, account and S3 Files coverage pages ([#141](https://github.com/mathewmusango/emuplane/issues/141))

### Changed

- Deployment files live in a Docker-compose/ folder, with traefik variants ([#132](https://github.com/mathewmusango/emuplane/issues/132))
- EP_BACKEND_URL defaults to http://localhost:4566 ([#135](https://github.com/mathewmusango/emuplane/issues/135))
- Documentation: a tab per area, a generated changelog, and the console in pictures ([#139](https://github.com/mathewmusango/emuplane/issues/139))
- The profile table is MiniStack and generic, and MiniStack is the default ([#144](https://github.com/mathewmusango/emuplane/issues/144))
- Publish the contribution policy on the docs site ([#154](https://github.com/mathewmusango/emuplane/issues/154))
- README points at the contribution policy ([#163](https://github.com/mathewmusango/emuplane/issues/163))

### Fixed

- The bucket's Versions table gives every pre-versioning object the same key ([#140](https://github.com/mathewmusango/emuplane/issues/140))
- The test suite runs the whole Python range the badge claims ([#161](https://github.com/mathewmusango/emuplane/issues/161))

## [v0.2.2] - 2026-11-18

### Security

- control: an anonymous ListBuckets is refused at the gateway ([#119](https://github.com/mathewmusango/emuplane/issues/119))

## [v0.2.1] - 2026-11-18

### Fixed

- compose: the all-in-one stack runs the pinned emulator, and the README says so ([#106](https://github.com/mathewmusango/emuplane/issues/106))

### Security

- control: the access point parser refuses a document that declares entities ([#99](https://github.com/mathewmusango/emuplane/issues/99))
- control: every XML parser refuses a DTD, and defusedxml is pinned ([#102](https://github.com/mathewmusango/emuplane/issues/102))
- control: response headers cannot carry a line break, and an email is bounded before its pattern ([#116](https://github.com/mathewmusango/emuplane/issues/116))

## [v0.2.0] - 2026-11-18

### Added

- S3 console: upload objects and edit them in place ([#89](https://github.com/mathewmusango/emuplane/issues/89))
- S3 console: versions, incomplete uploads and object ACLs ([#90](https://github.com/mathewmusango/emuplane/issues/90))
- S3 console: bucket properties, permissions and configuration ([#91](https://github.com/mathewmusango/emuplane/issues/91))
- S3: enforce MFA delete at the gateway ([#92](https://github.com/mathewmusango/emuplane/issues/92))
- S3 console: access points, Multi-Region and Object Lambda ([#93](https://github.com/mathewmusango/emuplane/issues/93))

### Changed

- S3 console: browse buckets and objects as folders ([#88](https://github.com/mathewmusango/emuplane/issues/88))

### Fixed

- S3: page every listing instead of truncating it ([#94](https://github.com/mathewmusango/emuplane/issues/94))

## [v0.1.2] - 2026-11-17

### Fixed

- The release publishes without its SBOM, checksums and digest ([#62](https://github.com/mathewmusango/emuplane/issues/62))
- The release plan re-opens a release that already shipped ([#63](https://github.com/mathewmusango/emuplane/issues/63))

## [v0.1.1] - 2026-11-17

### Fixed

- The release image scans its own pip, and fails ([#57](https://github.com/mathewmusango/emuplane/issues/57))

## [v0.1.0] - 2026-11-17

### Added

- Accounts are created the way AWS creates them: root owns the account, IAM users join it, and one address signs in one principal. ([#1](https://github.com/mathewmusango/emuplane/issues/1))
- The gateway maps each request to its account and its enabled regions, then forwards it untouched. ([#2](https://github.com/mathewmusango/emuplane/issues/2))
- Buckets and objects are listed, opened, uploaded, copied, tagged and deleted from the console. ([#3](https://github.com/mathewmusango/emuplane/issues/3))
- Access points open in full, including the Multi-Region create operation described by its token. ([#4](https://github.com/mathewmusango/emuplane/issues/4))
- Every advertised S3 operation is tested, and the coverage ledger is generated rather than claimed. ([#5](https://github.com/mathewmusango/emuplane/issues/5))
- Emulators are profiles, selected in .env rather than forked. ([#6](https://github.com/mathewmusango/emuplane/issues/6))
- The documentation site publishes from the repository and keeps a copy per release. ([#9](https://github.com/mathewmusango/emuplane/issues/9))
- The changelog is generated from issues, and CI refuses a change with no issue behind it. ([#10](https://github.com/mathewmusango/emuplane/issues/10))
- A deployment is an env file and a compose file; nothing else needs running. ([#15](https://github.com/mathewmusango/emuplane/issues/15))
- A release's tag, changelog, docs version and image are checked as one set. ([#17](https://github.com/mathewmusango/emuplane/issues/17))
- Every release publishes the image's SBOM, its checksum and the digest to pin. ([#18](https://github.com/mathewmusango/emuplane/issues/18))
- The documentation says where the console and the gateway answer. ([#24](https://github.com/mathewmusango/emuplane/issues/24))
- Bucket configuration is complete in the console, with every operation tested. ([#25](https://github.com/mathewmusango/emuplane/issues/25))
- Object tags, annotations, retention and legal hold are managed from the console. ([#26](https://github.com/mathewmusango/emuplane/issues/26))
- Multipart uploads can be started, completed and aborted. ([#27](https://github.com/mathewmusango/emuplane/issues/27))
- Multi-Region access points are created, described, dialled and deleted from the console. ([#28](https://github.com/mathewmusango/emuplane/issues/28))
- Object Lambda access points read back in full, not just as a row. ([#29](https://github.com/mathewmusango/emuplane/issues/29))
- Access points are created, read, given a policy and deleted. ([#30](https://github.com/mathewmusango/emuplane/issues/30))

### Fixed

- A root with no email address signs in by its account name. ([#12](https://github.com/mathewmusango/emuplane/issues/12))
- The sign-in landing page offers the password reset route. ([#13](https://github.com/mathewmusango/emuplane/issues/13))
- The deployment overlay no longer shadows the published compose file. ([#14](https://github.com/mathewmusango/emuplane/issues/14))
- The start script pulls the published image instead of assuming a build. ([#16](https://github.com/mathewmusango/emuplane/issues/16))
- The documentation's screenshot matches the console, and its images are checked. ([#21](https://github.com/mathewmusango/emuplane/issues/21))
- One brand file feeds the console's icons and the documentation's mark. ([#22](https://github.com/mathewmusango/emuplane/issues/22))
- The example addresses the deployment with no reverse proxy. ([#23](https://github.com/mathewmusango/emuplane/issues/23))
- The release plan reads pull requests instead of issues ([#55](https://github.com/mathewmusango/emuplane/issues/55))

### Security

- The container runs unprivileged, read-only, with no capabilities. ([#7](https://github.com/mathewmusango/emuplane/issues/7))
- Every read and write is scoped to the caller's account, and the bearer token is the only way across. ([#8](https://github.com/mathewmusango/emuplane/issues/8))
- An email address belongs to one principal, so a password reset can no longer land on another account. ([#11](https://github.com/mathewmusango/emuplane/issues/11))
- `main` accepts pull requests only, and nobody bypasses it. ([#19](https://github.com/mathewmusango/emuplane/issues/19))
- Tags are immutable and branch names cannot collide with a release. ([#20](https://github.com/mathewmusango/emuplane/issues/20))
- The docs toolchain's audit fails on high and critical ([#52](https://github.com/mathewmusango/emuplane/issues/52))
