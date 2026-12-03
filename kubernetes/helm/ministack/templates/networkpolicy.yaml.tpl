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
      emuplane.io/role-emulator: "true"
  policyTypes:
    - Ingress
    - Egress
{{- if or .Values.networkPolicy.ingress .Values.networkPolicy.allowedNamespaces }}
  ingress:
{{- with .Values.networkPolicy.ingress }}
{{ toYaml . | indent 4 }}
{{- end }}
{{- range .Values.networkPolicy.allowedNamespaces }}
    - from:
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
{{- with .ports }}
      ports:
{{ toYaml . | indent 8 }}
{{- end }}
{{- end }}
{{- end }}
{{- end }}
{{- with .Values.networkPolicy.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
