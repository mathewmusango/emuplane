{{- if ne .Values.exposure.type "none" }}
{{- $type := "ClusterIP" }}
{{- if eq .Values.exposure.type "loadBalancer" }}{{ $type = "LoadBalancer" }}{{ end }}
apiVersion: v1
kind: Service
metadata:
  name: {{ printf "%s-api" .Release.Name }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
{{- with .Values.exposure.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
  type: {{ $type }}
{{- if eq $type "LoadBalancer" }}
{{- with .Values.exposure.externalTrafficPolicy }}
  externalTrafficPolicy: {{ . }}
{{- end }}
{{- with .Values.exposure.loadBalancerIP }}
  loadBalancerIP: {{ . | quote }}
{{- end }}
{{- with .Values.exposure.loadBalancerSourceRanges }}
  loadBalancerSourceRanges:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
  selector:
    app.kubernetes.io/name: ministack
  ports:
    - name: api
      port: 4566
      targetPort: emulator
{{- end }}
