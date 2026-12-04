{{- $np := .Values.global.networkPolicy | default dict }}
{{- $kind := dig "cilium" "policyType" "CiliumClusterwideNetworkPolicy" $np }}
{{- if $np.defaultDeny }}
{{- if eq ($np.provider | default "default") "cilium" }}
apiVersion: cilium.io/v2
kind: {{ $kind }}
metadata:
  name: {{ ternary (printf "%s-default-deny" .Release.Namespace) "emuplane-default-deny" (eq $kind "CiliumClusterwideNetworkPolicy") }}
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  endpointSelector: {}
  ingress: []
  egress: []
{{- else }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: default-deny
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  podSelector: {}
  policyTypes:
    - Ingress
    - Egress
{{- end }}
{{- end }}
