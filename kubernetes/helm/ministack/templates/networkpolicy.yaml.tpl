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
        - namespaceSelector:
            matchLabels:
              kubernetes.io/metadata.name: {{ . | quote }}
{{- end }}
{{- end }}
{{- end }}
{{- with .Values.networkPolicy.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
