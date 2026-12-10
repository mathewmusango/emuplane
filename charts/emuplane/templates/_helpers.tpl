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
{{- $scheme := ternary "https" "http" (dig "ssl" "enabled" false $backend) -}}
{{- printf "%s://%s" $scheme $host -}}
{{- end -}}
{{- end }}

{{/* The one public host; `global.host` and `exposure.host` are the same setting. */}}
{{- define "emuplane.publicHost" -}}
{{- default .Values.exposure.host (dig "host" "" (.Values.global | default dict)) -}}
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

{{- define "emuplane.secretName" -}}
{{- $secret := dig "secret" (dict) (.Values.global | default dict) -}}
{{- default (printf "%s-secrets" .Release.Name) (dig "name" "" $secret) -}}
{{- end }}

{{/* The Secret holding EP_MAIL_PASSWORD: set `global.mail.passwordSecret`. */}}
{{- define "emuplane.mailPasswordSecret" -}}
{{- $global := .Values.global | default dict -}}
{{- dig "mail" "passwordSecret" "" $global -}}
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

{{/* Where `global.apiTokenSecret` is mounted; the file inside is named by its key. */}}
{{- define "emuplane.apiTokenMount" -}}
/var/run/secrets/emuplane
{{- end }}

{{/* The file the control reads as EP_API_TOKEN_FILE; the whole Secret is mounted, so the key is the name. */}}
{{- define "emuplane.apiTokenFile" -}}
{{- $global := .Values.global | default dict -}}
{{- printf "%s/%s" (include "emuplane.apiTokenMount" .) (dig "apiTokenSecret" "key" "token" $global) -}}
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

{{/* The Job name carries a hash of what shapes it, so a new release creates a new Job. */}}
{{- define "emuplane.bootstrap.jobName" -}}
{{- $bootstrap := .Values.bootstrap | default dict -}}
{{- $config := include (print $.Template.BasePath "/shared.yaml.tpl") . | sha256sum -}}
{{- $seed := printf "%s|%s/%s|%s|%s|%s|%s|%v|%v" .Release.Name (dig "image" "repository" "" $bootstrap) (dig "image" "tag" "" $bootstrap) (include "emuplane.backendUrl" .) (include "emuplane.configMapName" .) (dig "serviceAccount" "name" "emuplane-bootstrap" $bootstrap) (dig "appArmorProfile" "" (.Values.global | default dict)) (dig "extraEnv" list $bootstrap) (dig "job" "backoffLimit" 0 $bootstrap) -}}
{{- printf "emuplane-bootstrap-%s" (sha256sum (printf "%s|%s" $seed $config) | trunc 10) -}}
{{- end }}
