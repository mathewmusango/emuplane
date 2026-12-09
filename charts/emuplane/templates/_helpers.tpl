{{/*
  Kubernetes is the microservices shape and nothing else: this chart always
  renders the bootstrap Job, the gateway and the console. `backend.host` is the
  emulator Service in its own release/namespace, so it is required.
*/}}
{{- define "emuplane.backendUrl" -}}
{{- $backend := .Values.backend | default dict -}}
{{- $host := default "" (dig "host" "" $backend) -}}
{{- if not $host -}}
{{- fail "set backend.host to the emulator's Service (host[:port])" -}}
{{- end -}}
{{- if contains "://" $host -}}
{{- $host -}}
{{- else -}}
{{- $scheme := ternary "https" "http" (dig "ssl" "enabled" false $backend) -}}
{{- printf "%s://%s" $scheme $host -}}
{{- end -}}
{{- end }}

{{/* The one public host; `host` and `exposure.host` are the same setting. */}}
{{- define "emuplane.publicHost" -}}
{{- default .Values.exposure.host .Values.host -}}
{{- end }}

{{/* The public URLs follow the hosts unless a full URL overrides them. */}}
{{- define "emuplane.consoleUrl" -}}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled -}}
{{- $url := "" -}}
{{- $host := include "emuplane.publicHost" . -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "%s://%s" $scheme $host -}}{{- end -}}
{{- end -}}
{{- default "http://localhost:4570" $url -}}
{{- end }}

{{- define "emuplane.gatewayUrl" -}}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled -}}
{{- $own := .Values.gateway.host -}}
{{- $host := default (include "emuplane.publicHost" .) $own -}}
{{- $url := "" -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "%s://%s" $scheme $host -}}{{- end -}}
{{- if and (not $own) .Values.exposure.gateway.pathPrefix -}}
{{- $url = printf "%s%s" $url .Values.exposure.gateway.pathPrefix -}}
{{- end -}}
{{- end -}}
{{- default "http://localhost:4571" $url -}}
{{- end }}

{{/* The gateway this console calls: `web.clientUrl`, else the in-release Service. */}}
{{- define "emuplane.web.clientUrl" -}}
{{- $web := .Values.web | default dict -}}
{{- default "http://emuplane-gateway:4571" (dig "clientUrl" "" $web) -}}
{{- end }}

{{/* The labels every resource carries: the chart's version plus `global.common.labels`. */}}
{{- define "emuplane.commonLabels" -}}
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
{{- $global := .Values.global | default dict -}}
{{- with (dig "common" "labels" (dict) $global) }}
{{ toYaml . }}
{{- end }}
{{- end }}

{{/* The shared config and secret the whole release mounts. */}}
{{- define "emuplane.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (printf "%s-config" .Release.Name) (dig "configMapName" "" $global) -}}
{{- end }}

{{- define "emuplane.secretName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (printf "%s-secrets" .Release.Name) (dig "secretName" "" $global) -}}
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
{{- $seed := printf "%s|%s/%s|%s|%s|%s|%s|%v|%v" .Release.Name (dig "image" "repository" "" $bootstrap) (dig "image" "tag" "" $bootstrap) (include "emuplane.backendUrl" .) (include "emuplane.configMapName" .) (dig "serviceAccount" "name" "emuplane-bootstrap" $bootstrap) (dig "appArmorProfile" "" $bootstrap) (dig "extraEnv" list $bootstrap) (dig "job" "backoffLimit" 0 $bootstrap) -}}
{{- printf "emuplane-bootstrap-%s" (sha256sum (printf "%s|%s" $seed $config) | trunc 10) -}}
{{- end }}
