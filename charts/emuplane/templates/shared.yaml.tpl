{{- if dig "configMap" "create" true (.Values.global | default dict) }}
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ include "emuplane.configMapName" . }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: config
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
data:
  EP_BACKEND_URL: {{ include "emuplane.backendUrl" . | quote }}
  EP_BACKEND_TLS_VERIFY: {{ ternary "on" "off" (dig "backend" "ssl" "verify" false (.Values.global | default dict)) | quote }}
  # The store reads the emulator directly, so the console and the bootstrap Job do
  # not queue behind the gateway's own authentication.
  EP_STORE_URL: {{ include "emuplane.backendUrl" . | quote }}
  EP_STORE_ACCOUNT: {{ .Values.global.store.account | quote }}
  EP_STORE_REGION: {{ .Values.global.store.region | quote }}
  EP_ACCOUNT_CLOSE_DAYS: {{ .Values.global.account.closeDays | quote }}
  EP_CONSOLE_URL: {{ include "emuplane.consoleUrl" . | quote }}
  EP_GATEWAY_URL: {{ include "emuplane.gatewayUrl" . | quote }}
  EP_CONSOLE_PATH_PREFIX: {{ dig "console" "pathPrefix" "/console" (.Values.exposure | default dict) | quote }}
  EP_GATEWAY_AUTH: "on"
  EP_STARTUP_WAIT_SECONDS: {{ .Values.global.startupWaitSeconds | quote }}
  EP_POLL_SECONDS: {{ .Values.global.pollSeconds | quote }}
  TZ: {{ .Values.global.timezone | quote }}
{{- end }}
{{- if dig "secret" "create" true (.Values.global | default dict) }}
---
apiVersion: v1
kind: Secret
metadata:
  name: {{ include "emuplane.secretName" . }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: config
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
type: Opaque
{{- $mailSecret := include "emuplane.mailSecretName" . }}
{{- $apiInline := dig "tokens" "api" "token" "" (.Values.global | default dict) }}
{{- $controlInline := dig "tokens" "control" "token" "" (.Values.global | default dict) }}
{{- $apiFile := include "emuplane.token.file" (dict "root" . "name" "api") }}
{{- $controlFile := include "emuplane.token.file" (dict "root" . "name" "control") }}
{{- if or (not $mailSecret) $apiInline $apiFile $controlInline $controlFile }}
stringData:
{{- if not $mailSecret }}
  EP_MAIL_HOST: {{ .Values.global.mail.host | quote }}
  EP_MAIL_PORT: {{ .Values.global.mail.port | quote }}
  EP_MAIL_SECURITY: {{ .Values.global.mail.security | quote }}
  EP_MAIL_USER: {{ .Values.global.mail.user | quote }}
{{- if not (include "emuplane.mailPasswordSecret" .) }}
  EP_MAIL_PASSWORD: {{ .Values.global.mail.password | quote }}
{{- end }}
  EP_MAIL_FROM: {{ .Values.global.mail.from | quote }}
{{- end }}
{{- if $apiInline }}
  EP_API_TOKEN: {{ $apiInline | quote }}
{{- else if $apiFile }}
  EP_API_TOKEN_FILE: {{ $apiFile | quote }}
{{- end }}
{{- if $controlInline }}
  EP_CONTROL_TOKEN: {{ $controlInline | quote }}
{{- else if $controlFile }}
  EP_CONTROL_TOKEN_FILE: {{ $controlFile | quote }}
{{- end }}
{{- end }}
{{- end }}
