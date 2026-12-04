{{- $type := .Values.exposure.type }}
{{- if eq $type "gateway" }}{{- $type = "apigateway" }}{{- end }}
{{- $scheme := ternary "https" "http" .Values.exposure.tls.enabled }}
{{- $consoleDefault := "http://localhost:4570" }}
{{- $gatewayDefault := "http://localhost:4571" }}
{{- if or (eq $type "ingress") (eq $type "apigateway") }}
{{- $consoleDefault = printf "%s://%s" $scheme .Values.exposure.consoleHost }}
{{- $gatewayDefault = printf "%s://%s" $scheme .Values.exposure.gatewayHost }}
{{- else if eq $type "loadbalancer" }}
{{- if .Values.exposure.loadBalancer.ip }}
{{- $consoleDefault = printf "http://%s:4570" .Values.exposure.loadBalancer.ip }}
{{- $gatewayDefault = printf "http://%s:4571" .Values.exposure.loadBalancer.ip }}
{{- end }}
{{- end }}
{{- $consoleUrl := default $consoleDefault .Values.consoleUrl }}
{{- $gatewayUrl := default $gatewayDefault .Values.gatewayUrl }}
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ default "emuplane-config" .Values.global.configMapName }}
  labels:
    app.kubernetes.io/part-of: emuplane
data:
  EP_BACKEND_URL: {{ include "emuplane.backendUrl" . | quote }}
  EP_STORE_ACCOUNT: {{ .Values.store.account | quote }}
  EP_STORE_REGION: {{ .Values.store.region | quote }}
  # The addresses a browser and a client use. These defaults assume a local
  # `kubectl port-forward`; set them to the Ingress/LoadBalancer address when
  # clients reach the pods directly.
  EP_CONSOLE_URL: {{ $consoleUrl | quote }}
  EP_GATEWAY_URL: {{ $gatewayUrl | quote }}
  EP_STARTUP_WAIT_SECONDS: {{ .Values.startupWaitSeconds | quote }}
  EP_POLL_SECONDS: {{ .Values.pollSeconds | quote }}
  TZ: {{ .Values.timezone | quote }}
---
apiVersion: v1
kind: Secret
metadata:
  name: {{ default "emuplane-secrets" .Values.global.secretName }}
  labels:
    app.kubernetes.io/part-of: emuplane
type: Opaque
stringData:
  EP_MAIL_HOST: {{ .Values.mail.host | quote }}
  EP_MAIL_PORT: {{ .Values.mail.port | quote }}
  EP_MAIL_SECURITY: {{ .Values.mail.security | quote }}
  EP_MAIL_USER: {{ .Values.mail.user | quote }}
{{- if not (include "emuplane.mailPasswordSecret" .) }}
  EP_MAIL_PASSWORD: {{ .Values.mail.password | quote }}
{{- end }}
  EP_MAIL_FROM: {{ .Values.mail.from | quote }}
