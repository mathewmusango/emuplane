{{- $v := .Values.web }}
apiVersion: apps/v1
kind: Deployment
metadata:
  name: emuplane-web
  labels:
    app.kubernetes.io/name: web
    app.kubernetes.io/component: console
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
  annotations:
    argocd.argoproj.io/sync-wave: "2"
spec:
{{- if not $v.autoscaling.enabled }}
  replicas: {{ $v.replicaCount }}
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: web
  template:
    metadata:
      labels:
        app.kubernetes.io/name: web
        app.kubernetes.io/component: console
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-console: "true"
        {{- with mergeOverwrite (dict) (dig "podLabels" (dict) ($.Values.global | default dict)) (dig "podLabels" (dict) $v) }}
        {{ toYaml . | nindent 8 }}
        {{- end }}
        {{- include "emuplane.commonLabels" $ | nindent 8 }}
      annotations:
        checksum/config: {{ include (print $.Template.BasePath "/shared.yaml.tpl") . | sha256sum }}
{{- with $v.podAnnotations }}
{{ toYaml . | indent 8 }}
{{- end }}
    spec:
      automountServiceAccountToken: {{ $v.automountServiceAccountToken }}
      serviceAccountName: {{ default "emuplane-web" $v.serviceAccount.name }}
{{- with $.Values.global.imagePullSecrets }}
      imagePullSecrets:
{{ toYaml . | indent 8 }}
{{- end }}
{{- $podSecurityContext := dict "runAsNonRoot" true "seccompProfile" (dict "type" "RuntimeDefault") }}
{{- $podSecurityContext = mergeOverwrite $podSecurityContext (default dict $v.podSecurityContext) }}
      securityContext:
{{ toYaml $podSecurityContext | indent 8 }}
{{- with (dig "appArmorProfile" "" ($.Values.global | default dict)) }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
      terminationGracePeriodSeconds: {{ $v.terminationGracePeriodSeconds }}
{{- if $v.priorityClassName }}
      priorityClassName: {{ $v.priorityClassName | quote }}
{{- end }}
{{- with $v.nodeSelector }}
      nodeSelector:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with $v.tolerations }}
      tolerations:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with $v.affinity }}
      affinity:
{{ toYaml . | indent 8 }}
{{- end }}
{{- with $v.topologySpreadConstraints }}
      topologySpreadConstraints:
{{ toYaml . | indent 8 }}
{{- end }}
{{- $containerSecurityContext := dict "allowPrivilegeEscalation" false "readOnlyRootFilesystem" true "capabilities" (dict "drop" (list "ALL")) }}
{{- $containerSecurityContext = mergeOverwrite $containerSecurityContext (default dict $v.containerSecurityContext) }}
      initContainers:
        - name: wait-for-gateway
          image: "{{ $v.image.repository }}:{{ $v.image.tag }}"
          command:
            - python3
            - -c
            - |
              import sys, time, socket
              for attempt in range(1, 91):
                  try:
                      socket.create_connection(("emuplane-gateway", 4571), timeout=3).close()
                      print("wait-for-gateway: gateway:4571 reachable", flush=True)
                      break
                  except OSError as error:
                      print(f"wait-for-gateway: attempt {attempt}: {error}", flush=True)
                      time.sleep(2)
              else:
                  print("wait-for-gateway: gateway:4571 unreachable", file=sys.stderr, flush=True)
                  raise SystemExit(1)
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
      containers:
        - name: web
          image: "{{ $v.image.repository }}:{{ $v.image.tag }}"
{{- $mailSecret := include "emuplane.mailSecretName" . }}
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.configMapName" . }}
            - secretRef:
                name: {{ include "emuplane.secretName" . }}
{{- if $mailSecret }}
            - secretRef:
                name: {{ $mailSecret }}
{{- end }}
{{- with $v.extraEnvFrom }}
{{ toYaml . | indent 12 }}
{{- end }}
          env:
            - name: EP_CLIENT_URL
              value: {{ include "emuplane.web.clientUrl" . | quote }}
            - name: EP_BACKEND_URL
              value: ""
            - name: EP_STORE_URL
              value: ""
{{- $pwSecret := include "emuplane.mailPasswordSecret" . }}
{{- if and $pwSecret (not $mailSecret) }}
            - name: EP_MAIL_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: {{ $pwSecret }}
                  key: {{ include "emuplane.mailPasswordKey" . }}
{{- end }}
{{- with $v.extraEnv }}
{{ toYaml . | indent 12 }}
{{- end }}
          ports:
            - name: web
              containerPort: 4570
          startupProbe:
            httpGet:
              path: /readyz
              port: web
            failureThreshold: 90
            periodSeconds: 2
            timeoutSeconds: 5
          readinessProbe:
            httpGet:
              path: /readyz
              port: web
            initialDelaySeconds: 5
            periodSeconds: 10
            timeoutSeconds: 5
          livenessProbe:
            httpGet:
              path: /health
              port: web
            initialDelaySeconds: 20
            periodSeconds: 20
{{- if gt (int $v.preStopSleepSeconds) 0 }}
          lifecycle:
            preStop:
              exec:
                command: ["sleep", {{ $v.preStopSleepSeconds | quote }}]
{{- end }}
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
          resources:
{{ toYaml $v.resources | indent 12 }}
{{- $autoSecret := include "emuplane.token.autoSecret" . }}
{{- $apiAuto := eq (include "emuplane.token.auto" (dict "root" . "name" "api")) "true" }}
{{- $controlAuto := eq (include "emuplane.token.auto" (dict "root" . "name" "control")) "true" }}
{{- $apiSecret := dig "tokens" "api" "tokenSecret" "" ($.Values.global | default dict) }}
{{- $controlSecret := dig "tokens" "control" "tokenSecret" "" ($.Values.global | default dict) }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
{{- if and $autoSecret (or $apiAuto $controlAuto) }}
            - name: tokens-auto
              mountPath: {{ include "emuplane.token.autoMount" . }}
              readOnly: true
{{- end }}
{{- if $apiSecret }}
            - name: tokens-api
              mountPath: {{ include "emuplane.token.apiMount" . }}
              readOnly: true
{{- end }}
{{- if $controlSecret }}
            - name: tokens-control
              mountPath: {{ include "emuplane.token.controlMount" . }}
              readOnly: true
{{- end }}
      volumes:
        - name: tmp
          emptyDir: {}
{{- if and $autoSecret (or $apiAuto $controlAuto) }}
        - name: tokens-auto
          secret:
            secretName: {{ $autoSecret }}
{{- end }}
{{- if $apiSecret }}
        - name: tokens-api
          secret:
            secretName: {{ $apiSecret }}
{{- end }}
{{- if $controlSecret }}
        - name: tokens-control
          secret:
            secretName: {{ $controlSecret }}
{{- end }}
