{{/*
  The emulator address every component uses. `global.backendUrl` wins, so the
  umbrella can point the whole release at an emulator in another namespace;
  otherwise a component's own `backendUrl` applies. The umbrella has no default.
*/}}
{{- define "emuplane.backendUrl" -}}
{{- $url := default (dig "backendUrl" "" (.Values.global | default dict)) (default "" .Values.backendUrl) -}}
{{- if not $url -}}
{{- fail "set global.backendUrl to the emulator's Service" -}}
{{- end -}}
{{- $url -}}
{{- end }}

{{- define "emuplane.app.backendUrl" -}}
{{- $url := default (dig "backendUrl" "" (.Values.global | default dict)) (default "" .Values.emuplane.backendUrl) -}}
{{- if not $url -}}
{{- fail "set global.backendUrl to the emulator's Service" -}}
{{- end -}}
{{- $url -}}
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

