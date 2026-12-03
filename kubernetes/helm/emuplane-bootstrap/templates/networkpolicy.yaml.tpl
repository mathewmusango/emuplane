{{- if .Values.networkPolicy.enabled }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: bootstrap
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: bootstrap
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-bootstrap: "true"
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
