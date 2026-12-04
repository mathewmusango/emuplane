{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-bootstrap.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $bundled := true -}}
{{- if hasKey $global "emulator" -}}{{- $bundled = (dig "emulator" "enabled" false $global) -}}{{- end -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if and (not $url) (not $bundled) -}}
{{- fail "set global.backendUrl when global.emulator.enabled is false" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
{{- end }}

{{/* The shared ConfigMap: the global name, then this chart's, else generated. */}}
{{- define "emuplane-bootstrap.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.configMapName) (dig "configMapName" "" $global) -}}
{{- end }}
