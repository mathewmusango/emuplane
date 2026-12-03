{{- if .Values.enabled }}
apiVersion: v1
kind: Service
metadata:
  name: ministack
  labels:
    app.kubernetes.io/part-of: emuplane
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
{{- end }}
