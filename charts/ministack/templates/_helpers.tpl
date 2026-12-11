{{/* The labels every MiniStack resource carries. */}}
{{- define "ministack.labels" -}}
app.kubernetes.io/name: ministack
app.kubernetes.io/instance: {{ .Release.Name | quote }}
app.kubernetes.io/component: emulator
app.kubernetes.io/part-of: ministack
app.kubernetes.io/version: {{ .Chart.AppVersion | quote }}
app.kubernetes.io/managed-by: Helm
{{- with (.Values.ministack | default dict).commonLabels }}
{{ toYaml . }}
{{- end }}
{{- end }}
