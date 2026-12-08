{{/*
  Kubernetes is the microservices shape and nothing else: this chart always
  renders the bootstrap Job, the gateway and the console. `global.backendUrl`
  is the emulator Service in its own release/namespace, so it is required.
*/}}
{{- define "emuplane.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default "" (dig "backendUrl" "" $global) -}}
{{- if not $url -}}
{{- $host := default "" (dig "backendHost" "" $global) -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "http://%s" $host -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- if not $url -}}
{{- fail "set global.backendUrl or global.backendHost to the emulator's Service" -}}
{{- end -}}
{{- $url -}}
{{- end }}

{{/* The public URLs follow the hosts unless a full URL overrides them. */}}
{{- define "emuplane.consoleUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled -}}
{{- $url := dig "consoleUrl" "" $global -}}
{{- if not $url -}}
{{- $host := .Values.exposure.consoleHost -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "%s://%s" $scheme $host -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- default "http://localhost:4570" $url -}}
{{- end }}

{{- define "emuplane.gatewayUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled -}}
{{- $prefix := .Values.exposure.gateway.pathPrefix -}}
{{- $url := dig "gatewayUrl" "" $global -}}
{{- if not $url -}}
{{- $host := .Values.exposure.gatewayHost -}}
{{- if and (not $host) $prefix -}}{{- $host = .Values.exposure.consoleHost -}}{{- end -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "%s://%s" $scheme $host -}}{{- end -}}
{{- if and $prefix (or (not .Values.exposure.gatewayHost) (eq .Values.exposure.gatewayHost .Values.exposure.consoleHost)) -}}
{{- $url = printf "%s%s" $url $prefix -}}
{{- end -}}
{{- end -}}
{{- end -}}
{{- default "http://localhost:4571" $url -}}
{{- end }}

{{/* The gateway this console calls: its own value, else the in-release Service. */}}
{{- define "emuplane.web.clientUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $web := .Values.web | default dict -}}
{{- $url := default (dig "clientUrl" "" $global) (default "" (dig "clientUrl" "" $web)) -}}
{{- default "http://emuplane-gateway:4571" $url -}}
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
