{{/*
  The emulator address every component uses. `global.backendUrl` wins, so the
  umbrella can point the whole release at an emulator in another namespace;
  otherwise a component's own `backendUrl` applies. The umbrella has no default.
*/}}
{{- define "emuplane.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if not $url -}}
{{- $host := default (dig "backendHost" "" $global) (default "" .Values.backendHost) -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "http://%s" $host -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- if not $url -}}
{{- fail "set global.backendUrl or global.backendHost to the emulator's Service" -}}
{{- end -}}
{{- $url -}}
{{- end }}

{{- define "emuplane.app.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.emuplane.backendUrl) -}}
{{- if not $url -}}
{{- $host := default (dig "backendHost" "" $global) (default "" .Values.backendHost) -}}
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

{{/* This chart's key wins, then `global`, then `<release>-config`. */}}
{{- define "emuplane.app.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "configMapName" "" $global) .Values.emuplane.configMapName -}}
{{- default (printf "%s-config" .Release.Name) $name -}}
{{- end }}

{{- define "emuplane.app.secretName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "secretName" "" $global) .Values.emuplane.secretName -}}
{{- default (printf "%s-secrets" .Release.Name) $name -}}
{{- end }}

{{/* The Secret holding EP_MAIL_PASSWORD: set `global.mail.passwordSecret` so the components see it too. */}}
{{- define "emuplane.mailPasswordSecret" -}}
{{- $global := .Values.global | default dict -}}
{{- dig "mail" "passwordSecret" "" $global -}}
{{- end }}

{{- define "emuplane.mailPasswordKey" -}}
{{- $global := .Values.global | default dict -}}
{{- default "password" (dig "mail" "passwordKey" "" $global) -}}
{{- end }}

{{/* The Service the console listener and route target. */}}
{{- define "emuplane.consoleService" -}}
{{- if (dig "microservices" "enabled" false (.Values.global | default dict)) -}}
{{- print "emuplane-web" -}}
{{- else -}}
{{- print "emuplane" -}}
{{- end -}}
{{- end }}

{{/* The Service the gateway listener and route target. */}}
{{- define "emuplane.gatewayService" -}}
{{- if (dig "microservices" "enabled" false (.Values.global | default dict)) -}}
{{- print "emuplane-gateway" -}}
{{- else -}}
{{- print "emuplane" -}}
{{- end -}}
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

