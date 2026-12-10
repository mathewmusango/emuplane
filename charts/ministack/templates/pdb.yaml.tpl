{{- $v := .Values.ministack | default dict }}
{{- if $v.podDisruptionBudget.enabled }}
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: ministack
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
spec:
{{- if ne (toString $v.podDisruptionBudget.maxUnavailable) "" }}
  maxUnavailable: {{ $v.podDisruptionBudget.maxUnavailable }}
{{- else }}
  minAvailable: {{ $v.podDisruptionBudget.minAvailable }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: ministack
{{- end }}
