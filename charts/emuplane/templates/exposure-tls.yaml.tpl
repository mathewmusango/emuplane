{{- if .Values.exposure.tls.enabled }}
{{- if eq .Values.exposure.type "ingress" }}
{{- $ingressNamespace := include "emuplane.tls.secretNamespace" . }}
{{- if ne $ingressNamespace .Release.Namespace }}
{{- fail "an Ingress TLS Secret must live in the release namespace; exposure.tls.secretNamespace is Gateway-only" }}
{{- end }}
{{- else if eq .Values.exposure.type "gateway" }}
{{- if or .Values.exposure.gateway.parentRefs (not .Values.exposure.gateway.create) }}
{{- fail "exposure.tls belongs to the parent Gateway when it is not created by this chart" }}
{{- end }}
{{- $secretName := include "emuplane.tls.secretName" . }}
{{- $secretNamespace := include "emuplane.tls.secretNamespace" . }}
{{- if ne $secretNamespace .Release.Namespace }}
apiVersion: gateway.networking.k8s.io/v1beta1
kind: ReferenceGrant
metadata:
  name: {{ printf "%s-tls" .Release.Name }}
  namespace: {{ $secretNamespace }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: exposure
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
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
{{- else }}
{{- fail "exposure.tls needs exposure.type=gateway or ingress" }}
{{- end }}
{{- end }}
