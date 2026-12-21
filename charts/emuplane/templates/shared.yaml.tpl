{{- $mail := .Values.global.mail | default dict }}
{{- $mailSecret := include "emuplane.mailSecretName" . }}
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
  # The store reads the emulator directly for the gateway and the bootstrap Job; the
  # console overrides EP_STORE_URL to go through the gateway with every other read.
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
{{- $otel := dig "otel" (dict) (.Values.monitoring | default dict) }}
{{- $otelEndpoint := dig "endpoint" "" $otel }}
{{- $otelMetricsEndpoint := dig "metricsEndpoint" "" $otel }}
{{- $otelDisabled := dig "sdkDisabled" false $otel }}
{{- if or $otelEndpoint $otelMetricsEndpoint $otelDisabled }}
  OTEL_SERVICE_NAME: {{ dig "serviceName" "emuplane" $otel | quote }}
  OTEL_SDK_DISABLED: {{ ternary "true" "false" $otelDisabled | quote }}
  OTEL_METRICS_EXPORTER: {{ ternary "none" (dig "metricsExporter" "otlp" $otel) $otelDisabled | quote }}
  OTEL_EXPORTER_OTLP_ENDPOINT: {{ $otelEndpoint | quote }}
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: {{ $otelMetricsEndpoint | quote }}
  OTEL_EXPORTER_OTLP_PROTOCOL: {{ dig "protocol" "http/json" $otel | quote }}
  OTEL_EXPORTER_OTLP_METRICS_PROTOCOL: {{ dig "metricsProtocol" "" $otel | quote }}
  OTEL_EXPORTER_OTLP_HEADERS: {{ dig "headers" "" $otel | quote }}
  OTEL_EXPORTER_OTLP_TIMEOUT: {{ dig "timeoutMillis" 10000 $otel | quote }}
  OTEL_METRIC_EXPORT_INTERVAL: {{ dig "exportIntervalMillis" 60000 $otel | quote }}
  OTEL_RESOURCE_ATTRIBUTES: {{ dig "resourceAttributes" "" $otel | quote }}
{{- end }}
{{- if not $mailSecret }}
  EP_MAIL_HOST: {{ .Values.global.mail.host | quote }}
  EP_MAIL_PORT: {{ .Values.global.mail.port | quote }}
  EP_MAIL_SECURITY: {{ .Values.global.mail.security | quote }}
  EP_MAIL_USER: {{ .Values.global.mail.user | quote }}
  EP_MAIL_FROM: {{ .Values.global.mail.from | quote }}
{{- end }}
{{- end }}
{{- if and (not $mailSecret) (not (dig "passwordSecret" "" $mail)) (dig "password" "" $mail) }}
---
apiVersion: v1
kind: Secret
metadata:
  name: {{ include "emuplane.mailPasswordSecret" . }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: config
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
type: Opaque
stringData:
  {{ include "emuplane.mailPasswordKey" . }}: {{ dig "password" "" $mail | quote }}
{{- end }}
