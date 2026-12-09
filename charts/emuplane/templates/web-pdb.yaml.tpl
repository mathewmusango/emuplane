{{- $v := .Values.web }}
{{- if $v.podDisruptionBudget.enabled }}
apiVersion: policy/v1
kind: PodDisruptionBudget
metadata:
  name: emuplane-web
  labels:
    app.kubernetes.io/name: web
    app.kubernetes.io/component: console
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
spec:
{{- if ne (toString $v.podDisruptionBudget.maxUnavailable) "" }}
  maxUnavailable: {{ $v.podDisruptionBudget.maxUnavailable }}
{{- else }}
  minAvailable: {{ $v.podDisruptionBudget.minAvailable }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: web
{{- end }}
