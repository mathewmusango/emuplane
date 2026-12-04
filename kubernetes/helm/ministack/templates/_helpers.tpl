{{/* A pre-created ServiceAccount needs a name; otherwise the chart's own is used. */}}
{{- define "ministack.serviceAccountName" -}}
{{- if and (not .Values.serviceAccount.create) (not .Values.serviceAccount.name) -}}
{{- fail "serviceAccount.create=false requires serviceAccount.name" -}}
{{- end -}}
{{- default "ministack" .Values.serviceAccount.name -}}
{{- end }}
