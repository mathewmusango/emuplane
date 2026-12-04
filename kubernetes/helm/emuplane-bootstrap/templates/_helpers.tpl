{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-bootstrap.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $bundled := true -}}
{{- if hasKey $global "ministack" -}}{{- $bundled = (dig "ministack" "enabled" true $global) -}}{{- end -}}
{{- $url := default (default "" .Values.backendUrl) (dig "backendUrl" "" $global) -}}
{{- if and (not $url) (not $bundled) -}}
{{- fail "set global.backendUrl when global.ministack.enabled is false" -}}
{{- end -}}
{{- default "http://ministack:4566" $url -}}
{{- end }}

{{/* The shared ConfigMap: the global name, then this chart's, else generated. */}}
{{- define "emuplane-bootstrap.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- default (default "" .Values.configMapName) (dig "configMapName" "" $global) -}}
{{- end }}
