{{- if and .Values.enabled .Values.networkPolicy.enabled }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: ministack
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: ministack
  policyTypes:
    - Ingress
    - Egress
  ingress:
    - from:
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: gateway
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: emuplane
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: bootstrap
      ports:
        - protocol: TCP
          port: 4566
  egress:
    - ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
{{- end }}
