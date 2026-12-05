apiVersion: batch/v1
kind: Job
metadata:
  name: {{ include "emuplane-bootstrap.jobName" . }}
  labels:
    app.kubernetes.io/name: bootstrap
    app.kubernetes.io/part-of: emuplane
  annotations:
    # Runs after MiniStack and before the control. The name carries a hash of the
    # values that shape it, so a new release's Job is a new object and runs again.
    argocd.argoproj.io/sync-wave: "1"
spec:
  backoffLimit: {{ .Values.job.backoffLimit }}
{{- if .Values.job.ttlSecondsAfterFinished }}
  ttlSecondsAfterFinished: {{ .Values.job.ttlSecondsAfterFinished }}
{{- end }}
  template:
    metadata:
      labels:
        app.kubernetes.io/name: bootstrap
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-bootstrap: "true"
    spec:
      restartPolicy: OnFailure
      automountServiceAccountToken: false
      serviceAccountName: {{ default "emuplane-bootstrap" .Values.serviceAccount.name }}
{{- with .Values.imagePullSecrets }}
      imagePullSecrets:
{{ toYaml . | indent 8 }}
{{- end }}
{{- if .Values.priorityClassName }}
      priorityClassName: {{ .Values.priorityClassName | quote }}
{{- end }}
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
{{- with (default (dig "appArmorProfile" "" (.Values.global | default dict)) .Values.appArmorProfile) }}
        appArmorProfile:
          type: {{ . }}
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
      initContainers:
        - name: wait-for-ministack
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          command:
            - python3
            - -c
            - |
              import sys, time, urllib.request
              url = "{{ include "emuplane-bootstrap.backendUrl" . }}/_ministack/health"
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
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
      containers:
        - name: bootstrap
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
          command: ["python", "/app/bootstrap/apply.py"]
          envFrom:
            - configMapRef:
                name: {{ default (printf "%s-config" .Release.Name) (include "emuplane-bootstrap.configMapName" .) }}
{{- with .Values.extraEnvFrom }}
{{ toYaml . | indent 12 }}
{{- end }}
{{- with .Values.extraEnv }}
          env:
{{ toYaml . | indent 12 }}
{{- end }}
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          resources:
{{ toYaml .Values.resources | indent 12 }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
