{{- $v := .Values.web }}
{{- $type := default "ClusterIP" $v.service.type }}
{{- if eq $.Values.exposure.type "loadBalancer" }}{{ $type = "LoadBalancer" }}{{ end }}
apiVersion: v1
kind: Service
metadata:
  name: emuplane-web
  labels:
    app.kubernetes.io/name: web
    app.kubernetes.io/component: console
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
{{- with $v.service.annotations }}
  annotations:
{{ toYaml . | indent 4 }}
{{- end }}
spec:
  type: {{ $type }}
{{- if eq $type "LoadBalancer" }}
{{- with $v.service.externalTrafficPolicy }}
  externalTrafficPolicy: {{ . }}
{{- end }}
{{- with $v.service.loadBalancerIP }}
  loadBalancerIP: {{ . | quote }}
{{- end }}
{{- with $v.service.loadBalancerSourceRanges }}
  loadBalancerSourceRanges:
{{ toYaml . | indent 4 }}
{{- end }}
{{- end }}
  selector:
    app.kubernetes.io/name: web
  ports:
    - name: web
      port: 4570
      targetPort: web
