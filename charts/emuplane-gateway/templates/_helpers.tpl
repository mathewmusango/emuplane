{{/* `global.backendUrl` wins, then this chart's own value. Standalone defaults to
     the in-namespace Service; a subchart has to be told. */}}
{{- define "emuplane-gateway.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if not $url -}}
{{- $host := default (dig "backendHost" "" $global) (default "" .Values.backendHost) -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "http://%s" $host -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- if and (not $url) (hasKey .Values "global") -}}
{{- fail "set global.backendUrl or global.backendHost to the emulator's Service" -}}
{{- end -}}
{{- default "http://ministack.ministack.svc.cluster.local:4566" $url -}}
{{- end }}

{{- define "emuplane-gateway.consoleUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "consoleUrl" "" $global) (default "" .Values.consoleUrl) -}}
{{- if not $url -}}
{{- $host := .Values.consoleHost -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "http://%s" $host -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- default "http://localhost:4570" $url -}}
{{- end }}

{{- define "emuplane-gateway.gatewayUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "gatewayUrl" "" $global) (default "" .Values.gatewayUrl) -}}
{{- if not $url -}}
{{- $host := .Values.gatewayHost -}}
{{- if not $host -}}{{- $host = .Values.exposure.host -}}{{- end -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "http://%s" $host -}}{{- end -}}
{{- if .Values.exposure.pathPrefix -}}{{- $url = printf "%s%s" $url .Values.exposure.pathPrefix -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- default "http://localhost:4571" $url -}}
{{- end }}

{{/* This chart's key wins, then `global`, then (as a subchart) `<release>-config`, which
     the umbrella renders. A standalone chart returns empty and generates its own. */}}
{{- define "emuplane-gateway.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "configMapName" "" $global) .Values.configMapName -}}
{{- if and (not $name) (hasKey .Values "global") -}}
{{- $name = printf "%s-config" .Release.Name -}}
{{- end -}}
{{- $name -}}
{{- end }}

{{- define "emuplane-gateway.secretName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "secretName" "" $global) .Values.secretName -}}
{{- if and (not $name) (hasKey .Values "global") -}}
{{- $name = printf "%s-secrets" .Release.Name -}}
{{- end -}}
{{- $name -}}
{{- end }}

{{/* The Secret holding EP_MAIL_PASSWORD: this chart's value, or the umbrella's global. */}}
{{- define "emuplane-gateway.mailPasswordSecret" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.mail.passwordSecret) (dig "mail" "passwordSecret" "" $global) -}}
{{- end }}

{{- define "emuplane-gateway.mailPasswordKey" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "password" .Values.mail.passwordKey) (dig "mail" "passwordKey" "" $global) -}}
{{- end }}

{{- define "emuplane-gateway.exposureSecretName" -}}
{{- default (printf "%s-tls" .Release.Name) .Values.exposure.tls.secretName -}}
{{- end }}

{{- define "emuplane-gateway.exposureSecretNamespace" -}}
{{- $namespace := .Values.exposure.tls.secretNamespace -}}
{{- if not $namespace -}}{{- $namespace = "cilium-secrets" -}}{{- end -}}
{{- $namespace -}}
{{- end }}

{{- define "emuplane-gateway.exposureGatewayName" -}}
{{- default (printf "%s-gw" .Release.Name) .Values.exposure.gateway.name -}}
{{- end }}

