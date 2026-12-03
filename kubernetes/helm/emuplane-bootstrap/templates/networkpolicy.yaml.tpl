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
  policyTypes:
    - Egress
  egress:
    - to:
{{- $backendNamespace := include "emuplane-bootstrap.backendNamespace" . }}
{{- if $backendNamespace }}
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ $backendNamespace | quote }}
          podSelector:
            matchLabels:
              app.kubernetes.io/name: ministack
              app.kubernetes.io/part-of: emuplane
{{- else }}
        - podSelector:
            matchLabels:
              app.kubernetes.io/name: ministack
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
