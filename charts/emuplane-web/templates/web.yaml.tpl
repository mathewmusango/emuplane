apiVersion: apps/v1
kind: Deployment
metadata:
  name: emuplane-web
  labels:
    app.kubernetes.io/name: web
    app.kubernetes.io/part-of: emuplane
  annotations:
    argocd.argoproj.io/sync-wave: "2"
spec:
{{- if not .Values.autoscaling.enabled }}
  replicas: 1
{{- end }}
  selector:
    matchLabels:
      app.kubernetes.io/name: web
  template:
    metadata:
      labels:
        app.kubernetes.io/name: web
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-console: "true"
{{- if or .Values.podAnnotations (not (include "emuplane-web.configMapName" .)) (not (include "emuplane-web.secretName" .)) }}
      annotations:
{{- with .Values.podAnnotations }}
{{ toYaml . | indent 8 }}
{{- end }}
{{- if not (include "emuplane-web.configMapName" .) }}
        checksum/config: {{ include (print $.Template.BasePath "/configmap.yaml.tpl") . | sha256sum }}
{{- end }}
{{- if not (include "emuplane-web.secretName" .) }}
        checksum/secret: {{ include (print $.Template.BasePath "/secret.yaml.tpl") . | sha256sum }}
{{- end }}
{{- end }}
    spec:
      automountServiceAccountToken: false
      serviceAccountName: {{ default "emuplane-web" .Values.serviceAccount.name }}
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
{{- with (default (dig "appArmorProfile" "" (.Values.global | default dict)) .Values.appArmorProfile) }}
        appArmorProfile:
          type: {{ . }}
{{- end }}
      initContainers:
        - name: wait-for-gateway
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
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
            allowPrivilegeEscalation: false
            readOnlyRootFilesystem: true
            capabilities:
              drop: ["ALL"]
      containers:
        - name: web
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ default (printf "%s-config" .Release.Name) (include "emuplane-web.configMapName" .) }}
            - secretRef:
                name: {{ default (printf "%s-secrets" .Release.Name) (include "emuplane-web.secretName" .) }}
          env:
            - name: EP_CLIENT_URL
              value: {{ include "emuplane-web.clientUrl" . | quote }}
{{- $pwSecret := include "emuplane-web.mailPasswordSecret" . }}
{{- if $pwSecret }}
            - name: EP_MAIL_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: {{ $pwSecret }}
                  key: {{ include "emuplane-web.mailPasswordKey" . }}
{{- end }}
          ports:
            - name: web
              containerPort: 4570
          startupProbe:
            httpGet:
              path: /readyz
              port: web
            failureThreshold: 30
            periodSeconds: 2
          readinessProbe:
            httpGet:
              path: /readyz
              port: web
            initialDelaySeconds: 5
            periodSeconds: 10
          livenessProbe:
            httpGet:
              path: /health
              port: web
            initialDelaySeconds: 20
            periodSeconds: 20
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
