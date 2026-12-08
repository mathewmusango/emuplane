{{- if not (dig "microservices" "enabled" false (.Values.global | default dict)) }}
{{- $type := default "ClusterIP" .Values.emuplane.service.type }}
{{- if eq .Values.exposure.type "loadBalancer" }}
{{- $type = "LoadBalancer" }}
{{- end }}
apiVersion: v1
kind: Service
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
{{- with .Values.emuplane.service.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
  type: {{ $type }}
{{- if eq $type "LoadBalancer" }}
{{- with .Values.emuplane.service.externalTrafficPolicy }}
  externalTrafficPolicy: {{ . }}
{{- end }}
{{- with .Values.emuplane.service.loadBalancerIP }}
  loadBalancerIP: {{ . | quote }}
{{- end }}
{{- with .Values.emuplane.service.loadBalancerSourceRanges }}
  loadBalancerSourceRanges:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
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
