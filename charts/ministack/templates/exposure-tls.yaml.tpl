{{- if and .Values.exposure.tls.enabled (eq .Values.exposure.type "gateway") }}
{{- if or .Values.exposure.gateway.parentRefs (not .Values.exposure.gateway.create) }}
{{- fail "exposure.tls belongs to the parent Gateway when it is not created by this chart" }}
{{- end }}
{{- $secretName := default (printf "%s-tls" .Release.Name) .Values.exposure.tls.secretName }}
{{- $secretNamespace := .Values.exposure.tls.secretNamespace | default "cilium-secrets" }}
{{- if ne $secretNamespace .Release.Namespace }}
apiVersion: gateway.networking.k8s.io/v1beta1
kind: ReferenceGrant
metadata:
  name: {{ printf "%s-tls" .Release.Name }}
  namespace: {{ $secretNamespace }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
spec:
  from:
    - group: gateway.networking.k8s.io
      kind: Gateway
      namespace: {{ .Release.Namespace }}
  to:
    - group: ""
      kind: Secret
      name: {{ $secretName }}
{{- end }}
{{- end }}
