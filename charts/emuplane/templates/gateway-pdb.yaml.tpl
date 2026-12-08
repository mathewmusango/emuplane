{{- $v := .Values.gateway }}
{{- if $v.podDisruptionBudget.enabled }}
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: emuplane-gateway
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
{{- if ne (toString $v.podDisruptionBudget.maxUnavailable) "" }}
  maxUnavailable: {{ $v.podDisruptionBudget.maxUnavailable }}
{{- else }}
  minAvailable: {{ $v.podDisruptionBudget.minAvailable }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: gateway
{{- end }}
