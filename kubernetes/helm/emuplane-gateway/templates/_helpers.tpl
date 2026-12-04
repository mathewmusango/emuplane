{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-gateway.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $bundled := true -}}
{{- if hasKey $global "emulator" -}}{{- $bundled = (dig "emulator" "enabled" false $global) -}}{{- end -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if and (not $url) (not $bundled) -}}
{{- fail "set global.backendUrl when global.emulator.enabled is false" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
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

