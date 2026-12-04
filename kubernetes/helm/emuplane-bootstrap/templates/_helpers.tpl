{{/* `global.backendUrl` wins, then this chart's own value. Standalone defaults to
     the in-namespace Service; a subchart has to be told. */}}
{{- define "emuplane-bootstrap.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if and (not $url) (hasKey .Values "global") -}}
{{- fail "set global.backendUrl to the emulator's Service" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
{{- end }}

{{/* This chart's key wins, then `global`, then (as a subchart) `<release>-config`, which
     the umbrella renders. A standalone chart returns empty and generates its own. */}}
{{- define "emuplane-bootstrap.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "configMapName" "" $global) .Values.configMapName -}}
{{- if and (not $name) (hasKey .Values "global") -}}
{{- $name = printf "%s-config" .Release.Name -}}
{{- end -}}
{{- $name -}}
{{- end }}
