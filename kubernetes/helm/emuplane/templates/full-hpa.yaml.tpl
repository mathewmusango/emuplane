{{- $global := .Values.global | default dict }}
{{- if and .Values.full.autoscaling.enabled (not (dig "microservices" "enabled" false $global)) }}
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
{{- end }}
