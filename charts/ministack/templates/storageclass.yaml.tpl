{{- $v := .Values.ministack | default dict }}
{{- $p := $v.persistence | default dict }}
{{- if $p.createStorageClass }}
apiVersion: storage.k8s.io/v1
kind: StorageClass
metadata:
  name: {{ include "ministack.storageClass" . }}
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
  annotations:
    # Keep the class across a helm uninstall so a retained PV is still describable.
    helm.sh/resource-policy: keep
provisioner: {{ $p.storageClassProvisioner | default "rancher.io/local-path" | quote }}
reclaimPolicy: {{ $p.reclaimPolicy | default "Retain" | quote }}
volumeBindingMode: WaitForFirstConsumer
{{- end }}
