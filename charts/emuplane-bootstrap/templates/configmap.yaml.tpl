{{- if not (include "emuplane-bootstrap.configMapName" .) }}
apiVersion: v1
kind: ConfigMap
metadata:
  name: {{ printf "%s-config" .Release.Name }}
  labels:
    app.kubernetes.io/part-of: emuplane
data:
  EP_BACKEND_URL: {{ include "emuplane-bootstrap.backendUrl" . | quote }}
  EP_STORE_ACCOUNT: {{ .Values.store.account | quote }}
  EP_STORE_REGION: {{ .Values.store.region | quote }}
  TZ: {{ .Values.timezone | quote }}
{{- end }}
