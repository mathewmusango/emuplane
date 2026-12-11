{{- $v := .Values.ministack | default dict }}
{{- if $v.serviceAccount.create }}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ default "ministack" $v.serviceAccount.name }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
  {{- with $v.serviceAccount.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
automountServiceAccountToken: false
{{- end }}
