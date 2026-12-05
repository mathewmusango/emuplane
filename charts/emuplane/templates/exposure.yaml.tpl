{{- if eq .Values.exposure.type "ingress" }}
{{- $consoleSvc := "emuplane" }}
{{- $gatewaySvc := "emuplane" }}
{{- if (dig "microservices" "enabled" false (.Values.global | default dict)) }}
{{- $consoleSvc = "web" }}
{{- $gatewaySvc = "gateway" }}
{{- end }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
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
{{- end }}
