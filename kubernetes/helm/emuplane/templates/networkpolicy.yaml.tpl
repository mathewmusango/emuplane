{{- if .Values.networkPolicy.defaultDeny }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector: {}
  policyTypes:
    - Ingress
    - Egress
{{- end }}
