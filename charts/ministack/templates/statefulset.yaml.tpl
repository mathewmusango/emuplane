{{- $v := .Values.ministack | default dict }}
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: ministack
  labels:
    {{- include "ministack.labels" . | nindent 4 }}
spec:
  serviceName: ministack
  replicas: 1
  podManagementPolicy: OrderedReady
  # The PVC half of keeping data: a deleted/scaled-down StatefulSet leaves its claims.
  persistentVolumeClaimRetentionPolicy:
    whenDeleted: {{ dig "retentionPolicy" "whenDeleted" "Retain" ($v.persistence | default dict) | quote }}
    whenScaled: {{ dig "retentionPolicy" "whenScaled" "Retain" ($v.persistence | default dict) | quote }}
  selector:
    matchLabels:
      app.kubernetes.io/name: ministack
  template:
    metadata:
      labels:
        {{- include "ministack.labels" . | nindent 8 }}
        emuplane.io/role-emulator: "true"
{{- if $v.dind.enabled }}
        emuplane.io/dind: "true"
{{- end }}
{{- with $v.podLabels }}
{{ toYaml . | nindent 8 }}
{{- end }}
    spec:
      automountServiceAccountToken: false
      # The `gateway` Service would inject GATEWAY_PORT=tcp://..., the emulator's own
      # listen-port variable; service links are not needed here.
      enableServiceLinks: false
      serviceAccountName: {{ default "ministack" $v.serviceAccount.name }}
      terminationGracePeriodSeconds: {{ $v.terminationGracePeriodSeconds }}
{{- with $v.imagePullSecrets }}
      imagePullSecrets:
{{ toYaml . | indent 8 }}
{{- end }}
{{- if $v.priorityClassName }}
      priorityClassName: {{ $v.priorityClassName | quote }}
{{- end }}
{{- $podSecurityContext := dict "seccompProfile" (dict "type" "RuntimeDefault") }}
{{- $podSecurityContext = mergeOverwrite $podSecurityContext (default dict $v.podSecurityContext) }}
      securityContext:
{{ toYaml $podSecurityContext | indent 8 }}
{{- with $v.appArmorProfile }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
{{- /* A privileged dind container cannot run in a user namespace. */}}
{{- if and (hasKey $v "hostUsers") (not $v.hostUsers) (not $v.dind.enabled) }}
      hostUsers: false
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
      containers:
        - name: ministack
          image: "{{ include "ministack.imageRef" $v.image }}"{{- if $v.image.digest }} # {{ $v.image.tag }}{{ end }}
          imagePullPolicy: {{ $v.image.pullPolicy }}
{{- with $v.extraEnvFrom }}
          envFrom:
{{ toYaml . | indent 12 }}
{{- end }}
          env:
            - name: GATEWAY_PORT
              value: "4566"
            - name: AUTH
              value: {{ ternary "true" "false" $v.auth.enabled | quote }}
            - name: LOG_LEVEL
              value: {{ default "INFO" $v.logLevel | quote }}
{{- $persist := $v.persist | default dict }}
{{- $pOn := dig "enabled" true $persist }}
            - name: PERSIST_STATE
              value: {{ ternary "1" "0" (and $pOn (dig "state" "enabled" true $persist)) | quote }}
            - name: STATE_DIR
              value: {{ dig "state" "dir" "/var/lib/ministack/state" $persist | quote }}
            - name: S3_PERSIST
              value: {{ ternary "1" "0" (and $pOn (dig "s3" "enabled" true $persist)) | quote }}
            - name: S3_DATA_DIR
              value: {{ dig "s3" "dir" "/var/lib/ministack/s3" $persist | quote }}
            # Container-backed services keep their named volumes; without these the
            # reaper removes them (RDS/Postgres, DocumentDB, DSQL, MWAA).
            - name: RDS_PERSIST
              value: {{ ternary "1" "0" (and $pOn (dig "rds" "enabled" true $persist)) | quote }}
            - name: DOCDB_PERSIST
              value: {{ ternary "1" "0" (and $pOn (dig "documentdb" "enabled" true $persist)) | quote }}
            - name: DSQL_PERSIST
              value: {{ ternary "1" "0" (and $pOn (dig "dsql" "enabled" true $persist)) | quote }}
            - name: MWAA_PERSIST
              value: {{ ternary "1" "0" (and $pOn (dig "mwaa" "enabled" true $persist)) | quote }}
            - name: TZ
              value: {{ $v.timezone | quote }}
            - name: PYTHONDONTWRITEBYTECODE
              value: "1"
{{- if $v.ssl.enabled }}
            - name: USE_SSL
              value: "1"
{{- if $v.ssl.secretName }}
            - name: MINISTACK_SSL_CERT
              value: /etc/ministack/tls/tls.crt
            - name: MINISTACK_SSL_KEY
              value: /etc/ministack/tls/tls.key
{{- end }}
{{- end }}
{{- $exposure := .Values.exposure | default dict }}
{{- if and (ne (dig "type" "none" $exposure) "none") (dig "host" "" $exposure) }}
            - name: MINISTACK_HOST
              value: {{ dig "host" "" $exposure | quote }}
{{- else }}
            - name: MINISTACK_HOST
              value: {{ printf "ministack.%s.svc.cluster.local" .Release.Namespace | quote }}
{{- end }}
{{- if $v.dind.enabled }}
            - name: DOCKER_HOST
              value: unix:///var/run/docker.sock
{{- end }}
{{- with $v.extraEnv }}
{{ toYaml . | indent 12 }}
{{- end }}
          ports:
            - name: emulator
              containerPort: 4566
          startupProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
              scheme: {{ ternary "HTTPS" "HTTP" $v.ssl.enabled }}
            failureThreshold: 60
            periodSeconds: 2
            timeoutSeconds: 5
          readinessProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
              scheme: {{ ternary "HTTPS" "HTTP" $v.ssl.enabled }}
            initialDelaySeconds: 10
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
              scheme: {{ ternary "HTTPS" "HTTP" $v.ssl.enabled }}
            initialDelaySeconds: 30
            periodSeconds: 20
{{- $containerSecurityContext := dict "allowPrivilegeEscalation" false }}
{{- $containerSecurityContext = mergeOverwrite $containerSecurityContext (default dict $v.containerSecurityContext) }}
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
          resources:
{{ toYaml $v.resources | indent 12 }}
          volumeMounts:
            - name: data
              mountPath: /var/lib/ministack
            - name: tmp
              mountPath: /tmp
{{- if and $v.ssl.enabled $v.ssl.secretName }}
            - name: tls
              mountPath: /etc/ministack/tls
              readOnly: true
{{- end }}
{{- if $v.dind.enabled }}
            - name: docker-sock
              mountPath: /var/run
{{- end }}
{{- with $v.extraVolumeMounts }}
{{ toYaml . | indent 12 }}
{{- end }}
{{- if $v.dind.enabled }}
        - name: dind
          image: "{{ include "ministack.imageRef" $v.dind.image }}"{{- if $v.dind.image.digest }} # {{ $v.dind.image.tag }}{{ end }}
          # `docker-init` reaps the nested shims; the shell clears a stale pid left in the
          # shared /var/run after a restart, and skips the entrypoint's TCP 2375 listener.
          command: ["docker-init"]
          args:
            - --
            - sh
            - -c
            - 'rm -f /var/run/docker.pid /var/run/docker/containerd/containerd.pid; exec dockerd "$@"'
            - sh
            - --host=unix:///var/run/docker.sock
{{- if $v.dind.storageDriver }}
            - --storage-driver={{ $v.dind.storageDriver }}
{{- end }}
          securityContext:
            privileged: true
          resources:
{{ toYaml $v.dind.resources | indent 12 }}
          volumeMounts:
            - name: docker-sock
              mountPath: /var/run
{{- if $v.dind.persistence.enabled }}
            - name: dind-data
              mountPath: /var/lib/docker
{{- end }}
{{- end }}
      volumes:
        - name: tmp
          emptyDir: {}
{{- if $v.persistence.existingClaim }}
        - name: data
          persistentVolumeClaim:
            claimName: {{ $v.persistence.existingClaim }}
{{- end }}
{{- if and $v.ssl.enabled $v.ssl.secretName }}
        - name: tls
          secret:
            secretName: {{ $v.ssl.secretName }}
{{- end }}
{{- if $v.dind.enabled }}
        - name: docker-sock
          emptyDir: {}
{{- if and $v.dind.enabled $v.dind.persistence.enabled $v.dind.persistence.existingClaim }}
        - name: dind-data
          persistentVolumeClaim:
            claimName: {{ $v.dind.persistence.existingClaim }}
{{- end }}
{{- end }}
{{- with $v.extraVolumes }}
{{ toYaml . | indent 8 }}
{{- end }}
{{- if or (not $v.persistence.existingClaim) (and $v.dind.enabled $v.dind.persistence.enabled (not $v.dind.persistence.existingClaim)) }}
  volumeClaimTemplates:
{{- if not $v.persistence.existingClaim }}
    - metadata:
        name: data
      spec:
        accessModes:
          - ReadWriteOnce
        resources:
          requests:
            storage: {{ $v.persistence.size }}
{{- with (include "ministack.storageClass" .) }}
        storageClassName: {{ . | quote }}
{{- end }}
{{- end }}
{{- if and $v.dind.enabled $v.dind.persistence.enabled (not $v.dind.persistence.existingClaim) }}
    - metadata:
        name: dind-data
      spec:
        accessModes:
          - ReadWriteOnce
        resources:
          requests:
            storage: {{ $v.dind.persistence.size }}
{{- $dindClass := $v.dind.persistence.storageClass | default (include "ministack.storageClass" .) }}
{{- with $dindClass }}
        storageClassName: {{ . | quote }}
{{- end }}
{{- end }}
{{- end }}
