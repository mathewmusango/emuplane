{{- if .Values.networkPolicy.enabled }}
{{- $cilium := .Values.networkPolicy.cilium | default dict }}
{{- $kind := $cilium.policyType | default "CiliumNetworkPolicy" }}
{{- if eq (.Values.networkPolicy.provider | default "default") "cilium" }}
apiVersion: cilium.io/v2
kind: {{ $kind }}
metadata:
  name: {{ ternary (printf "%s-bootstrap" .Release.Namespace) "bootstrap" (eq $kind "CiliumClusterwideNetworkPolicy") }}
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  endpointSelector:
    matchLabels:
      k8s:app.kubernetes.io/name: bootstrap
      k8s:app.kubernetes.io/part-of: emuplane
      k8s:emuplane.io/role-bootstrap: "true"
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
  name: bootstrap
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: bootstrap
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-bootstrap: "true"
  policyTypes:
{{ toYaml .Values.networkPolicy.policyTypes | indent 4 }}
{{- with .Values.networkPolicy.ingress }}
  ingress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- with .Values.networkPolicy.egress }}
  egress:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
{{- end }}
