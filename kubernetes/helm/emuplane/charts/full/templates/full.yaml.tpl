{{- if .Values.enabled }}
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
    spec:
      automountServiceAccountToken: false
      securityContext:
        runAsNonRoot: true
        seccompProfile:
          type: RuntimeDefault
      initContainers:
        - name: wait-for-ministack
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          command:
            - python3
            - -c
            - |
              import time, urllib.request
              for _ in range(90):
                  try:
                      urllib.request.urlopen("http://ministack:4566/_ministack/health", timeout=3)
                      break
                  except Exception:
                      time.sleep(2)
              else:
                  raise SystemExit(1)
      containers:
        - name: emuplane
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ .Values.configMapName }}
            - secretRef:
                name: {{ .Values.secretName }}
          env:
            - name: EP_STORE_URL
              value: {{ .Values.backendUrl | quote }}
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
{{ toYaml .Values.resources | indent 12 }}
          volumeMounts:
            - name: tmp
              mountPath: /tmp
      volumes:
        - name: tmp
          emptyDir: {}
---
apiVersion: v1
kind: Service
metadata:
  name: emuplane
  labels:
    app.kubernetes.io/part-of: emuplane
spec:
  selector:
    app.kubernetes.io/name: emuplane
  ports:
    - name: console
      port: 4570
      targetPort: console
    - name: gateway
      port: 4571
      targetPort: gateway
{{- end }}
