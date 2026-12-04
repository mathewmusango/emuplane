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

