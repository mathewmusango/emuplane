{{- $v := .Values.bootstrap }}
{{- $tls := include "emuplane.backendTls" . | fromJson }}
apiVersion: batch/v1
kind: Job
metadata:
  name: {{ include "emuplane.bootstrap.jobName" . }}
  labels:
    app.kubernetes.io/name: bootstrap
    app.kubernetes.io/component: bootstrap
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
  annotations:
    # Runs after MiniStack and before the control. The name carries a hash of the
    # values that shape it, so a new release's Job is a new object and runs again.
    argocd.argoproj.io/sync-wave: "1"
spec:
  backoffLimit: {{ $v.job.backoffLimit }}
{{- if $v.job.ttlSecondsAfterFinished }}
  ttlSecondsAfterFinished: {{ $v.job.ttlSecondsAfterFinished }}
{{- end }}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: bootstrap
        app.kubernetes.io/component: bootstrap
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-bootstrap: "true"
        {{- with mergeOverwrite (dict) (dig "podLabels" (dict) ($.Values.global | default dict)) (dig "podLabels" (dict) $v) }}
        {{ toYaml . | nindent 8 }}
        {{- end }}
        {{- include "emuplane.commonLabels" $ | nindent 8 }}
{{- with $v.podAnnotations }}
      annotations:
{{ toYaml . | indent 8 }}
{{- end }}
    spec:
      restartPolicy: OnFailure
      automountServiceAccountToken: {{ $v.automountServiceAccountToken }}
      serviceAccountName: {{ default "emuplane-bootstrap" $v.serviceAccount.name }}
{{- with $.Values.global.imagePullSecrets }}
      imagePullSecrets:
{{ toYaml . | indent 8 }}
{{- end }}
{{- if $v.priorityClassName }}
      priorityClassName: {{ $v.priorityClassName | quote }}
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
          imagePullPolicy: {{ $v.image.pullPolicy }}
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
      containers:
        - name: bootstrap
          image: "{{ include "emuplane.imageRef" $v.image }}"{{- if $v.image.digest }} # {{ $v.image.tag }}{{ end }}
          imagePullPolicy: {{ $v.image.pullPolicy }}
          command: ["python", "/app/bootstrap/apply.py"]
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.configMapName" . }}
{{- with $v.extraEnvFrom }}
{{ toYaml . | indent 12 }}
{{- end }}
{{- with $v.extraEnv }}
          env:
{{ toYaml . | indent 12 }}
{{- end }}
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
          resources:
{{ toYaml $v.resources | indent 12 }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
{{- with $v.extraVolumeMounts }}
{{ toYaml . | indent 12 }}
{{- end }}
      volumes:
        - name: tmp
          emptyDir: {}
{{- with $v.extraVolumes }}
{{ toYaml . | indent 8 }}
{{- end }}
