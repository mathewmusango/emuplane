{{- $mail := .Values.global.mail | default dict }}
{{- $tls := include "emuplane.backendTls" . | fromJson }}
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
  EP_BACKEND_TLS_VERIFY: {{ ternary "off" "on" $tls.insecure | quote }}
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
{{- $monitoring := include "emuplane.monitoring" . | fromJson }}
{{- $baseEndpoint := dig "endpoint" "" $monitoring }}
{{- $metricsPush := dig "metrics" "push" (dict) $monitoring }}
{{- $logsOtlp := dig "logs" "otlp" (dict) $monitoring }}
{{- $tracesOtlp := dig "traces" "otlp" (dict) $monitoring }}
{{- $metricsEndpoint := dig "endpoint" "" $metricsPush }}
{{- $logsEndpoint := dig "endpoint" "" $logsOtlp }}
{{- $tracesEndpoint := dig "endpoint" "" $tracesOtlp }}
{{- $sdkDisabled := dig "sdkDisabled" false $monitoring }}
{{- $metricsAvail := or (not (empty $baseEndpoint)) (not (empty $metricsEndpoint)) }}
{{- $logsAvail := or (not (empty $baseEndpoint)) (not (empty $logsEndpoint)) }}
{{- $tracesAvail := or (not (empty $baseEndpoint)) (not (empty $tracesEndpoint)) }}
{{- if or $metricsAvail $logsAvail $tracesAvail $sdkDisabled }}
  OTEL_SERVICE_NAME: {{ dig "serviceName" "emuplane" $monitoring | quote }}
  OTEL_SDK_DISABLED: {{ ternary "true" "false" $sdkDisabled | quote }}
{{- if $sdkDisabled }}
  OTEL_METRICS_EXPORTER: "none"
  OTEL_TRACES_EXPORTER: "none"
  OTEL_LOGS_EXPORTER: "none"
{{- else }}
{{- if $metricsAvail }}
  OTEL_METRICS_EXPORTER: {{ ternary "otlp" "none" (dig "enabled" false $metricsPush) | quote }}
{{- end }}
{{- if $tracesAvail }}
  OTEL_TRACES_EXPORTER: {{ ternary "otlp" "none" (dig "enabled" false $tracesOtlp) | quote }}
{{- end }}
{{- if $logsAvail }}
  OTEL_LOGS_EXPORTER: {{ ternary "otlp" "none" (dig "enabled" false $logsOtlp) | quote }}
{{- end }}
{{- end }}
{{- with $baseEndpoint }}
  OTEL_EXPORTER_OTLP_ENDPOINT: {{ . | quote }}
{{- end }}
{{- with $metricsEndpoint }}
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT: {{ . | quote }}
{{- end }}
{{- with $tracesEndpoint }}
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT: {{ . | quote }}
{{- end }}
{{- with $logsEndpoint }}
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT: {{ . | quote }}
{{- end }}
  OTEL_EXPORTER_OTLP_PROTOCOL: {{ dig "protocol" "http/json" $monitoring | quote }}
  EP_OTEL_TLS_VERIFY: {{ ternary "on" "off" (dig "tlsVerify" true $monitoring) | quote }}
{{- if not (dig "headersSecret" "" $monitoring) }}
  OTEL_EXPORTER_OTLP_HEADERS: {{ dig "headers" "" $monitoring | quote }}
{{- end }}
{{- if and $metricsAvail (not (dig "metrics" "push" "headersSecret" "" $monitoring)) (dig "metrics" "push" "headers" "" $monitoring) }}
  OTEL_EXPORTER_OTLP_METRICS_HEADERS: {{ dig "metrics" "push" "headers" "" $monitoring | quote }}
{{- end }}
{{- if and $logsAvail (not (dig "logs" "otlp" "headersSecret" "" $monitoring)) (dig "logs" "otlp" "headers" "" $monitoring) }}
  OTEL_EXPORTER_OTLP_LOGS_HEADERS: {{ dig "logs" "otlp" "headers" "" $monitoring | quote }}
{{- end }}
{{- if and $tracesAvail (not (dig "traces" "otlp" "headersSecret" "" $monitoring)) (dig "traces" "otlp" "headers" "" $monitoring) }}
  OTEL_EXPORTER_OTLP_TRACES_HEADERS: {{ dig "traces" "otlp" "headers" "" $monitoring | quote }}
{{- end }}
  OTEL_EXPORTER_OTLP_TIMEOUT: {{ dig "timeoutMillis" 10000 $monitoring | quote }}
{{- if $metricsAvail }}
  OTEL_METRIC_EXPORT_INTERVAL: {{ dig "intervalMillis" 60000 $metricsPush | quote }}
{{- end }}
{{- if $logsAvail }}
  OTEL_BLRP_SCHEDULE_DELAY: {{ dig "intervalMillis" 5000 $logsOtlp | quote }}
{{- end }}
{{- if $tracesAvail }}
  OTEL_BSP_SCHEDULE_DELAY: {{ dig "intervalMillis" 5000 $tracesOtlp | quote }}
  OTEL_TRACES_SAMPLER: {{ dig "sampler" "parentbased_always_on" $tracesOtlp | quote }}
{{- with (dig "samplerArg" "" $tracesOtlp) }}
  OTEL_TRACES_SAMPLER_ARG: {{ . | quote }}
{{- end }}
{{- end }}
  OTEL_RESOURCE_ATTRIBUTES: {{ dig "resourceAttributes" "" $monitoring | quote }}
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
