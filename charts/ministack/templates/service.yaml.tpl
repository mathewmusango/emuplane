apiVersion: v1
kind: Service
metadata:
  name: ministack
  labels:
    app.kubernetes.io/part-of: emuplane
{{- with .Values.service.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
{{- if .Values.service.headless }}
  clusterIP: None
{{- end }}
  selector:
    app.kubernetes.io/name: ministack
  ports:
    - name: emulator
      port: 4566
      targetPort: emulator
