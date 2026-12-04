{{- if and .Values.full.enabled .Values.full.autoscaling.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: emuplane
  minReplicas: {{ .Values.full.autoscaling.minReplicas }}
  maxReplicas: {{ .Values.full.autoscaling.maxReplicas }}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: {{ .Values.full.autoscaling.targetCPUUtilizationPercentage }}
{{- with .Values.full.autoscaling.targetMemoryUtilizationPercentage }}
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: {{ . }}
{{- end }}
{{- end }}
