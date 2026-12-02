{{- if and .Values.enabled .Values.autoscaling.enabled }}
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: ministack
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: {{ if eq .Values.controller "Deployment" }}Deployment{{ else }}StatefulSet{{ end }}
    name: ministack
  minReplicas: {{ .Values.autoscaling.minReplicas }}
  maxReplicas: {{ .Values.autoscaling.maxReplicas }}
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: {{ .Values.autoscaling.targetCPUUtilizationPercentage }}
{{- end }}
