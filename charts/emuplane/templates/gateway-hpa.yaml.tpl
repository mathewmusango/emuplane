{{- $v := .Values.gateway }}
{{- $autoscaling := include "emuplane.autoscaling" (dict "root" . "workload" $v) | fromJson }}
{{- if and $autoscaling.enabled (eq (default "hpa" $autoscaling.provider) "hpa") }}
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: emuplane-gateway
  labels:
    app.kubernetes.io/name: gateway
    app.kubernetes.io/component: gateway
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: emuplane-gateway
  minReplicas: {{ $autoscaling.minReplicas }}
  maxReplicas: {{ $autoscaling.maxReplicas }}
{{- with $autoscaling.behavior }}
  behavior:
{{ toYaml . | indent 4 }}
{{- end }}
  metrics:
{{- if $autoscaling.metrics }}
{{ toYaml $autoscaling.metrics | indent 4 }}
{{- else }}
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: {{ $autoscaling.targetCPUUtilizationPercentage }}
{{- end }}
{{- end }}
