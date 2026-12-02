{{- if .Values.enabled }}
apiVersion: v1
kind: Service
metadata:
  name: web
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  selector:
    app.kubernetes.io/name: web
  ports:
    - name: web
      port: 4570
      targetPort: web
{{- end }}
