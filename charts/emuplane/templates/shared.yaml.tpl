apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "emuplane.app.configMapName" . }}
  labels:
    app.kubernetes.io/part-of: emuplane
data:
  EP_BACKEND_URL: {{ include "emuplane.backendUrl" . | quote }}
  EP_STORE_ACCOUNT: {{ .Values.global.store.account | quote }}
  EP_STORE_REGION: {{ .Values.global.store.region | quote }}
  EP_CONSOLE_URL: {{ include "emuplane.consoleUrl" . | quote }}
  EP_GATEWAY_URL: {{ include "emuplane.gatewayUrl" . | quote }}
  EP_GATEWAY_PATH_PREFIX: {{ .Values.exposure.gateway.pathPrefix | quote }}
  EP_GATEWAY_AUTH: {{ ternary "on" "off" (dig "auth" "enabled" true .Values.global) | quote }}
  EP_STARTUP_WAIT_SECONDS: {{ .Values.global.startupWaitSeconds | quote }}
  EP_POLL_SECONDS: {{ .Values.global.pollSeconds | quote }}
  TZ: {{ .Values.global.timezone | quote }}
---
apiVersion: v1
kind: Secret
metadata:
  name: {{ include "emuplane.app.secretName" . }}
  labels:
    app.kubernetes.io/part-of: emuplane
type: Opaque
stringData:
  EP_MAIL_HOST: {{ .Values.global.mail.host | quote }}
  EP_MAIL_PORT: {{ .Values.global.mail.port | quote }}
  EP_MAIL_SECURITY: {{ .Values.global.mail.security | quote }}
  EP_MAIL_USER: {{ .Values.global.mail.user | quote }}
{{- if not (include "emuplane.mailPasswordSecret" .) }}
  EP_MAIL_PASSWORD: {{ .Values.global.mail.password | quote }}
{{- end }}
  EP_MAIL_FROM: {{ .Values.global.mail.from | quote }}
