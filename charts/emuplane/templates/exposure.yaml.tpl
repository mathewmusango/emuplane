{{- if eq .Values.exposure.type "gateway" }}
{{- $host := include "emuplane.publicHost" . }}
{{- if not $host }}
{{- fail "exposure.type=gateway needs host (or exposure.host): the one public host" }}
{{- end }}
{{- $pathPrefix := .Values.exposure.console.pathPrefix }}
{{- if not $pathPrefix }}
{{- fail "exposure.type=gateway needs exposure.console.pathPrefix (e.g. /console)" }}
{{- end }}
{{- $create := .Values.exposure.gateway.create }}
{{- if .Values.exposure.gateway.parentRefs }}{{ $create = false }}{{ end }}
{{- if and (not $create) (not .Values.exposure.gateway.parentRefs) }}
{{- fail "set exposure.gateway.create=true or exposure.gateway.parentRefs" }}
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
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: exposure
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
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
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: exposure
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  parentRefs:
{{- if .Values.exposure.gateway.parentRefs }}
{{ toYaml .Values.exposure.gateway.parentRefs | indent 4 }}
{{- else }}
    - name: {{ include "emuplane.gateway.name" . }}
      sectionName: {{ $listener }}
{{- end }}
  hostnames:
    - {{ $host | quote }}
{{- if .Values.exposure.wildcard }}
    - {{ printf "*.%s" $host | quote }}
{{- end }}
  rules:
    # The console and the control API; the gateway owns every other path.
    - matches:
        - path:
            type: PathPrefix
            value: {{ $pathPrefix | quote }}
        - path:
            type: PathPrefix
            value: /api
      backendRefs:
        - name: {{ include "emuplane.consoleService" . }}
          port: 4570
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: {{ printf "%s-gateway" .Release.Name }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: exposure
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  parentRefs:
{{- if .Values.exposure.gateway.parentRefs }}
{{ toYaml .Values.exposure.gateway.parentRefs | indent 4 }}
{{- else }}
    - name: {{ include "emuplane.gateway.name" . }}
      sectionName: {{ $listener }}
{{- end }}
  hostnames:
    - {{ $host | quote }}
{{- if .Values.exposure.wildcard }}
    - {{ printf "*.%s" $host | quote }}
{{- end }}
  rules:
    - matches:
        - path:
            type: PathPrefix
            value: /
      backendRefs:
        - name: {{ include "emuplane.gatewayService" . }}
          port: 4571
{{- if and .Values.exposure.tls.enabled $create }}
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: {{ printf "%s-redirect" .Release.Name }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: exposure
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  parentRefs:
    - name: {{ include "emuplane.gateway.name" . }}
      sectionName: http
  hostnames:
    - {{ $host | quote }}
{{- if .Values.exposure.wildcard }}
    - {{ printf "*.%s" $host | quote }}
{{- end }}
  rules:
    - filters:
        - type: RequestRedirect
          requestRedirect:
            scheme: https
            statusCode: 301
{{- end }}
{{- end }}
