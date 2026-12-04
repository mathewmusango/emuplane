{{- if .Values.namespace.create }}
apiVersion: v1
kind: Namespace
metadata:
  name: {{ .Values.namespace.name | default .Release.Namespace }}
  labels:
    app.kubernetes.io/part-of: emuplane
    pod-security.kubernetes.io/enforce: {{ .Values.namespace.podSecurityEnforce | quote }}
{{- end }}
