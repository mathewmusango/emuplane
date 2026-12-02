{{- if and .Values.enabled (ne .Values.controller "Deployment") }}
apiVersion: apps/v1
kind: StatefulSet
metadata:
  name: ministack
  labels:
    app.kubernetes.io/name: ministack
    app.kubernetes.io/part-of: emuplane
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
        app.kubernetes.io/name: ministack
        app.kubernetes.io/part-of: emuplane
    spec:
      automountServiceAccountToken: false
      # The `gateway` Service would inject GATEWAY_PORT=tcp://..., the emulator's own
      # listen-port variable; service links are not needed here.
      enableServiceLinks: false
      serviceAccountName: {{ default "ministack" .Values.serviceAccount.name }}
      securityContext:
        seccompProfile:
          type: RuntimeDefault
        appArmorProfile:
          type: RuntimeDefault
      containers:
        - name: ministack
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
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
{{- if .Values.podmanSocket.enabled }}
            - name: DOCKER_HOST
              value: unix:///var/run/docker.sock
{{- end }}
          ports:
            - name: emulator
              containerPort: 4566
          readinessProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
            initialDelaySeconds: 10
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /_ministack/health
              port: emulator
            initialDelaySeconds: 30
            periodSeconds: 20
          securityContext:
            allowPrivilegeEscalation: false
          resources:
{{ toYaml .Values.resources | indent 12 }}
          volumeMounts:
            - name: data
              mountPath: /var/lib/ministack
{{- if .Values.podmanSocket.enabled }}
            - name: podman
              mountPath: /var/run/docker.sock
{{- end }}
{{- if or .Values.persistence.existingClaim .Values.podmanSocket.enabled }}
      volumes:
{{- if .Values.persistence.existingClaim }}
        - name: data
          persistentVolumeClaim:
            claimName: {{ .Values.persistence.existingClaim }}
{{- end }}
{{- if .Values.podmanSocket.enabled }}
        - name: podman
          hostPath:
            path: {{ .Values.podmanSocket.path | quote }}
            type: Socket
{{- end }}
{{- end }}
{{- if not .Values.persistence.existingClaim }}
  volumeClaimTemplates:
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
{{- end }}
