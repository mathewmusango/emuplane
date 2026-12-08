apiVersion: apps/v1
kind: Deployment
metadata:
  name: emuplane-gateway
  labels:
    app.kubernetes.io/name: gateway
    app.kubernetes.io/part-of: emuplane
  annotations:
    argocd.argoproj.io/sync-wave: "2"
spec:
{{- if not .Values.autoscaling.enabled }}
  replicas: {{ .Values.replicaCount }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: gateway
  template:
    metadata:
      labels:
        app.kubernetes.io/name: gateway
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-gateway: "true"
{{- if or .Values.podAnnotations (not (include "emuplane-gateway.configMapName" .)) (not (include "emuplane-gateway.secretName" .)) }}
      annotations:
{{- with .Values.podAnnotations }}
{{ toYaml . | indent 8 }}
{{- end }}
{{- if not (include "emuplane-gateway.configMapName" .) }}
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml.tpl") . | sha256sum }}
{{- end }}
{{- if not (include "emuplane-gateway.secretName" .) }}
        checksum/secret: {{ include (print $.Template.BasePath "/secret.yaml.tpl") . | sha256sum }}
{{- end }}
{{- end }}
    spec:
      automountServiceAccountToken: {{ .Values.automountServiceAccountToken }}
      serviceAccountName: {{ default "emuplane-gateway" .Values.serviceAccount.name }}
{{- $podSecurityContext := dict "runAsNonRoot" true "seccompProfile" (dict "type" "RuntimeDefault") }}
{{- $podSecurityContext = mergeOverwrite $podSecurityContext (default dict .Values.podSecurityContext) }}
      securityContext:
{{ toYaml $podSecurityContext | indent 8 }}
{{- with (default (dig "appArmorProfile" "" (.Values.global | default dict)) .Values.appArmorProfile) }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
      terminationGracePeriodSeconds: {{ .Values.terminationGracePeriodSeconds }}
{{- if .Values.priorityClassName }}
      priorityClassName: {{ .Values.priorityClassName | quote }}
{{- end }}
{{- with .Values.nodeSelector }}
      nodeSelector:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with .Values.tolerations }}
      tolerations:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with .Values.affinity }}
      affinity:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with .Values.topologySpreadConstraints }}
      topologySpreadConstraints:
{{ toYaml . | indent 8 }}
{{- end }}
{{- $containerSecurityContext := dict "allowPrivilegeEscalation" false "readOnlyRootFilesystem" true "capabilities" (dict "drop" (list "ALL")) }}
{{- $containerSecurityContext = mergeOverwrite $containerSecurityContext (default dict .Values.containerSecurityContext) }}
      initContainers:
        - name: wait-for-ministack
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          command:
            - python3
            - -c
            - |
              import sys, time, urllib.request
              url = "{{ include "emuplane-gateway.backendUrl" . }}/_ministack/health"
              for attempt in range(1, 91):
                  try:
                      urllib.request.urlopen(url, timeout=3)
                      print(f"wait-for-ministack: {url} reachable", flush=True)
                      break
                  except Exception as error:
                      print(f"wait-for-ministack: attempt {attempt}: {error}", flush=True)
                      time.sleep(2)
              else:
                  print(f"wait-for-ministack: {url} unreachable", file=sys.stderr, flush=True)
                  raise SystemExit(1)
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
      containers:
        - name: gateway
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ default (printf "%s-config" .Release.Name) (include "emuplane-gateway.configMapName" .) }}
            - secretRef:
                name: {{ default (printf "%s-secrets" .Release.Name) (include "emuplane-gateway.secretName" .) }}
          env:
            - name: EP_STORE_URL
              value: {{ include "emuplane-gateway.backendUrl" . | quote }}
{{- $pwSecret := include "emuplane-gateway.mailPasswordSecret" . }}
{{- if $pwSecret }}
            - name: EP_MAIL_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: {{ $pwSecret }}
                  key: {{ include "emuplane-gateway.mailPasswordKey" . }}
{{- end }}
          ports:
            - name: gateway
              containerPort: 4571
          readinessProbe:
            tcpSocket:
              port: gateway
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:
            tcpSocket:
              port: gateway
            initialDelaySeconds: 20
            periodSeconds: 20
{{- if gt (int .Values.preStopSleepSeconds) 0 }}
          lifecycle:
            preStop:
              exec:
                command: ["sleep", {{ .Values.preStopSleepSeconds | quote }}]
{{- end }}
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
          resources:
{{ toYaml .Values.resources | indent 12 }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
