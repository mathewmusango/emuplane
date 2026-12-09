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
  selector:
    matchLabels:
      app.kubernetes.io/name: ministack
  template:
    metadata:
      labels:
        {{- include "ministack.labels" . | nindent 8 }}
        emuplane.io/role-emulator: "true"
{{- if .Values.dind.enabled }}
        emuplane.io/dind: "true"
{{- end }}
    spec:
      automountServiceAccountToken: false
      # The `gateway` Service would inject GATEWAY_PORT=tcp://..., the emulator's own
      # listen-port variable; service links are not needed here.
      enableServiceLinks: false
      serviceAccountName: {{ default "ministack" .Values.serviceAccount.name }}
      terminationGracePeriodSeconds: {{ .Values.terminationGracePeriodSeconds }}
{{- with .Values.imagePullSecrets }}
      imagePullSecrets:
{{ toYaml . | indent 8 }}
{{- end }}
{{- if .Values.priorityClassName }}
      priorityClassName: {{ .Values.priorityClassName | quote }}
{{- end }}
      securityContext:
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
      containers:
        - name: ministack
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          imagePullPolicy: {{ .Values.image.pullPolicy }}
{{- with .Values.extraEnvFrom }}
          envFrom:
{{ toYaml . | indent 12 }}
{{- end }}
          env:
            - name: GATEWAY_PORT
              value: "4566"
            - name: AUTH
              value: "true"
            - name: PERSIST_STATE
              value: "1"
            - name: STATE_DIR
              value: /var/lib/ministack/state
            - name: S3_PERSIST
              value: "1"
            - name: S3_DATA_DIR
              value: /var/lib/ministack/s3
            - name: TZ
              value: {{ .Values.timezone | quote }}
{{- if .Values.ssl.enabled }}
            - name: USE_SSL
              value: "1"
{{- if .Values.ssl.secretName }}
            - name: MINISTACK_SSL_CERT
              value: /etc/ministack/tls/tls.crt
            - name: MINISTACK_SSL_KEY
              value: /etc/ministack/tls/tls.key
{{- end }}
{{- end }}
{{- if .Values.host }}
            - name: MINISTACK_HOST
              value: {{ .Values.host | quote }}
{{- else }}
            - name: MINISTACK_HOST
              value: {{ printf "ministack.%s.svc.cluster.local" .Release.Namespace | quote }}
{{- end }}
{{- if .Values.dind.enabled }}
            - name: DOCKER_HOST
              value: unix:///var/run/docker.sock
{{- end }}
{{- with .Values.extraEnv }}
{{ toYaml . | indent 12 }}
{{- end }}
          ports:
            - name: emulator
              containerPort: 4566
          readinessProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
              scheme: {{ ternary "HTTPS" "HTTP" .Values.ssl.enabled }}
            initialDelaySeconds: 10
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
              scheme: {{ ternary "HTTPS" "HTTP" .Values.ssl.enabled }}
            initialDelaySeconds: 30
            periodSeconds: 20
          securityContext:
            allowPrivilegeEscalation: false
          resources:
{{ toYaml .Values.resources | indent 12 }}
          volumeMounts:
            - name: data
              mountPath: /var/lib/ministack
{{- if and .Values.ssl.enabled .Values.ssl.secretName }}
            - name: tls
              mountPath: /etc/ministack/tls
              readOnly: true
{{- end }}
{{- if .Values.dind.enabled }}
            - name: docker-sock
              mountPath: /var/run
{{- end }}
{{- if .Values.dind.enabled }}
        - name: dind
          image: "{{ .Values.dind.image.repository }}:{{ .Values.dind.image.tag }}"
          # `docker-init` reaps the nested shims, and running dockerd directly skips
          # the image entrypoint's unauthenticated TCP 2375 listener: a headless
          # Service makes every pod port reachable, so the unix socket is the only
          # listener this pod should have.
          command: ["docker-init"]
          args:
            - --
            - dockerd
            - --host=unix:///var/run/docker.sock
{{- if .Values.dind.storageDriver }}
            - --storage-driver={{ .Values.dind.storageDriver }}
{{- end }}
          securityContext:
            privileged: true
          resources:
{{ toYaml .Values.dind.resources | indent 12 }}
          volumeMounts:
            - name: docker-sock
              mountPath: /var/run
{{- if .Values.dind.persistence.enabled }}
            - name: dind-data
              mountPath: /var/lib/docker
{{- end }}
{{- end }}
{{- if or .Values.persistence.existingClaim .Values.dind.enabled (and .Values.ssl.enabled .Values.ssl.secretName) }}
      volumes:
{{- if .Values.persistence.existingClaim }}
        - name: data
          persistentVolumeClaim:
            claimName: {{ .Values.persistence.existingClaim }}
{{- end }}
{{- if and .Values.ssl.enabled .Values.ssl.secretName }}
        - name: tls
          secret:
            secretName: {{ .Values.ssl.secretName }}
{{- end }}
{{- if .Values.dind.enabled }}
        - name: docker-sock
          emptyDir: {}
{{- if and .Values.dind.persistence.enabled .Values.dind.persistence.existingClaim }}
        - name: dind-data
          persistentVolumeClaim:
            claimName: {{ .Values.dind.persistence.existingClaim }}
{{- end }}
{{- end }}
{{- end }}
{{- if or (not .Values.persistence.existingClaim) (and .Values.dind.enabled .Values.dind.persistence.enabled (not .Values.dind.persistence.existingClaim)) }}
  volumeClaimTemplates:
{{- if not .Values.persistence.existingClaim }}
    - metadata:
        name: data
      spec:
        accessModes:
          - ReadWriteOnce
        resources:
          requests:
            storage: {{ .Values.persistence.size }}
{{- if .Values.persistence.storageClass }}
        storageClassName: {{ .Values.persistence.storageClass }}
{{- end }}
{{- end }}
{{- if and .Values.dind.enabled .Values.dind.persistence.enabled (not .Values.dind.persistence.existingClaim) }}
    - metadata:
        name: dind-data
      spec:
        accessModes:
          - ReadWriteOnce
        resources:
          requests:
            storage: {{ .Values.dind.persistence.size }}
{{- if .Values.dind.persistence.storageClass }}
        storageClassName: {{ .Values.dind.persistence.storageClass }}
{{- end }}
{{- end }}
{{- end }}
