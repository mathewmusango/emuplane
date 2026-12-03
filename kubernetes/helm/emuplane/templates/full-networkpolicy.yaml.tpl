{{- if and .Values.full.enabled .Values.full.networkPolicy.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: emuplane
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-gateway: "true"
  policyTypes:
    - Ingress
    - Egress
  ingress:
    - ports:
        - protocol: TCP
          port: 4570
        - protocol: TCP
          port: 4571
  egress:
    - to:
{{- $backendNamespace := include "emuplane.full.backendNamespace" . }}
{{- if $backendNamespace }}
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ $backendNamespace | quote }}
          podSelector:
            matchLabels:
              emuplane.io/role-emulator: "true"
              app.kubernetes.io/part-of: emuplane
{{- else }}
        - podSelector:
            matchLabels:
              emuplane.io/role-emulator: "true"
              app.kubernetes.io/part-of: emuplane
{{- end }}
      ports:
        - protocol: TCP
          port: 4566
    - ports:
        - protocol: UDP
          port: 53
        - protocol: TCP
          port: 53
{{- end }}
