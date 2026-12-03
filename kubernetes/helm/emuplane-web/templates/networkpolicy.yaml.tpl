{{- if .Values.networkPolicy.enabled }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: web
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: web
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-console: "true"
  policyTypes:
{{ toYaml .Values.networkPolicy.policyTypes | indent 4 }}
{{- with .Values.networkPolicy.ingress }}
  ingress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- with .Values.networkPolicy.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
