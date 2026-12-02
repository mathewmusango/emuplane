{{- $type := .Values.exposure.type }}
{{- if eq $type "gateway" }}{{- $type = "apigateway" }}{{- end }}
{{- if ne $type "none" }}
{{- $consoleSvc := "emuplane" }}
{{- $gatewaySvc := "emuplane" }}
{{- if (dig "microservices" "enabled" false (.Values.global | default dict)) }}
{{- $consoleSvc = "web" }}
{{- $gatewaySvc = "gateway" }}
{{- end }}
{{- if eq $type "ingress" }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with .Values.exposure.className }}
  annotations:
    kubernetes.io/ingress.class: {{ . | quote }}
  {{- end }}
spec:
  {{- with .Values.exposure.className }}
  ingressClassName: {{ . | quote }}
  {{- end }}
  rules:
    - host: {{ .Values.exposure.consoleHost | quote }}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: {{ $consoleSvc }}
                port:
                  number: 4570
    - host: {{ .Values.exposure.gatewayHost | quote }}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: {{ $gatewaySvc }}
                port:
                  number: 4571
  {{- if .Values.exposure.tls.enabled }}
  tls:
    - hosts:
        - {{ .Values.exposure.consoleHost | quote }}
        - {{ .Values.exposure.gatewayHost | quote }}
      secretName: {{ .Values.exposure.tls.secretName | quote }}
  {{- end }}
{{- else if eq $type "apigateway" }}
{{- if .Values.exposure.gateway.create }}
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  gatewayClassName: {{ .Values.exposure.className | quote }}
  listeners:
    - name: console
      protocol: {{ ternary "HTTPS" "HTTP" .Values.exposure.tls.enabled }}
      port: {{ ternary 443 80 .Values.exposure.tls.enabled }}
      hostname: {{ .Values.exposure.consoleHost | quote }}
      allowedRoutes:
        namespaces:
          from: Same
      {{- if .Values.exposure.tls.enabled }}
      tls:
        certificateRefs:
          - name: {{ .Values.exposure.tls.secretName | quote }}
      {{- end }}
    - name: gateway
      protocol: {{ ternary "HTTPS" "HTTP" .Values.exposure.tls.enabled }}
      port: {{ ternary 443 80 .Values.exposure.tls.enabled }}
      hostname: {{ .Values.exposure.gatewayHost | quote }}
      allowedRoutes:
        namespaces:
          from: Same
      {{- if .Values.exposure.tls.enabled }}
      tls:
        certificateRefs:
          - name: {{ .Values.exposure.tls.secretName | quote }}
      {{- end }}
---
{{- end }}
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: emuplane-console
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  parentRefs:
    - name: {{ if .Values.exposure.gateway.create }}emuplane{{ else }}{{ .Values.exposure.gateway.existingGateway }}{{ end }}
  hostnames:
    - {{ .Values.exposure.consoleHost | quote }}
  rules:
    - backendRefs:
        - name: {{ $consoleSvc }}
          port: 4570
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata:
  name: emuplane-gateway
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  parentRefs:
    - name: {{ if .Values.exposure.gateway.create }}emuplane{{ else }}{{ .Values.exposure.gateway.existingGateway }}{{ end }}
  hostnames:
    - {{ .Values.exposure.gatewayHost | quote }}
  rules:
    - backendRefs:
        - name: {{ $gatewaySvc }}
          port: 4571
{{- else if eq $type "loadbalancer" }}
{{- if (dig "microservices" "enabled" false (.Values.global | default dict)) }}
apiVersion: v1
kind: Service
metadata:
  name: web-lb
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with .Values.exposure.loadBalancer.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
spec:
  type: LoadBalancer
  selector:
    app.kubernetes.io/name: web
  ports:
    - name: web
      port: 4570
      targetPort: web
---
apiVersion: v1
kind: Service
metadata:
  name: gateway-lb
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with .Values.exposure.loadBalancer.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
spec:
  type: LoadBalancer
  selector:
    app.kubernetes.io/name: gateway
  ports:
    - name: gateway
      port: 4571
      targetPort: gateway
{{- else }}
apiVersion: v1
kind: Service
metadata:
  name: emuplane-lb
  labels:
    app.kubernetes.io/part-of: emuplane
  {{- with .Values.exposure.loadBalancer.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
  {{- end }}
spec:
  type: LoadBalancer
  selector:
    app.kubernetes.io/name: emuplane
  ports:
    - name: console
      port: 4570
      targetPort: console
    - name: gateway
      port: 4571
      targetPort: gateway
{{- end }}
{{- end }}
{{- end }}
