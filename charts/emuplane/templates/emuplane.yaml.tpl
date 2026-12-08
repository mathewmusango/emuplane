{{- $global := .Values.global | default dict }}
{{- if not (dig "microservices" "enabled" false $global) }}
apiVersion: apps/v1
kind: Deployment
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/name: emuplane
    app.kubernetes.io/part-of: emuplane
  annotations:
    argocd.argoproj.io/sync-wave: "2"
spec:
{{- if not .Values.emuplane.autoscaling.enabled }}
  replicas: {{ .Values.emuplane.replicaCount }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: emuplane
  template:
    metadata:
      labels:
        app.kubernetes.io/name: emuplane
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-gateway: "true"
        emuplane.io/role-console: "true"
{{- with .Values.emuplane.podAnnotations }}
      annotations:
{{ toYaml . | indent 8 }}
{{- end }}
    spec:
      automountServiceAccountToken: {{ .Values.emuplane.automountServiceAccountToken }}
      serviceAccountName: {{ default "emuplane" .Values.emuplane.serviceAccount.name }}
{{- $podSecurityContext := dict "runAsNonRoot" true "seccompProfile" (dict "type" "RuntimeDefault") }}
{{- $podSecurityContext = mergeOverwrite $podSecurityContext (default dict .Values.emuplane.podSecurityContext) }}
      securityContext:
{{ toYaml $podSecurityContext | indent 8 }}
{{- with (default (dig "appArmorProfile" "" (.Values.global | default dict)) .Values.emuplane.appArmorProfile) }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
      terminationGracePeriodSeconds: {{ .Values.emuplane.terminationGracePeriodSeconds }}
{{- if .Values.emuplane.priorityClassName }}
      priorityClassName: {{ .Values.emuplane.priorityClassName | quote }}
{{- end }}
{{- with .Values.emuplane.nodeSelector }}
      nodeSelector:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with .Values.emuplane.tolerations }}
      tolerations:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with .Values.emuplane.affinity }}
      affinity:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with .Values.emuplane.topologySpreadConstraints }}
      topologySpreadConstraints:
{{ toYaml . | indent 8 }}
{{- end }}
{{- $containerSecurityContext := dict "allowPrivilegeEscalation" false "readOnlyRootFilesystem" true "capabilities" (dict "drop" (list "ALL")) }}
{{- $containerSecurityContext = mergeOverwrite $containerSecurityContext (default dict .Values.emuplane.containerSecurityContext) }}
      initContainers:
        - name: wait-for-ministack
          image: "{{ .Values.emuplane.image.repository }}:{{ .Values.emuplane.image.tag }}"
          command:
            - python3
            - -c
            - |
              import sys, time, urllib.request
              url = "{{ include "emuplane.app.backendUrl" . }}/_ministack/health"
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
        - name: emuplane
          image: "{{ .Values.emuplane.image.repository }}:{{ .Values.emuplane.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.app.configMapName" . }}
            - secretRef:
                name: {{ include "emuplane.app.secretName" . }}
          env:
            - name: EP_STORE_URL
              value: {{ include "emuplane.app.backendUrl" . | quote }}
{{- $pwSecret := include "emuplane.mailPasswordSecret" . }}
{{- if $pwSecret }}
            - name: EP_MAIL_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: {{ $pwSecret }}
                  key: {{ include "emuplane.mailPasswordKey" . }}
{{- end }}
          ports:
            - name: console
              containerPort: 4570
            - name: gateway
              containerPort: 4571
          startupProbe:
            httpGet:
              path: /health
              port: console
            failureThreshold: 30
            periodSeconds: 2
          readinessProbe:
            httpGet:
              path: /health
              port: console
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /health
              port: console
            initialDelaySeconds: 20
            periodSeconds: 20
{{- if gt (int .Values.emuplane.preStopSleepSeconds) 0 }}
          lifecycle:
            preStop:
              exec:
                command: ["sleep", {{ .Values.emuplane.preStopSleepSeconds | quote }}]
{{- end }}
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
          resources:
{{ toYaml .Values.emuplane.resources | indent 12 }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
{{- end }}
