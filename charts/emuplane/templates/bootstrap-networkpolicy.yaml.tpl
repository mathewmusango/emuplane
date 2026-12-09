{{- $v := .Values.bootstrap }}
{{- $global := $.Values.global | default dict }}
{{- $np := $v.networkPolicy | default dict }}
{{- if hasKey $global "networkPolicy" }}{{ $np = $global.networkPolicy }}{{ end }}
{{- if $np.enabled }}
{{- $cilium := $np.cilium | default dict }}
{{- $kind := $cilium.policyType | default "CiliumNetworkPolicy" }}
{{- if eq ($np.provider | default "default") "cilium" }}
apiVersion: cilium.io/v2
kind: {{ $kind }}
metadata:
  name: {{ ternary (printf "%s-emuplane-bootstrap" $.Release.Namespace) "emuplane-bootstrap" (eq $kind "CiliumClusterwideNetworkPolicy") }}
  labels:
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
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
  name: emuplane-bootstrap
  labels:
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: bootstrap
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-bootstrap: "true"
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
