{{/*
  Kubernetes is the microservices shape and nothing else: this chart always
  renders the bootstrap Job, the gateway and the console. `global.backend.host`
  is the emulator Service in its own release/namespace, so it is required.
*/}}
{{- define "emuplane.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $backend := dig "backend" (dict) $global -}}
{{- $host := default "" (dig "host" "" $backend) -}}
{{- if not $host -}}
{{- fail "set global.backend.host to the emulator's Service (host[:port])" -}}
{{- end -}}
{{- if contains "://" $host -}}
{{- $host -}}
{{- else -}}
{{- $tls := include "emuplane.backendTls" . | fromJson -}}
{{- $scheme := ternary "https" "http" $tls.enabled -}}
{{- printf "%s://%s" $scheme $host -}}
{{- end -}}
{{- end }}

{{/* The emulator's port for the egress rule: the port `global.backend.host` names, else 4566. */}}
{{- define "emuplane.backendPort" -}}
{{- $backend := dig "backend" (dict) (.Values.global | default dict) -}}
{{- $host := default "" (dig "host" "" $backend) -}}
{{- $host = regexReplaceAll "^[A-Za-z][A-Za-z0-9+.-]*://" $host "" -}}
{{- $host = regexReplaceAll "/.*$" $host "" -}}
{{- if and (contains ":" $host) (regexMatch "^[0-9]+$" (last (splitList ":" $host))) -}}
{{- last (splitList ":" $host) -}}
{{- else -}}
4566
{{- end -}}
{{- end }}

{{/* Effective emulator TLS: `global.backend.tls` with legacy `ssl` (enabled/verify) aliases. */}}
{{- define "emuplane.backendTls" -}}
{{- $backend := dig "backend" (dict) (.Values.global | default dict) -}}
{{- $tls := dig "tls" (dict) $backend -}}
{{- $enabled := dig "enabled" false $tls -}}
{{- $insecure := dig "insecure" true $tls -}}
{{- if hasKey $backend "ssl" -}}
{{- $ssl := dig "ssl" (dict) $backend -}}
{{- if or (dig "enabled" false $tls) (not (dig "insecure" true $tls)) -}}
{{- fail "global.backend.ssl is legacy; use global.backend.tls (enabled + insecure), not both" -}}
{{- end -}}
{{- $enabled = dig "enabled" false $ssl -}}
{{- $insecure = not (dig "verify" false $ssl) -}}
{{- end -}}
{{- toJson (dict "enabled" $enabled "insecure" $insecure) -}}
{{- end }}

{{/* The one public host; the `exposure` block owns it. */}}
{{- define "emuplane.publicHost" -}}
{{- .Values.exposure.host -}}
{{- end }}

{{/* The public URLs follow the hosts unless a full URL overrides them. */}}
{{- define "emuplane.consoleUrl" -}}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled -}}
{{- $prefix := dig "console" "pathPrefix" "/console" (.Values.exposure | default dict) -}}
{{- $host := include "emuplane.publicHost" . -}}
{{- if $host -}}
{{- $url := "" -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "%s://%s" $scheme $host -}}{{- end -}}
{{- printf "%s%s" $url $prefix -}}
{{- else -}}
{{- printf "http://localhost:4570%s" $prefix -}}
{{- end -}}
{{- end }}

{{/* The emulator owns the public root, so the gateway address carries no prefix. */}}
{{- define "emuplane.gatewayUrl" -}}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled -}}
{{- $host := include "emuplane.publicHost" . -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $host -}}{{- else -}}{{- printf "%s://%s" $scheme $host -}}{{- end -}}
{{- else -}}
http://localhost:4571
{{- end -}}
{{- end }}

{{/* The gateway this console calls: the in-release Service, never a value. */}}
{{- define "emuplane.web.clientUrl" -}}
http://emuplane-gateway:4571
{{- end }}

{{/* The labels every resource carries: the chart's version plus `global.commonLabels`. */}}
{{- define "emuplane.commonLabels" -}}
app.kubernetes.io/instance: {{ .Release.Name | quote }}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: Helm
{{- $global := .Values.global | default dict -}}
{{- with (dig "commonLabels" (dict) $global) }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{/* The shared config and secret the whole release mounts. */}}
{{- define "emuplane.configMapName" -}}
{{- $config := dig "configMap" (dict) (.Values.global | default dict) -}}
{{- default (printf "%s-config" .Release.Name) (dig "name" "" $config) -}}
{{- end }}

{{/* The Secret holding the mail password: `passwordSecret`, or `<release>-smtp-password` for inline `mail.password`. */}}
{{- define "emuplane.mailPasswordSecret" -}}
{{- $mail := dig "mail" (dict) (.Values.global | default dict) -}}
{{- if dig "existingSecret" "" $mail -}}
{{- else if dig "passwordSecret" "" $mail -}}
{{- dig "passwordSecret" "" $mail -}}
{{- else if dig "password" "" $mail -}}
{{- printf "%s-smtp-password" .Release.Name -}}
{{- end -}}
{{- end }}

{{- define "emuplane.mailPasswordKey" -}}
{{- $global := .Values.global | default dict -}}
{{- default "password" (dig "mail" "passwordKey" "" $global) -}}
{{- end }}

{{/* An existing Secret holding every EP_MAIL_* key, if `global.mail.existingSecret` is set. */}}
{{- define "emuplane.mailSecretName" -}}
{{- $global := .Values.global | default dict -}}
{{- dig "mail" "existingSecret" "" $global -}}
{{- end }}

{{/* The mail settings read from mounted files, never from environment values. */}}
{{- define "emuplane.mailFileEnv" -}}
{{- $mailSecret := include "emuplane.mailSecretName" . -}}
{{- $pwSecret := include "emuplane.mailPasswordSecret" . -}}
{{- if $mailSecret }}
- name: EP_MAIL_HOST_FILE
  value: /var/run/secrets/emuplane/mail/EP_MAIL_HOST
- name: EP_MAIL_PORT_FILE
  value: /var/run/secrets/emuplane/mail/EP_MAIL_PORT
- name: EP_MAIL_SECURITY_FILE
  value: /var/run/secrets/emuplane/mail/EP_MAIL_SECURITY
- name: EP_MAIL_USER_FILE
  value: /var/run/secrets/emuplane/mail/EP_MAIL_USER
- name: EP_MAIL_PASSWORD_FILE
  value: /var/run/secrets/emuplane/mail/EP_MAIL_PASSWORD
- name: EP_MAIL_FROM_FILE
  value: /var/run/secrets/emuplane/mail/EP_MAIL_FROM
{{- else if $pwSecret }}
- name: EP_MAIL_PASSWORD_FILE
  value: /var/run/secrets/emuplane/mail-password/password
{{- end }}
{{- end -}}

{{- define "emuplane.mailVolume" -}}
{{- $mailSecret := include "emuplane.mailSecretName" . -}}
{{- $pwSecret := include "emuplane.mailPasswordSecret" . -}}
{{- if $mailSecret }}
- name: mail
  secret:
    secretName: {{ $mailSecret }}
{{- else if $pwSecret }}
- name: mail-password
  secret:
    secretName: {{ $pwSecret }}
    items:
      - key: {{ include "emuplane.mailPasswordKey" . }}
        path: password
{{- end }}
{{- end -}}

{{- define "emuplane.mailVolumeMount" -}}
{{- $mailSecret := include "emuplane.mailSecretName" . -}}
{{- $pwSecret := include "emuplane.mailPasswordSecret" . -}}
{{- if $mailSecret }}
- name: mail
  mountPath: /var/run/secrets/emuplane/mail
  readOnly: true
{{- else if $pwSecret }}
- name: mail-password
  mountPath: /var/run/secrets/emuplane/mail-password
  readOnly: true
{{- end }}
{{- end -}}

{{/* The optional metrics token Secret; inline `token` creates it, `tokenSecret` names one. */}}
{{- define "emuplane.metricsSecretName" -}}
{{- $monitoring := include "emuplane.monitoring" . | fromJson -}}
{{- $pull := dig "metrics" "pull" (dict) $monitoring -}}
{{- if dig "tokenSecret" "" $pull -}}
{{- dig "tokenSecret" "" $pull -}}
{{- else if dig "token" "" $pull -}}
{{- printf "%s-metrics-token" .Release.Name -}}
{{- end -}}
{{- end }}

{{- define "emuplane.metricsSecretKey" -}}
{{- $monitoring := include "emuplane.monitoring" . | fromJson -}}
{{- default "token" (dig "metrics" "pull" "tokenKey" "" $monitoring) -}}
{{- end }}

{{- define "emuplane.metricsFileEnv" -}}
{{- if include "emuplane.metricsSecretName" . }}
- name: EP_METRICS_TOKEN_FILE
  value: /var/run/secrets/emuplane/metrics/token
{{- end }}
{{- end }}

{{- define "emuplane.monitoringHeadersEnv" -}}
{{- $monitoring := include "emuplane.monitoring" . | fromJson -}}
{{- with (dig "headersSecret" "" $monitoring) }}
- name: OTEL_EXPORTER_OTLP_HEADERS
  valueFrom:
    secretKeyRef:
      name: {{ . }}
      key: {{ dig "headersKey" "OTEL_EXPORTER_OTLP_HEADERS" $monitoring }}
{{- end }}
{{- $signals := list
      (dict "env" "METRICS" "block" (dig "metrics" "push" (dict) $monitoring))
      (dict "env" "LOGS" "block" (dig "logs" "otlp" (dict) $monitoring))
      (dict "env" "TRACES" "block" (dig "traces" "otlp" (dict) $monitoring)) -}}
{{- range $signal := $signals }}
{{- with (dig "headersSecret" "" $signal.block) }}
- name: OTEL_EXPORTER_OTLP_{{ $signal.env }}_HEADERS
  valueFrom:
    secretKeyRef:
      name: {{ . }}
      key: {{ dig "headersKey" "OTEL_EXPORTER_OTLP_HEADERS" $signal.block }}
{{- end }}
{{- end }}
{{- end }}

{{- define "emuplane.metricsVolume" -}}
{{- $secret := include "emuplane.metricsSecretName" . -}}
{{- if $secret }}
- name: metrics-token
  secret:
    secretName: {{ $secret }}
    items:
      - key: {{ include "emuplane.metricsSecretKey" . }}
        path: token
{{- end }}
{{- end }}

{{- define "emuplane.metricsVolumeMount" -}}
{{- if include "emuplane.metricsSecretName" . }}
- name: metrics-token
  mountPath: /var/run/secrets/emuplane/metrics
  readOnly: true
{{- end }}
{{- end }}

{{/* Where a token Secret is mounted. The whole Secret is mounted, so each key is a file. */}}
{{- define "emuplane.token.apiMount" -}}
/var/run/secrets/emuplane/api
{{- end }}

{{- define "emuplane.token.controlMount" -}}
/var/run/secrets/emuplane/control
{{- end }}

{{/* The Secret holding a token: the one values name, or the one the Job writes. */}}
{{- define "emuplane.token.secretName" -}}
{{- $t := dig "tokens" .name (dict) (.root.Values.global | default dict) -}}
{{- default (printf "%s-%s-token" .root.Release.Name .name) (dig "secretName" "" $t) -}}
{{- end }}

{{/* The key inside that Secret. */}}
{{- define "emuplane.token.secretKey" -}}
{{- $t := dig "tokens" .name (dict) (.root.Values.global | default dict) -}}
{{- default "token" (dig "secretKey" "" $t) -}}
{{- end }}

{{/* "true" when the chart generates this token: mode auto, and no Secret named. */}}
{{- define "emuplane.token.auto" -}}
{{- $t := dig "tokens" .name (dict) (.root.Values.global | default dict) -}}
{{- if and (eq (dig "mode" "auto" $t) "auto") (not (dig "secretName" "" $t)) -}}true{{- end -}}
{{- end }}

{{/* The file each workload reads for this token. */}}
{{- define "emuplane.token.file" -}}
{{- printf "%s/%s" (include (printf "emuplane.token.%sMount" .name) .root) (include "emuplane.token.secretKey" .) -}}
{{- end }}

{{/* The Services the listeners and routes target. */}}
{{- define "emuplane.consoleService" -}}
emuplane-web
{{- end }}

{{- define "emuplane.gatewayService" -}}
emuplane-gateway
{{- end }}

{{- define "emuplane.gateway.name" -}}
{{- default (printf "%s-gw" .Release.Name) .Values.exposure.gateway.name -}}
{{- end }}

{{- define "emuplane.tls.secretName" -}}
{{- default (printf "%s-tls" .Release.Name) .Values.exposure.tls.secretName -}}
{{- end }}

{{/* Empty Secret namespace means cilium-secrets for Gateway API, the release namespace otherwise. */}}
{{- define "emuplane.tls.secretNamespace" -}}
{{- $namespace := .Values.exposure.tls.secretNamespace -}}
{{- if not $namespace -}}
{{- if eq .Values.exposure.type "gateway" -}}
{{- $namespace = "cilium-secrets" -}}
{{- else -}}
{{- $namespace = .Release.Namespace -}}
{{- end -}}
{{- end -}}
{{- $namespace -}}
{{- end }}

{{/* Effective per-workload debug/log stdout: a boolean workload value overrides global; null inherits. */}}
{{- define "emuplane.workload.debug" -}}
{{- $global := dig "debug" "enabled" false (.root.Values.global | default dict) -}}
{{- $local := dig "debug" "enabled" nil (.workload | default dict) -}}
{{- $enabled := ternary $local $global (kindIs "bool" $local) -}}
{{- ternary "true" "false" $enabled -}}
{{- end }}

{{- define "emuplane.workload.logStdout" -}}
{{- $global := dig "logs" "stdout" true (.root.Values.global | default dict) -}}
{{- $local := dig "logs" "stdout" nil (.workload | default dict) -}}
{{- $stdout := ternary $local $global (kindIs "bool" $local) -}}
{{- ternary "true" "false" $stdout -}}
{{- end }}

{{/* The Job name carries a hash of what shapes it, so a new release creates a new Job. */}}
{{- define "emuplane.bootstrap.jobName" -}}
{{- $bootstrap := .Values.bootstrap | default dict -}}
{{- $config := include (print $.Template.BasePath "/shared.yaml.tpl") . | sha256sum -}}
{{- $seed := printf "%s|%s/%s@%s|%s|%s|%s|%s|%v|%v|%s|%s" .Release.Name (dig "image" "repository" "" $bootstrap) (dig "image" "tag" "" $bootstrap) (dig "image" "digest" "" $bootstrap) (include "emuplane.backendUrl" .) (include "emuplane.configMapName" .) (dig "serviceAccount" "name" "emuplane-bootstrap" $bootstrap) (dig "appArmorProfile" "" (.Values.global | default dict)) (dig "extraEnv" list $bootstrap) (dig "job" "backoffLimit" 0 $bootstrap) (toJson (dig "podSecurityContext" dict $bootstrap)) (toJson (dig "containerSecurityContext" dict $bootstrap)) -}}
{{- printf "emuplane-bootstrap-%s" (sha256sum (printf "%s|%s" $seed $config) | trunc 10) -}}
{{- end }}

{{/* Effective autoscaling: `global.autoscaling` with the workload block's keys over it. */}}
{{- define "emuplane.autoscaling" -}}
{{- $global := dig "autoscaling" dict (.root.Values.global | default dict) | default dict -}}
{{- $workload := dig "autoscaling" dict .workload | default dict -}}
{{- toJson (mergeOverwrite (dict) (deepCopy $global) (deepCopy $workload)) -}}
{{- end }}

{{/* The container image reference: a digest pins it, the tag stays as a comment. */}}
{{- define "emuplane.imageRef" -}}
{{- if .digest -}}
{{- printf "%s@%s" .repository .digest -}}
{{- else -}}
{{- printf "%s:%s" .repository .tag -}}
{{- end -}}
{{- end }}
