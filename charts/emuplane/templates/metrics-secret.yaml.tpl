{{- $monitoring := include "emuplane.monitoring" . | fromJson }}
{{- $pull := dig "metrics" "pull" (dict) $monitoring }}
{{- $metricsSecret := include "emuplane.metricsSecretName" . }}
{{- if and $metricsSecret (not (dig "tokenSecret" "" $pull)) (dig "token" "" $pull) }}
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
  {{ include "emuplane.metricsSecretKey" . }}: {{ dig "token" "" $pull | quote }}
{{- end }}
