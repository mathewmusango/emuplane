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

