{{- $v := .Values.web }}
{{- if $v.serviceAccount.create }}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ default "emuplane-web" $v.serviceAccount.name }}
  labels:
    app.kubernetes.io/name: web
    app.kubernetes.io/component: console
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
  {{- with $v.serviceAccount.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
automountServiceAccountToken: false
{{- end }}
