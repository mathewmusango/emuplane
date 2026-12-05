{{- if and .Values.full.enabled .Values.full.podDisruptionBudget.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  minAvailable: {{ .Values.full.podDisruptionBudget.minAvailable }}
  selector:
    matchLabels:
      app.kubernetes.io/name: emuplane
{{- end }}
