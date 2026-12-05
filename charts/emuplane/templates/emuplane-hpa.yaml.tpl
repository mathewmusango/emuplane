{{- $global := .Values.global | default dict }}
{{- if and .Values.emuplane.autoscaling.enabled (not (dig "microservices" "enabled" false $global)) }}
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
  minReplicas: {{ .Values.emuplane.autoscaling.minReplicas }}
  maxReplicas: {{ .Values.emuplane.autoscaling.maxReplicas }}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: {{ .Values.emuplane.autoscaling.targetCPUUtilizationPercentage }}
{{- end }}
