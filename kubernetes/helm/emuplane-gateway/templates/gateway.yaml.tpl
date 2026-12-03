apiVersion: apps/v1
kind: Deployment
metadata:
  name: gateway
  labels:
    app.kubernetes.io/name: gateway
    app.kubernetes.io/part-of: emuplane
  annotations:
    argocd.argoproj.io/sync-wave: "2"
spec:
  replicas: 1
  selector:
    matchLabels:
      app.kubernetes.io/name: gateway
  template:
    metadata:
      labels:
        app.kubernetes.io/name: gateway
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-gateway: "true"
    spec:
      automountServiceAccountToken: false
      serviceAccountName: {{ default "gateway" .Values.serviceAccount.name }}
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
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          command:
            - python3
            - -c
            - |
              import time, urllib.request
              for _ in range(90):
                  try:
                      urllib.request.urlopen("{{ include "emuplane-gateway.backendUrl" . }}/_ministack/health", timeout=3)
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
        - name: gateway
          image: "{{ .Values.image.repository }}:{{ .Values.image.tag }}"
          envFrom:
            - configMapRef:
                name: {{ .Values.configMapName }}
            - secretRef:
                name: {{ .Values.secretName }}
          env:
            - name: EP_STORE_URL
              value: {{ include "emuplane-gateway.backendUrl" . | quote }}
          ports:
            - name: gateway
              containerPort: 4571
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
