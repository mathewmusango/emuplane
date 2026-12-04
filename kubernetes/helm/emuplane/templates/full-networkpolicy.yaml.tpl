{{- $global := .Values.global | default dict }}
{{- $np := $global.networkPolicy | default dict }}
{{- if and .Values.full.enabled $np.enabled (not (dig "microservices" "enabled" false $global)) }}
{{- $cilium := $np.cilium | default dict }}
{{- $kind := $cilium.policyType | default "CiliumNetworkPolicy" }}
{{- if eq ($np.provider | default "default") "cilium" }}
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
{{ toYaml $np.policyTypes | indent 4 }}
{{- with $np.ingress }}
  ingress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- with $np.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
{{- end }}
