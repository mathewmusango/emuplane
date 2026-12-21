{{- $metrics := dig "metrics" (dict) (.Values.monitoring | default dict) }}
{{- $metricsSecret := include "emuplane.metricsSecretName" . }}
{{- if and $metricsSecret (not (dig "tokenSecret" "" $metrics)) (dig "token" "" $metrics) }}
apiVersion: v1
kind: Secret
metadata:
  name: {{ $metricsSecret }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: config
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
type: Opaque
stringData:
  {{ include "emuplane.metricsSecretKey" . }}: {{ dig "token" "" $metrics | quote }}
{{- end }}
