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

{{- define "emuplane.app.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $bundled := true -}}
{{- if hasKey $global "emulator" -}}{{- $bundled = (dig "emulator" "enabled" false $global) -}}{{- end -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.emuplane.backendUrl) -}}
{{- if and (not $url) (not $bundled) -}}
{{- fail "set global.backendUrl when global.emulator.enabled is false" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
{{- end }}

{{/* The shared ConfigMap/Secret: the global name, then the full value, else generated. */}}
{{- define "emuplane.app.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.emuplane.configMapName) (dig "configMapName" "" $global) -}}
{{- end }}

{{- define "emuplane.app.secretName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.emuplane.secretName) (dig "secretName" "" $global) -}}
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

