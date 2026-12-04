{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-web.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $bundled := true -}}
{{- if hasKey $global "emulator" -}}{{- $bundled = (dig "emulator" "enabled" false $global) -}}{{- end -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if and (not $url) (not $bundled) -}}
{{- fail "set global.backendUrl when global.emulator.enabled is false" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
{{- end }}

{{/* The gateway this console calls: its own value, else the in-release Service. */}}
{{- define "emuplane-web.clientUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "clientUrl" "" $global) (default "" .Values.clientUrl) -}}
{{- if not $url -}}
{{- $micro := true -}}
{{- if hasKey $global "microservices" -}}{{- $micro = (dig "microservices" "enabled" false $global) -}}{{- end -}}
{{- if not $micro -}}{{- fail "set web.clientUrl when the gateway is not part of this release" -}}{{- end -}}
{{- $url = "http://gateway:4571" -}}
{{- end -}}
{{- $url -}}
{{- end }}

{{/* This chart's key wins, then `global`, then (as a subchart) `<release>-config`, which
     the umbrella renders. A standalone chart returns empty and generates its own. */}}
{{- define "emuplane-web.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "configMapName" "" $global) .Values.configMapName -}}
{{- if and (not $name) (hasKey .Values "global") -}}
{{- $name = printf "%s-config" .Release.Name -}}
{{- end -}}
{{- $name -}}
{{- end }}

{{- define "emuplane-web.secretName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "secretName" "" $global) .Values.secretName -}}
{{- if and (not $name) (hasKey .Values "global") -}}
{{- $name = printf "%s-secrets" .Release.Name -}}
{{- end -}}
{{- $name -}}
{{- end }}

{{/* The Secret holding EP_MAIL_PASSWORD: this chart's value, or the umbrella's global. */}}
{{- define "emuplane-web.mailPasswordSecret" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.mail.passwordSecret) (dig "mail" "passwordSecret" "" $global) -}}
{{- end }}

{{- define "emuplane-web.mailPasswordKey" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "password" .Values.mail.passwordKey) (dig "mail" "passwordKey" "" $global) -}}
{{- end }}
