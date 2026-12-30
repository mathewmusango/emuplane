{{- $global := .Values.global | default dict }}
{{- $base := dig "networkPolicy" (dict) $global }}
{{- if $base.enabled }}
{{- $backend := dig "backend" (dict) $global }}
{{- $backendNamespace := default $.Release.Namespace (dig "namespace" "" $backend) }}
{{- $backendPort := include "emuplane.backendPort" $ | int }}
{{- $provider := $base.provider | default "default" }}
{{- $policyTypes := $base.policyTypes | default (list "Ingress" "Egress") }}
{{- $baseCilium := dig "cilium" (dict) $base }}
{{- $mail := dig "mail" (dict) $global }}
{{- $mailHost := $mail.host | default "" }}
{{- $mailPort := $mail.port | default "587" }}
{{- $workloads := list
      (dict "name" "web" "app" "web" "component" "console" "role" "console" "np" (dig "networkPolicy" (dict) (.Values.web | default dict)))
      (dict "name" "gateway" "app" "gateway" "component" "gateway" "role" "gateway" "np" (dig "networkPolicy" (dict) (.Values.gateway | default dict)))
      (dict "name" "bootstrap" "app" "bootstrap" "component" "bootstrap" "role" "bootstrap" "np" (dig "networkPolicy" (dict) (.Values.bootstrap | default dict))) }}
{{- range $w := $workloads }}
{{- $np := $w.np }}
{{- $ingress := default list (concat (default list $base.ingress) (default list $np.ingress)) }}
{{- $egress := default list (concat (default list $base.egress) (default list $np.egress)) }}
{{- if and (eq $w.name "web") $mailHost }}
{{- $mailPortInt := int $mailPort }}
{{- $hasMail := false }}
{{- range $rule := $egress }}
{{- range $port := (default list $rule.ports) }}
{{- if eq (int $port.port) $mailPortInt }}{{ $hasMail = true }}{{ end }}
{{- end }}
{{- end }}
{{- if not $hasMail }}
{{- $egress = append $egress (dict "ports" (list (dict "protocol" "TCP" "port" $mailPortInt))) }}
{{- end }}
{{- end }}
{{- if has $w.name (list "gateway" "bootstrap") }}
{{- $egress = append $egress (dict "to" (list (dict "namespaceSelector" (dict "matchLabels" (dict "kubernetes.io/metadata.name" $backendNamespace)))) "ports" (list (dict "protocol" "TCP" "port" $backendPort))) }}
{{- end }}
---
{{- if eq $provider "cilium" }}
{{- $cilium := dig "cilium" (dict) $np }}
{{- $kind := dig "policyType" "CiliumNetworkPolicy" $baseCilium }}
{{- $ciliumIngress := default list (concat (default list (dig "ingress" list $baseCilium)) (default list (dig "ingress" list $cilium))) }}
{{- $ciliumEgress := default list (concat (default list (dig "egress" list $baseCilium)) (default list (dig "egress" list $cilium))) }}
{{- if and (eq $w.name "web") $mailHost }}
{{- $hasMail := false }}
{{- range $rule := $ciliumEgress }}
{{- range $fqdn := (default list $rule.toFQDNs) }}
{{- if eq (toString $fqdn.matchName) (toString $mailHost) }}{{ $hasMail = true }}{{ end }}
{{- end }}
{{- end }}
{{- if not $hasMail }}
{{- $ciliumEgress = append $ciliumEgress (dict "toFQDNs" (list (dict "matchName" $mailHost)) "toPorts" (list (dict "ports" (list (dict "port" (toString $mailPort) "protocol" "TCP"))))) }}
{{- end }}
{{- end }}
{{- if has $w.name (list "gateway" "bootstrap") }}
{{- $ciliumEgress = append $ciliumEgress (dict "toEndpoints" (list (dict "matchLabels" (dict "k8s:io.kubernetes.pod.namespace" $backendNamespace))) "toPorts" (list (dict "ports" (list (dict "port" (toString $backendPort) "protocol" "TCP"))))) }}
{{- end }}
apiVersion: cilium.io/v2
kind: {{ $kind }}
metadata:
  name: {{ ternary (printf "%s-emuplane-%s" $.Release.Namespace $w.name) (printf "emuplane-%s" $w.name) (eq $kind "CiliumClusterwideNetworkPolicy") }}
  labels:
    app.kubernetes.io/name: {{ $w.app }}
    app.kubernetes.io/component: {{ $w.component }}
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  endpointSelector:
    matchLabels:
      k8s:app.kubernetes.io/name: {{ $w.app }}
      k8s:app.kubernetes.io/part-of: emuplane
      k8s:emuplane.io/role-{{ $w.role }}: "true"
  ingress:
{{ toYaml $ciliumIngress | indent 4 }}
  egress:
{{ toYaml $ciliumEgress | indent 4 }}
{{- else }}
apiVersion: networking.k8s.io/v1
kind: NetworkPolicy
metadata:
  name: emuplane-{{ $w.name }}
  labels:
    app.kubernetes.io/name: {{ $w.app }}
    app.kubernetes.io/component: {{ $w.component }}
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
  podSelector:
    matchLabels:
      app.kubernetes.io/name: {{ $w.app }}
      app.kubernetes.io/part-of: emuplane
      emuplane.io/role-{{ $w.role }}: "true"
  policyTypes:
{{ toYaml $policyTypes | indent 4 }}
  ingress:
{{ toYaml $ingress | indent 4 }}
  egress:
{{ toYaml $egress | indent 4 }}
{{- end }}
{{- end }}
{{- end }}
