{{- $v := .Values.ministack | default dict }}
apiVersion: v1
kind: Service
metadata:
  name: ministack
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
{{- with $v.service.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
{{- if $v.service.headless }}
  clusterIP: None
{{- end }}
  selector:
    app.kubernetes.io/name: ministack
  ports:
    - name: emulator
      port: 4566
      targetPort: emulator
