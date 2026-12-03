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
    - Ingress
    - Egress
  ingress:
    - ports:
        - protocol: TCP
          port: 4570
  egress:
    - to:
        - podSelector:
            matchLabels:
              emuplane.io/role-gateway: "true"
              app.kubernetes.io/part-of: emuplane
      ports:
        - protocol: TCP
          port: 4571
    - ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
{{- end }}
