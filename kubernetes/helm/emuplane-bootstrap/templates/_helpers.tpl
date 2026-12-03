{{/* `global.backendUrl` wins, then this chart's own value, then the Service. */}}
{{- define "emuplane-bootstrap.backendUrl" -}}
{{- $global := "" -}}
{{- with .Values.global -}}{{- $global = .backendUrl | default "" -}}{{- end -}}
{{- default (default "http://ministack:4566" .Values.backendUrl) $global -}}
{{- end }}

{{- define "emuplane-bootstrap.backendNamespace" -}}
{{- $global := "" -}}
{{- with .Values.global -}}{{- $global = .backendNamespace | default "" -}}{{- end -}}
{{- default .Values.networkPolicy.backendNamespace $global -}}
{{- end }}
