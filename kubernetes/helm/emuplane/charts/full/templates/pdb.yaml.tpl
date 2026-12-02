{{- if and .Values.enabled .Values.podDisruptionBudget.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  minAvailable: {{ .Values.podDisruptionBudget.minAvailable }}
  selector:
    matchLabels:
      app.kubernetes.io/name: emuplane
{{- end }}
