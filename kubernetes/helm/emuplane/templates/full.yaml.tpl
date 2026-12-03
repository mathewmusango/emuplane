{{- if and .Values.full.enabled (not (dig "microservices" "enabled" false (.Values.global | default dict))) }}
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
  replicas: 1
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
    spec:
      automountServiceAccountToken: false
      serviceAccountName: {{ default "emuplane" .Values.full.serviceAccount.name }}
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
{{- with .Values.appArmorProfile }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
      initContainers:
        - name: wait-for-ministack
          image: "{{ .Values.full.image.repository }}:{{ .Values.full.image.tag }}"
          command:
            - python3
            - -c
            - |
              import time, urllib.request
              for _ in range(90):
                  try:
                      urllib.request.urlopen("{{ include "emuplane.full.backendUrl" . }}/_ministack/health", timeout=3)
                      break
                  except Exception:
                      time.sleep(2)
              else:
                  raise SystemExit(1)
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
      containers:
        - name: emuplane
          image: "{{ .Values.full.image.repository }}:{{ .Values.full.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ .Values.full.configMapName }}
            - secretRef:
                name: {{ .Values.full.secretName }}
          env:
            - name: EP_STORE_URL
              value: {{ include "emuplane.full.backendUrl" . | quote }}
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
          securityContext:
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
          resources:
{{ toYaml .Values.full.resources | indent 12 }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
{{- end }}
