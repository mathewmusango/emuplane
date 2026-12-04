{{- $global := .Values.global | default dict }}
{{- if and .Values.full.podDisruptionBudget.enabled (not (dig "microservices" "enabled" false $global)) }}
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
