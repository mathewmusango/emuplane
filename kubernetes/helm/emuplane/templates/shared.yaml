apiVersion: v1
kind: ConfigMap
metadata:
  name: emuplane-config
  labels:
    app.kubernetes.io/part-of: emuplane
data:
  EP_BACKEND_URL: {{ .Values.backendUrl | quote }}
  EP_STORE_ACCOUNT: {{ .Values.store.account | quote }}
  EP_STORE_REGION: {{ .Values.store.region | quote }}
  EP_CONSOLE_URL: {{ .Values.consoleUrl | quote }}
  EP_GATEWAY_URL: {{ .Values.gatewayUrl | quote }}
  EP_STARTUP_WAIT_SECONDS: {{ .Values.startupWaitSeconds | quote }}
  EP_POLL_SECONDS: {{ .Values.pollSeconds | quote }}
  TZ: {{ .Values.timezone | quote }}
---
apiVersion: v1
kind: Secret
metadata:
  name: emuplane-secrets
  labels:
    app.kubernetes.io/part-of: emuplane
type: Opaque
stringData:
  EP_MAIL_HOST: {{ .Values.mail.host | quote }}
  EP_MAIL_PORT: {{ .Values.mail.port | quote }}
  EP_MAIL_SECURITY: {{ .Values.mail.security | quote }}
  EP_MAIL_USER: {{ .Values.mail.user | quote }}
  EP_MAIL_PASSWORD: {{ .Values.mail.password | quote }}
  EP_MAIL_FROM: {{ .Values.mail.from | quote }}
