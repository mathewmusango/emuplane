{{- $v := .Values.ministack | default dict }}
{{- if $v.namespace.create }}
apiVersion: v1
kind: Namespace
metadata:
  name: {{ $v.namespace.name | default .Release.Namespace }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
    pod-security.kubernetes.io/enforce: {{ $v.namespace.podSecurityEnforce | quote }}
{{- end }}
