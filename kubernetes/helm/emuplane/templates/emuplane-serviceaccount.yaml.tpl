{{- if and .Values.emuplane.serviceAccount.create (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ default "emuplane" .Values.emuplane.serviceAccount.name }}
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with .Values.emuplane.serviceAccount.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
automountServiceAccountToken: false
{{- end }}
