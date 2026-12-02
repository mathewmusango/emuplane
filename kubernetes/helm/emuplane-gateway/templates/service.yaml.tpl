{{- if .Values.enabled }}
apiVersion: v1
kind: Service
metadata:
  name: gateway
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  selector:
    app.kubernetes.io/name: gateway
  ports:
    - name: gateway
      port: 4571
      targetPort: gateway
{{- end }}
