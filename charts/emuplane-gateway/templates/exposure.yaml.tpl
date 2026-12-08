{{- if eq .Values.exposure.type "gateway" }}
{{- if not .Values.exposure.host }}
{{- fail "exposure.type=gateway needs exposure.host" }}
{{- end }}
{{- $create := .Values.exposure.gateway.create }}
{{- if .Values.exposure.gateway.parentRefs }}{{ $create = false }}{{ end }}
{{- if and (not $create) (not .Values.exposure.gateway.parentRefs) }}
{{- fail "set exposure.gateway.parentRefs when exposure.gateway.create=false" }}
{{- end }}
{{- $secretName := include "emuplane-gateway.exposureSecretName" . }}
{{- $secretNamespace := include "emuplane-gateway.exposureSecretNamespace" . }}
{{- $listener := ternary "https" "http" .Values.exposure.tls.enabled }}
{{- $protocol := ternary "HTTPS" "HTTP" .Values.exposure.tls.enabled }}
{{- $port := ternary 443 80 .Values.exposure.tls.enabled }}
{{- if $create }}
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: {{ include "emuplane-gateway.exposureGatewayName" . }}
  labels:
    app.kubernetes.io/part-of: emuplane
{{- with .Values.exposure.gateway.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
  gatewayClassName: {{ default "cilium" .Values.exposure.gateway.className | quote }}
  listeners:
    - name: {{ $listener }}
      protocol: {{ $protocol }}
      port: {{ $port }}
{{- if .Values.exposure.tls.enabled }}
      tls:
        mode: Terminate
        certificateRefs:
          - name: {{ $secretName }}
{{- if ne $secretNamespace .Release.Namespace }}
            namespace: {{ $secretNamespace }}
{{- end }}
{{- end }}
{{- with .Values.exposure.gateway.allowedRoutes }}
      allowedRoutes:
{{ toYaml . | indent 8 }}
{{- end }}
{{- if .Values.exposure.tls.enabled }}
    - name: http
      protocol: HTTP
      port: 80
{{- with .Values.exposure.gateway.allowedRoutes }}
      allowedRoutes:
{{ toYaml . | indent 8 }}
{{- end }}
{{- end }}
{{- with .Values.exposure.gateway.addresses }}
  addresses:
{{ toYaml . | indent 4 }}
{{- end }}
---
{{- end }}
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: {{ printf "%s-gateway" .Release.Name }}
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  parentRefs:
{{- if .Values.exposure.gateway.parentRefs }}
{{ toYaml .Values.exposure.gateway.parentRefs | indent 4 }}
{{- else }}
    - name: {{ include "emuplane-gateway.exposureGatewayName" . }}
      sectionName: {{ $listener }}
{{- end }}
  hostnames:
    - {{ .Values.exposure.host | quote }}
  rules:
    - matches:
{{- if .Values.exposure.pathPrefix }}
        - path:
            type: PathPrefix
            value: {{ .Values.exposure.pathPrefix | quote }}
{{- else }}
        - path:
            type: PathPrefix
            value: "/"
{{- end }}
      backendRefs:
        - name: emuplane-gateway
          port: 4571
{{- if and .Values.exposure.tls.enabled $create }}
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: {{ printf "%s-redirect" .Release.Name }}
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  parentRefs:
    - name: {{ include "emuplane-gateway.exposureGatewayName" . }}
      sectionName: http
  hostnames:
    - {{ .Values.exposure.host | quote }}
  rules:
    - filters:
        - type: RequestRedirect
          requestRedirect:
            scheme: https
            statusCode: 301
{{- end }}
{{- end }}
