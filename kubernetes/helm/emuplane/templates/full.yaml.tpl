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
{{- if not .Values.full.autoscaling.enabled }}
  replicas: 1
{{- end }}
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
{{- with .Values.full.podAnnotations }}
      annotations:
{{ toYaml . | indent 8 }}
{{- end }}
    spec:
      automountServiceAccountToken: false
      serviceAccountName: {{ default "emuplane" .Values.full.serviceAccount.name }}
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
{{- with (default (dig "appArmorProfile" "" (.Values.global | default dict)) .Values.full.appArmorProfile) }}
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
              import sys, time, urllib.request
              url = "{{ include "emuplane.full.backendUrl" . }}/_ministack/health"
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
        - name: emuplane
          image: "{{ .Values.full.image.repository }}:{{ .Values.full.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ include "emuplane.full.configMapName" . }}
            - secretRef:
                name: {{ include "emuplane.full.secretName" . }}
          env:
            - name: EP_STORE_URL
              value: {{ include "emuplane.full.backendUrl" . | quote }}
{{- $pwSecret := include "emuplane.mailPasswordSecret" . }}
{{- if $pwSecret }}
            - name: EP_MAIL_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: {{ $pwSecret }}
                  key: {{ include "emuplane.mailPasswordKey" . }}
{{- end }}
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
