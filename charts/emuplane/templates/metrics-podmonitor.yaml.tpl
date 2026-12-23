{{- $monitoring := include "emuplane.monitoring" . | fromJson }}
{{- $pull := dig "metrics" "pull" (dict) $monitoring }}
{{- if eq (dig "method" "" $pull) "podMonitor" }}
{{- $secret := include "emuplane.metricsSecretName" . }}
{{- $key := include "emuplane.metricsSecretKey" . }}
{{- range $w := list (dict "name" "web") (dict "name" "gateway") }}
---
apiVersion: monitoring.coreos.com/v1
kind: PodMonitor
metadata:
  name: emuplane-{{ $w.name }}
  labels:
    app.kubernetes.io/name: {{ $w.name }}
    app.kubernetes.io/part-of: emuplane
    {{- with (dig "labels" (dict) $pull) }}
    {{ toYaml . | nindent 4 }}
    {{- end }}
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  selector:
    matchLabels:
      app.kubernetes.io/name: {{ $w.name }}
      app.kubernetes.io/part-of: emuplane
  namespaceSelector:
    matchNames:
      - {{ $.Release.Namespace }}
  podMetricsEndpoints:
    - port: {{ $w.name }}
      path: /metrics
      {{- with (dig "interval" "" $pull) }}
      interval: {{ . }}
      {{- end }}
      {{- with (dig "scrapeTimeout" "" $pull) }}
      scrapeTimeout: {{ . }}
      {{- end }}
      {{- if $secret }}
      authorization:
        type: Bearer
        credentials:
          name: {{ $secret }}
          key: {{ $key }}
      {{- end }}
{{- end }}
{{- end }}
