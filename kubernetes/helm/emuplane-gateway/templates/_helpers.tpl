{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-gateway.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $bundled := true -}}
{{- if hasKey $global "ministack" -}}{{- $bundled = (dig "ministack" "enabled" true $global) -}}{{- end -}}
{{- $url := default (default "" .Values.backendUrl) (dig "backendUrl" "" $global) -}}
{{- if and (not $url) (not $bundled) -}}
{{- fail "set global.backendUrl when global.ministack.enabled is false" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
{{- end }}

{{/* The shared ConfigMap/Secret: the global name, then this chart's, else generated. */}}
{{- define "emuplane-gateway.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.configMapName) (dig "configMapName" "" $global) -}}
{{- end }}

{{- define "emuplane-gateway.secretName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.secretName) (dig "secretName" "" $global) -}}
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

