{{- $workloads := list
      (dict "name" "web" "block" (.Values.web | default dict))
      (dict "name" "gateway" "block" (.Values.gateway | default dict)) }}
{{- range $w := $workloads }}
{{- $a := include "emuplane.autoscaling" (dict "root" $ "workload" $w.block) | fromJson }}
{{- if and $a.enabled (eq (default "hpa" $a.provider) "keda") }}
{{- $keda := default dict $a.keda }}
{{- $advanced := deepCopy (default dict $keda.advanced) }}
{{- if eq (int $a.minReplicas) 0 }}
{{- $scalesToZero := false }}
{{- range $trigger := (default list $keda.triggers) }}
{{- if not (has (lower (toString (dig "type" "" $trigger))) (list "cpu" "memory")) }}
{{- $scalesToZero = true }}
{{- end }}
{{- end }}
{{- if not $scalesToZero }}
{{- fail (printf "autoscaling: %s cannot scale to zero with only CPU/memory triggers; add a non-CPU/memory trigger such as prometheus" $w.name) }}
{{- end }}
{{- end }}
{{- with $a.behavior }}
{{- $advanced = mergeOverwrite (dict "horizontalPodAutoscalerConfig" (dict "behavior" .)) $advanced }}
{{- end }}
---
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: emuplane-{{ $w.name }}
  labels:
    app.kubernetes.io/name: {{ $w.name }}
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  scaleTargetRef:
    name: emuplane-{{ $w.name }}
  pollingInterval: {{ default 30 $keda.pollingInterval }}
  cooldownPeriod: {{ default 300 $keda.cooldownPeriod }}
  minReplicaCount: {{ $a.minReplicas }}
  maxReplicaCount: {{ $a.maxReplicas }}
{{- with $advanced }}
  advanced:
{{ toYaml . | indent 4 }}
{{- end }}
  triggers:
{{- if $keda.triggers }}
{{ toYaml $keda.triggers | indent 4 }}
{{- else }}
    - type: cpu
      metricType: Utilization
      metadata:
        value: {{ $a.targetCPUUtilizationPercentage | quote }}
{{- end }}
{{- end }}
{{- end }}
