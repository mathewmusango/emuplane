{{- if eq .Values.exposure.type "ingress" }}
{{- $host := include "emuplane.publicHost" . }}
{{- if not $host }}
{{- fail "exposure.type=ingress needs host (or exposure.host): the one public host" }}
{{- end }}
{{- $pathPrefix := .Values.exposure.console.pathPrefix }}
{{- if not $pathPrefix }}
{{- fail "exposure.type=ingress needs exposure.console.pathPrefix (e.g. /console)" }}
{{- end }}
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: emuplane-ingress
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/component: exposure
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
{{- with .Values.exposure.ingress.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
{{- with .Values.exposure.ingress.className }}
  ingressClassName: {{ . | quote }}
{{- end }}
{{- if .Values.exposure.tls.enabled }}
  tls:
    - hosts:
        - {{ $host | quote }}
{{- if .Values.exposure.wildcard }}
        - {{ printf "*.%s" $host | quote }}
{{- end }}
      secretName: {{ include "emuplane.tls.secretName" . }}
{{- end }}
  rules:
    - host: {{ $host | quote }}
      http:
        paths:
          # The console and the control API; the longest prefix wins over `/`.
          - path: {{ $pathPrefix | quote }}
            pathType: Prefix
            backend:
              service:
                name: {{ include "emuplane.consoleService" . }}
                port:
                  number: 4570
          - path: /api
            pathType: Prefix
            backend:
              service:
                name: {{ include "emuplane.consoleService" . }}
                port:
                  number: 4570
          - path: /
            pathType: Prefix
            backend:
              service:
                name: {{ include "emuplane.gatewayService" . }}
                port:
                  number: 4571
{{- if .Values.exposure.wildcard }}
    # S3 Control names the account as a hostname prefix; only the gateway answers it.
    - host: {{ printf "*.%s" $host | quote }}
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: {{ include "emuplane.gatewayService" . }}
                port:
                  number: 4571
{{- end }}
{{- end }}
