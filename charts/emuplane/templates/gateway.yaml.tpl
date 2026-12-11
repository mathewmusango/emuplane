{{- $v := .Values.gateway }}
apiVersion: apps/v1
kind: Deployment
metadata:
  name: emuplane-gateway
  labels:
    app.kubernetes.io/name: gateway
    app.kubernetes.io/component: gateway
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
      app.kubernetes.io/name: gateway
  template:
    metadata:
      labels:
        app.kubernetes.io/name: gateway
        app.kubernetes.io/component: gateway
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-gateway: "true"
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
      serviceAccountName: {{ default "emuplane-gateway" $v.serviceAccount.name }}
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
        - name: wait-for-ministack
          image: "{{ $v.image.repository }}:{{ $v.image.tag }}"
          command:
            - python3
            - -c
            - |
              import ssl, sys, time, urllib.request
              url = "{{ include "emuplane.backendUrl" . }}/_ministack/health"
              ctx = None
              if url.startswith("https") and not {{ ternary "True" "False" (dig "backend" "ssl" "verify" false (.Values.global | default dict)) }}:
                  ctx = ssl.create_default_context()
                  ctx.check_hostname = False
                  ctx.verify_mode = ssl.CERT_NONE
              for attempt in range(1, 91):
                  try:
                      urllib.request.urlopen(url, timeout=3, context=ctx)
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
        - name: wait-for-store
          image: "{{ $v.image.repository }}:{{ $v.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.configMapName" . }}
            - secretRef:
                name: {{ include "emuplane.secretName" . }}
          command:
            - python3
            - -c
            - |
              import sys, time
              sys.path.insert(0, "/app")
              from core.store import Store
              for attempt in range(1, 91):
                  try:
                      Store().verify_tables()
                      print("wait-for-store: tables provisioned", flush=True)
                      break
                  except Exception as error:
                      print(f"wait-for-store: attempt {attempt}: {error}", flush=True)
                      time.sleep(2)
              else:
                  print("wait-for-store: tables still missing", file=sys.stderr, flush=True)
                  raise SystemExit(1)
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
      containers:
        - name: gateway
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
{{- $pwSecret := include "emuplane.mailPasswordSecret" . }}
{{- if or (and $pwSecret (not $mailSecret)) $v.extraEnv }}
          env:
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
{{- $controlAuto := eq (include "emuplane.token.auto" (dict "root" . "name" "control")) "true" }}
{{- $controlSecret := dig "tokens" "control" "tokenSecret" "" ($.Values.global | default dict) }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
{{- if and $autoSecret $controlAuto }}
            - name: tokens-auto
              mountPath: {{ include "emuplane.token.autoMount" . }}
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
{{- if and $autoSecret $controlAuto }}
        - name: tokens-auto
          secret:
            secretName: {{ $autoSecret }}
{{- end }}
{{- if $controlSecret }}
        - name: tokens-control
          secret:
            secretName: {{ $controlSecret }}
{{- end }}
