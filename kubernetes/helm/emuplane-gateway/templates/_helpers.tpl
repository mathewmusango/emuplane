{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-gateway.backendUrl" -}}
{{- $global := "" -}}
{{- with .Values.global -}}{{- $global = .backendUrl | default "" -}}{{- end -}}
{{- default (default "http://ministack:4566" .Values.backendUrl) $global -}}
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

{{/* A pre-created ServiceAccount needs a name; otherwise the chart's own is used. */}}
{{- define "emuplane-gateway.serviceAccountName" -}}
{{- if and (not .Values.serviceAccount.create) (not .Values.serviceAccount.name) -}}
{{- fail "serviceAccount.create=false requires serviceAccount.name" -}}
{{- end -}}
{{- default "gateway" .Values.serviceAccount.name -}}
{{- end }}

