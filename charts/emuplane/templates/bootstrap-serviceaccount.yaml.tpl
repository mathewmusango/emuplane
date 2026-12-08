{{- $v := .Values.bootstrap }}
{{- if $v.serviceAccount.create }}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ default "emuplane-bootstrap" $v.serviceAccount.name }}
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with $v.serviceAccount.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
automountServiceAccountToken: false
{{- end }}
