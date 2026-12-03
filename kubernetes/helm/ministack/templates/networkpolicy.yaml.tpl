{{- if .Values.networkPolicy.enabled }}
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
      app.kubernetes.io/part-of: emuplane
  policyTypes:
    - Ingress
    - Egress
{{- if or .Values.networkPolicy.ingress .Values.networkPolicy.allowedNamespaces }}
  ingress:
{{- with .Values.networkPolicy.ingress }}
{{ toYaml . | indent 4 }}
{{- end }}
{{- with .Values.networkPolicy.allowedNamespaces }}
    - from:
{{- range . }}
{{- if kindIs "string" . }}
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ . | quote }}
{{- else }}
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ .name | quote }}
{{- with .matchLabels }}
          podSelector:
            matchLabels:
{{ toYaml . | indent 14 }}
{{- end }}
{{- end }}
{{- end }}
{{- end }}
{{- with .Values.networkPolicy.clientNamespace }}
    - from:
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ . | quote }}
          podSelector:
            matchLabels:
              app.kubernetes.io/name: gateway
              app.kubernetes.io/part-of: emuplane
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ . | quote }}
          podSelector:
            matchLabels:
              app.kubernetes.io/name: emuplane
              app.kubernetes.io/part-of: emuplane
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ . | quote }}
          podSelector:
            matchLabels:
              app.kubernetes.io/name: bootstrap
              app.kubernetes.io/part-of: emuplane
      ports:
        - protocol: TCP
          port: 4566
{{- end }}
{{- end }}
{{- with .Values.networkPolicy.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
