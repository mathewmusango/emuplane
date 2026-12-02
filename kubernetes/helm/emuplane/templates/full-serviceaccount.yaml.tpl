{{- if and .Values.full.enabled .Values.full.serviceAccount.create (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ default "emuplane" .Values.full.serviceAccount.name }}
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with .Values.full.serviceAccount.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
automountServiceAccountToken: false
{{- end }}
