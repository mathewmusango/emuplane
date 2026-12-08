{{- if eq .Values.exposure.type "gateway" }}
{{- if not .Values.exposure.consoleHost }}
{{- fail "exposure.type=gateway needs exposure.consoleHost (the console HTTPRoute hostname)" }}
{{- end }}
{{- $singleHost := or (not .Values.exposure.gatewayHost) (eq .Values.exposure.gatewayHost .Values.exposure.consoleHost) }}
{{- $pathPrefix := .Values.exposure.gateway.pathPrefix }}
{{- if and $singleHost (not $pathPrefix) }}
{{- fail "single-host routing needs exposure.gateway.pathPrefix (e.g. /gateway) or a distinct gatewayHost" }}
{{- end }}
{{- $gatewayHost := default .Values.exposure.consoleHost .Values.exposure.gatewayHost }}
{{- $create := .Values.exposure.gateway.create }}
{{- if .Values.exposure.gateway.parentRefs }}{{ $create = false }}{{ end }}
{{- if and (not $create) (not .Values.exposure.gateway.parentRefs) }}
{{- fail "set exposure.gateway.parentRefs when exposure.gateway.create=false" }}
{{- end }}
{{- $secretName := include "emuplane.tls.secretName" . }}
{{- $secretNamespace := include "emuplane.tls.secretNamespace" . }}
{{- $listener := ternary "https" "http" .Values.exposure.tls.enabled }}
{{- $protocol := ternary "HTTPS" "HTTP" .Values.exposure.tls.enabled }}
{{- $port := ternary 443 80 .Values.exposure.tls.enabled }}
{{- if $create }}
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: {{ include "emuplane.gateway.name" . }}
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
  name: {{ printf "%s-console" .Release.Name }}
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  parentRefs:
{{- if .Values.exposure.gateway.parentRefs }}
{{ toYaml .Values.exposure.gateway.parentRefs | indent 4 }}
{{- else }}
    - name: {{ include "emuplane.gateway.name" . }}
      sectionName: {{ $listener }}
{{- end }}
  hostnames:
    - {{ .Values.exposure.consoleHost | quote }}
  rules:
    - backendRefs:
        - name: {{ include "emuplane.consoleService" . }}
          port: 4570
---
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
    - name: {{ include "emuplane.gateway.name" . }}
      sectionName: {{ $listener }}
{{- end }}
  hostnames:
    - {{ $gatewayHost | quote }}
  rules:
{{- if $singleHost }}
    - matches:
        - path:
            type: PathPrefix
            value: {{ $pathPrefix | quote }}
      backendRefs:
        - name: {{ include "emuplane.gatewayService" . }}
          port: 4571
{{- else }}
    - backendRefs:
        - name: {{ include "emuplane.gatewayService" . }}
          port: 4571
{{- end }}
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
    - name: {{ include "emuplane.gateway.name" . }}
      sectionName: http
  hostnames:
{{- if $singleHost }}
    - {{ .Values.exposure.consoleHost | quote }}
{{- else }}
    - {{ .Values.exposure.consoleHost | quote }}
    - {{ .Values.exposure.gatewayHost | quote }}
{{- end }}
{{- range .Values.exposure.gateway.redirectHosts }}
    - {{ . | quote }}
{{- end }}
  rules:
    - filters:
        - type: RequestRedirect
          requestRedirect:
            scheme: https
            statusCode: 301
{{- end }}
{{- end }}
