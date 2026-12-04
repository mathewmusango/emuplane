{{- if and .Values.full.enabled .Values.full.networkPolicy.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
{{- $policy := .Values.full.networkPolicy }}
{{- $cilium := $policy.cilium | default dict }}
{{- $kind := $cilium.policyType | default "CiliumNetworkPolicy" }}
{{- if eq ($policy.provider | default "default") "cilium" }}
apiVersion: cilium.io/v2
kind: {{ $kind }}
metadata:
  name: {{ ternary (printf "%s-emuplane" .Release.Namespace) "emuplane" (eq $kind "CiliumClusterwideNetworkPolicy") }}
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  endpointSelector:
    matchLabels:
      k8s:app.kubernetes.io/name: emuplane
      k8s:app.kubernetes.io/part-of: emuplane
      k8s:emuplane.io/role-gateway: "true"
{{- if hasKey $cilium "ingress" }}
  ingress:
{{ toYaml $cilium.ingress | indent 4 }}
{{- end }}
{{- if hasKey $cilium "egress" }}
  egress:
{{ toYaml $cilium.egress | indent 4 }}
{{- end }}
{{- else }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: emuplane
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-gateway: "true"
  policyTypes:
{{ toYaml $policy.policyTypes | indent 4 }}
{{- with $policy.ingress }}
  ingress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- with $policy.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
{{- end }}
