{{- if and .Values.full.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: v1
kind: Service
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  selector:
    app.kubernetes.io/name: emuplane
  ports:
    - name: console
      port: 4570
      targetPort: console
    - name: gateway
      port: 4571
      targetPort: gateway
{{- end }}
