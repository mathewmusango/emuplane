{{- if not (include "emuplane-web.configMapName" .) }}
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ printf "%s-config" .Release.Name }}
  labels:
    app.kubernetes.io/part-of: emuplane
data:
  EP_BACKEND_URL: {{ include "emuplane-web.backendUrl" . | quote }}
  EP_STORE_ACCOUNT: {{ .Values.store.account | quote }}
  EP_STORE_REGION: {{ .Values.store.region | quote }}
  EP_CONSOLE_URL: {{ include "emuplane-web.consoleUrl" . | quote }}
  EP_GATEWAY_URL: {{ include "emuplane-web.gatewayUrl" . | quote }}
  EP_GATEWAY_AUTH: {{ ternary "on" "off" .Values.auth.enabled | quote }}
  EP_STARTUP_WAIT_SECONDS: {{ .Values.startupWaitSeconds | quote }}
  EP_POLL_SECONDS: {{ .Values.pollSeconds | quote }}
  TZ: {{ .Values.timezone | quote }}
{{- end }}
