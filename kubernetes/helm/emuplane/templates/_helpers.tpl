{{/*
  The emulator address every component uses. `global.backendUrl` wins, so the
  umbrella can point the whole release at an emulator in another namespace;
  otherwise a component's own `backendUrl` applies, then the in-namespace
  Service.
*/}}
{{- define "emuplane.backendUrl" -}}
{{- $global := "" -}}
{{- with .Values.global -}}{{- $global = .backendUrl | default "" -}}{{- end -}}
{{- default (default "http://ministack:4566" .Values.backendUrl) $global -}}
{{- end }}

{{- define "emuplane.full.backendUrl" -}}
{{- $global := "" -}}
{{- with .Values.global -}}{{- $global = .backendUrl | default "" -}}{{- end -}}
{{- default (default "http://ministack:4566" .Values.full.backendUrl) $global -}}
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

{{/* A pre-created ServiceAccount needs a name; otherwise the chart's own is used. */}}
{{- define "emuplane.full.serviceAccountName" -}}
{{- $sa := .Values.full.serviceAccount -}}
{{- if and (not $sa.create) (not $sa.name) -}}
{{- fail "full.serviceAccount.create=false requires full.serviceAccount.name" -}}
{{- end -}}
{{- default "emuplane" $sa.name -}}
{{- end }}

