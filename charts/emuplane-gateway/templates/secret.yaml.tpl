{{- if not (include "emuplane-gateway.secretName" .) }}
apiVersion: v1
kind: Secret
metadata:
  name: {{ printf "%s-secrets" .Release.Name }}
  labels:
    app.kubernetes.io/part-of: emuplane
type: Opaque
stringData:
  EP_MAIL_HOST: {{ .Values.mail.host | quote }}
  EP_MAIL_PORT: {{ .Values.mail.port | quote }}
  EP_MAIL_SECURITY: {{ .Values.mail.security | quote }}
  EP_MAIL_USER: {{ .Values.mail.user | quote }}
{{- if not (include "emuplane-gateway.mailPasswordSecret" .) }}
  EP_MAIL_PASSWORD: {{ .Values.mail.password | quote }}
{{- end }}
  EP_MAIL_FROM: {{ .Values.mail.from | quote }}
{{- end }}
