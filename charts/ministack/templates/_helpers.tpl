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

{{/* The StorageClass the claims use: an explicit class, else the chart-created retain class. */}}
{{- define "ministack.storageClass" -}}
{{- $p := (.Values.ministack | default dict).persistence | default dict -}}
{{- if $p.storageClass -}}
{{- $p.storageClass -}}
{{- else if $p.createStorageClass -}}
{{- printf "%s-%s-retain" .Release.Name .Release.Namespace -}}
{{- end -}}
{{- end }}

{{/* The container image reference: a digest pins it, the tag stays as a comment. */}}
{{- define "ministack.imageRef" -}}
{{- if .digest -}}
{{- printf "%s@%s" .repository .digest -}}
{{- else -}}
{{- printf "%s:%s" .repository .tag -}}
{{- end -}}
{{- end }}
