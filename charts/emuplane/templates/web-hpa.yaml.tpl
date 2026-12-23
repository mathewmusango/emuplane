{{- $v := .Values.web }}
{{- $autoscaling := include "emuplane.autoscaling" (dict "root" . "workload" $v) | fromJson }}
{{- if and $autoscaling.enabled (eq (default "hpa" $autoscaling.provider) "hpa") }}
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: emuplane-web
  labels:
    app.kubernetes.io/name: web
    app.kubernetes.io/component: console
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: emuplane-web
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
