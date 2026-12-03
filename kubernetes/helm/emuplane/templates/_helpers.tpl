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

