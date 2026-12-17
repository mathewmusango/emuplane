{{- if eq .Values.exposure.type "ingress" }}
{{- if not .Values.exposure.host }}
{{- fail "exposure.type=ingress needs exposure.host" }}
{{- end }}
{{- $path := default "/" .Values.exposure.pathPrefix }}
{{- $secretName := default (printf "%s-tls" .Release.Name) .Values.exposure.tls.secretName }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: {{ printf "%s-ingress" .Release.Name }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
{{- with .Values.exposure.ingress.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
{{- with .Values.exposure.ingress.className }}
  ingressClassName: {{ . | quote }}
{{- end }}
{{- if .Values.exposure.tls.enabled }}
  # An Ingress TLS Secret lives in the release namespace; `secretNamespace` is
  # Gateway-only.
  tls:
    - hosts:
        - {{ .Values.exposure.host | quote }}
{{- if .Values.exposure.wildcard }}
        - {{ printf "*.%s" .Values.exposure.host | quote }}
{{- end }}
      secretName: {{ $secretName | quote }}
{{- end }}
  rules:
    - host: {{ .Values.exposure.host | quote }}
      http:
        paths:
          - path: {{ $path | quote }}
            pathType: Prefix
            backend:
              service:
                name: {{ printf "%s-api" .Release.Name }}
                port:
                  number: 4566
{{- if .Values.exposure.wildcard }}
    # S3 Control names the account as a hostname prefix; the emulator answers it there.
    - host: {{ printf "*.%s" .Values.exposure.host | quote }}
      http:
        paths:
          - path: {{ $path | quote }}
            pathType: Prefix
            backend:
              service:
                name: {{ printf "%s-api" .Release.Name }}
                port:
                  number: 4566
{{- end }}
{{- end }}
