{{- $v := .Values.ministack | default dict }}
{{- $policy := $v.networkPolicy | default dict }}
{{- if $policy.enabled }}
{{- $cilium := $policy.cilium | default dict }}
{{- $kind := $cilium.policyType | default "CiliumNetworkPolicy" }}
{{- if eq ($policy.provider | default "default") "cilium" }}
apiVersion: cilium.io/v2
kind: {{ $kind }}
metadata:
  name: {{ ternary (printf "%s-ministack" .Release.Namespace) "ministack" (eq $kind "CiliumClusterwideNetworkPolicy") }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
spec:
  endpointSelector:
    matchLabels:
      k8s:app.kubernetes.io/name: ministack
      k8s:app.kubernetes.io/part-of: ministack
      k8s:emuplane.io/role-emulator: "true"
  ingress:
{{ toYaml (dig "ingress" list $cilium) | indent 4 }}
  egress:
{{ toYaml (dig "egress" list $cilium) | indent 4 }}
{{- else }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: ministack
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: ministack
      app.kubernetes.io/part-of: ministack
      emuplane.io/role-emulator: "true"
  policyTypes:
{{ toYaml $policy.policyTypes | indent 4 }}
  ingress:
{{ toYaml (default list $policy.ingress) | indent 4 }}
  egress:
{{ toYaml (default list $policy.egress) | indent 4 }}
{{- end }}
{{- end }}
