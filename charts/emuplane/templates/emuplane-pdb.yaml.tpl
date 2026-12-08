{{- if and .Values.emuplane.podDisruptionBudget.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
{{- if ne (toString .Values.emuplane.podDisruptionBudget.maxUnavailable) "" }}
  maxUnavailable: {{ .Values.emuplane.podDisruptionBudget.maxUnavailable }}
{{- else }}
  minAvailable: {{ .Values.emuplane.podDisruptionBudget.minAvailable }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: emuplane
{{- end }}
