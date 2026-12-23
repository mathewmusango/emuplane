{{- $v := .Values.gateway }}
{{- $tls := include "emuplane.backendTls" . | fromJson }}
{{- $autoscaling := include "emuplane.autoscaling" (dict "root" . "workload" $v) | fromJson }}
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
{{- if not $autoscaling.enabled }}
  replicas: {{ $v.replicaCount }}
{{- end }}
{{- with $v.strategy }}
  strategy:
{{ toYaml . | indent 4 }}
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
{{- $annotations := dict }}
{{- $monitoring := include "emuplane.monitoring" $ | fromJson }}
{{- if eq (dig "metrics" "pull" "method" "" $monitoring) "annotations" }}
{{- $annotations = mergeOverwrite $annotations (dict "prometheus.io/scrape" "true" "prometheus.io/path" "/metrics" "prometheus.io/port" "4571") }}
{{- end }}
{{- $annotations = mergeOverwrite $annotations (deepCopy (default dict $v.podAnnotations)) }}
{{- $_ := set $annotations "checksum/config" (include (print $.Template.BasePath "/shared.yaml.tpl") . | sha256sum) }}
      annotations:
{{ toYaml $annotations | indent 8 }}
    spec:
      automountServiceAccountToken: {{ $v.automountServiceAccountToken }}
      serviceAccountName: {{ default "emuplane-gateway" $v.serviceAccount.name }}
{{- with $.Values.global.imagePullSecrets }}
      imagePullSecrets:
{{ toYaml . | indent 8 }}
{{- end }}
{{- $podSecurityContext := dict "runAsNonRoot" true "runAsUser" 10001 "runAsGroup" 10001 "seccompProfile" (dict "type" "RuntimeDefault") }}
{{- $podSecurityContext = mergeOverwrite $podSecurityContext (default dict $v.podSecurityContext) }}
      securityContext:
{{ toYaml $podSecurityContext | indent 8 }}
{{- with (dig "appArmorProfile" "" ($.Values.global | default dict)) }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
{{- if hasKey ($.Values.global | default dict) "hostUsers" }}
{{- if not $.Values.global.hostUsers }}
      hostUsers: false
{{- end }}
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
          image: "{{ include "emuplane.imageRef" $v.image }}"{{- if $v.image.digest }} # {{ $v.image.tag }}{{ end }}
          command:
            - python3
            - -c
            - |
              import ssl, sys, time, urllib.request
              url = "{{ include "emuplane.backendUrl" . }}/_ministack/health"
              ctx = None
              if url.startswith("https") and not {{ ternary "True" "False" (not $tls.insecure) }}:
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
          image: "{{ include "emuplane.imageRef" $v.image }}"{{- if $v.image.digest }} # {{ $v.image.tag }}{{ end }}
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.configMapName" . }}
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
          image: "{{ include "emuplane.imageRef" $v.image }}"{{- if $v.image.digest }} # {{ $v.image.tag }}{{ end }}
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.configMapName" . }}
{{- with $v.extraEnvFrom }}
{{ toYaml . | indent 12 }}
{{- end }}
          env:
            - name: EP_CONTROL_TOKEN_FILE
              value: {{ include "emuplane.token.file" (dict "root" . "name" "control") | quote }}
{{- with include "emuplane.mailFileEnv" . }}
{{ . | nindent 12 }}
{{- end }}
{{- with include "emuplane.metricsFileEnv" . }}
{{ . | nindent 12 }}
{{- end }}
{{- with include "emuplane.monitoringHeadersEnv" . }}
{{ . | nindent 12 }}
{{- end }}
{{- if eq (include "emuplane.workload.debug" (dict "root" $ "workload" $v)) "true" }}
            - name: EP_DEBUG
              value: "true"
            - name: EP_LOG_LEVEL
              value: "debug"
{{- end }}
{{- if ne (include "emuplane.workload.logStdout" (dict "root" $ "workload" $v)) "true" }}
            - name: EP_LOG_STDOUT
              value: "off"
{{- end }}
{{- with $v.extraEnv }}
{{ toYaml . | indent 12 }}
{{- end }}
          ports:
            - name: gateway
              containerPort: 4571
          startupProbe:
            tcpSocket:
              port: gateway
            failureThreshold: 30
            periodSeconds: 2
            timeoutSeconds: 5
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
{{- $controlSecret := include "emuplane.token.secretName" (dict "root" . "name" "control") }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
{{- with include "emuplane.mailVolumeMount" . }}
{{ . | nindent 12 }}
{{- end }}
{{- with include "emuplane.metricsVolumeMount" . }}
{{ . | nindent 12 }}
{{- end }}
{{- with $v.extraVolumeMounts }}
{{ toYaml . | indent 12 }}
{{- end }}
            - name: tokens-control
              mountPath: {{ include "emuplane.token.controlMount" . }}
              readOnly: true
      volumes:
        - name: tmp
          emptyDir: {}
{{- with include "emuplane.mailVolume" . }}
{{ . | nindent 8 }}
{{- end }}
{{- with include "emuplane.metricsVolume" . }}
{{ . | nindent 8 }}
{{- end }}
{{- with $v.extraVolumes }}
{{ toYaml . | indent 8 }}
{{- end }}
        - name: tokens-control
          secret:
            secretName: {{ $controlSecret }}
