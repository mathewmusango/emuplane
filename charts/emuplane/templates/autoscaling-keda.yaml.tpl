{{- $workloads := list
      (dict "name" "web" "block" (.Values.web | default dict))
      (dict "name" "gateway" "block" (.Values.gateway | default dict)) }}
{{- $kedaWorkloads := list }}
{{- range $w := $workloads }}
{{- $a := include "emuplane.autoscaling" (dict "root" $ "workload" $w.block) | fromJson }}
{{- if and $a.enabled (eq (default "hpa" $a.provider) "keda") }}
{{- $kedaWorkloads = append $kedaWorkloads (dict "name" $w.name "a" $a) }}
{{- end }}
{{- end }}
{{- $globalKeda := dig "keda" (dict) (dig "autoscaling" (dict) (.Values.global | default dict)) }}
{{- if $kedaWorkloads }}
{{- range $auth := (default list $globalKeda.triggerAuths) }}
{{- if not (dig "name" "" $auth) }}
{{- fail "autoscaling: each keda.triggerAuths entry needs a name" }}
{{- end }}
---
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: {{ $auth.name }}
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
{{ toYaml (default dict $auth.spec) | indent 2 }}
{{- end }}
{{- end }}
{{- range $w := $kedaWorkloads }}
{{- $a := $w.a }}
{{- $keda := dig "keda" (dict) $a }}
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
{{- $caConfig := dig "caBundleSecret" (dict) $keda }}
{{- $caName := dig "name" "" $caConfig }}
{{- $caKey := default "ca.crt" (dig "key" "" $caConfig) }}
{{- $useCA := ne $caName "" }}
{{- $insecure := and (not $useCA) (default false $keda.insecureSkipVerify) }}
{{- $needPromAuth := false }}
{{- $needChAuth := false }}
{{- $triggers := list }}
{{- range $raw := (default list $keda.triggers) }}
{{- $t := deepCopy $raw }}
{{- $type := lower (toString (dig "type" "" $t)) }}
{{- if eq $type "prometheus" }}
{{- if and $useCA (not (hasKey $t "authenticationRef")) }}
{{- $_ := set $t "authenticationRef" (dict "name" (printf "emuplane-%s-prom-ca-auth" $w.name)) }}
{{- $needPromAuth = true }}
{{- end }}
{{- if $insecure }}
{{- $meta := default (dict) (dig "metadata" (dict) $t) }}
{{- if not (hasKey $meta "unsafeSsl") }}
{{- $_ := set $meta "unsafeSsl" "true" }}
{{- $_ := set $t "metadata" $meta }}
{{- end }}
{{- end }}
{{- end }}
{{- if eq $type "clickhouse" }}
{{- if and (or $useCA $insecure) (not (hasKey $t "authenticationRef")) }}
{{- $_ := set $t "authenticationRef" (dict "name" (printf "emuplane-%s-ch-tls-auth" $w.name)) }}
{{- $needChAuth = true }}
{{- end }}
{{- end }}
{{- $triggers = append $triggers $t }}
{{- end }}
{{- if $needPromAuth }}
---
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: emuplane-{{ $w.name }}-prom-ca-auth
  labels:
    app.kubernetes.io/name: {{ $w.name }}
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  secretTargetRef:
    - parameter: ca
      name: {{ $caName }}
      key: {{ $caKey }}
{{- end }}
{{- if $needChAuth }}
---
apiVersion: v1
kind: Secret
metadata:
  name: emuplane-{{ $w.name }}-ch-tls
  labels:
    app.kubernetes.io/name: {{ $w.name }}
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
type: Opaque
stringData:
  tls: "true"
{{- if $insecure }}
  unsafeSsl: "true"
{{- end }}
---
apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: emuplane-{{ $w.name }}-ch-tls-auth
  labels:
    app.kubernetes.io/name: {{ $w.name }}
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  secretTargetRef:
    - parameter: tls
      name: emuplane-{{ $w.name }}-ch-tls
      key: tls
{{- if $useCA }}
    - parameter: ca
      name: {{ $caName }}
      key: {{ $caKey }}
{{- else if $insecure }}
    - parameter: unsafeSsl
      name: emuplane-{{ $w.name }}-ch-tls
      key: unsafeSsl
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
{{- with $keda.fallback }}
  fallback:
{{ toYaml . | indent 4 }}
{{- end }}
  triggers:
{{- if $triggers }}
{{ toYaml $triggers | indent 4 }}
{{- else }}
    - type: cpu
      metricType: Utilization
      metadata:
        value: {{ $a.targetCPUUtilizationPercentage | quote }}
{{- end }}
{{- end }}
