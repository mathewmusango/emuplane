{{- $tokens := list }}
{{- if eq (include "emuplane.token.auto" (dict "root" $ "name" "api")) "true" }}
{{- $tokens = append $tokens (dict "name" (include "emuplane.token.secretName" (dict "root" $ "name" "api")) "key" "token" "size" (dig "tokens" "api" "keySize" 32 ($.Values.global | default dict))) }}
{{- end }}
{{- if eq (include "emuplane.token.auto" (dict "root" $ "name" "control")) "true" }}
{{- $tokens = append $tokens (dict "name" (include "emuplane.token.secretName" (dict "root" $ "name" "control")) "key" "token" "size" (dig "tokens" "control" "keySize" 32 ($.Values.global | default dict))) }}
{{- end }}
{{- if $tokens }}
{{- $v := .Values.bootstrap }}
{{- $names := list }}
{{- range $tokens }}{{ $names = append $names .name }}{{ end }}
{{- $sa := printf "%s-tokens" $.Release.Name }}
apiVersion: v1
kind: ServiceAccount
metadata:
  name: {{ $sa }}
  labels:
    app.kubernetes.io/name: tokens
    app.kubernetes.io/component: tokens
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
automountServiceAccountToken: true
---
apiVersion: rbac.authorization.k8s.io/v1
kind: Role
metadata:
  name: {{ $sa }}
  labels:
    app.kubernetes.io/name: tokens
    app.kubernetes.io/component: tokens
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
rules:
  # `get` and `update` are scoped to the named Secrets; `create` cannot be.
  - apiGroups: [""]
    resources: ["secrets"]
    resourceNames: {{ $names | toJson }}
    verbs: ["get", "update"]
  - apiGroups: [""]
    resources: ["secrets"]
    verbs: ["create"]
---
apiVersion: rbac.authorization.k8s.io/v1
kind: RoleBinding
metadata:
  name: {{ $sa }}
  labels:
    app.kubernetes.io/name: tokens
    app.kubernetes.io/component: tokens
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
roleRef:
  apiGroup: rbac.authorization.k8s.io
  kind: Role
  name: {{ $sa }}
subjects:
  - kind: ServiceAccount
    name: {{ $sa }}
    namespace: {{ .Release.Namespace }}
---
apiVersion: batch/v1
kind: Job
metadata:
  name: {{ $.Release.Name }}-tokens-{{ sha256sum (printf "%s|%v|%v|%s|%s|%s|%s" (join "," $names) $tokens $v.image.tag (default "" $v.image.digest) (dig "appArmorProfile" "" ($.Values.global | default dict)) (toJson (default dict $v.podSecurityContext)) (toJson (default dict $v.containerSecurityContext))) | trunc 8 }}
  labels:
    app.kubernetes.io/name: tokens
    app.kubernetes.io/component: tokens
    app.kubernetes.io/part-of: emuplane
    {{- include "emuplane.commonLabels" $ | nindent 4 }}
  annotations:
    # Runs before the control: each workload mounts the Secret this Job writes.
    argocd.argoproj.io/sync-wave: "1"
spec:
  backoffLimit: 6
  template:
    metadata:
      labels:
        app.kubernetes.io/name: tokens
        app.kubernetes.io/component: tokens
        app.kubernetes.io/part-of: emuplane
        emuplane.io/role-tokens: "true"
        {{- include "emuplane.commonLabels" $ | nindent 8 }}
    spec:
      restartPolicy: Never
      automountServiceAccountToken: true
      serviceAccountName: {{ $sa }}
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
{{- $containerSecurityContext := dict "allowPrivilegeEscalation" false "readOnlyRootFilesystem" true "capabilities" (dict "drop" (list "ALL")) }}
{{- $containerSecurityContext = mergeOverwrite $containerSecurityContext (default dict $v.containerSecurityContext) }}
      containers:
        - name: tokens
          image: "{{ include "emuplane.imageRef" $v.image }}"{{- if $v.image.digest }} # {{ $v.image.tag }}{{ end }}
          imagePullPolicy: {{ $v.image.pullPolicy }}
          command:
            - python3
            - -c
            - |
              import base64, json, os, secrets, ssl, urllib.error, urllib.request
              from pathlib import Path
              mount = Path(os.environ.get("EP_KUBERNETES_SA_DIR", "/var/run/secrets/kubernetes.io/serviceaccount"))
              tokens = {{ $tokens | toJson }}
              namespace = os.environ.get("EP_KUBERNETES_NAMESPACE") or (mount / "namespace").read_text().strip()
              bearer = os.environ.get("EP_KUBERNETES_TOKEN") or (mount / "token").read_text().strip()
              api = os.environ.get("EP_KUBERNETES_API") or f"https://{os.environ['KUBERNETES_SERVICE_HOST']}:{os.environ.get('KUBERNETES_SERVICE_PORT', '443')}"
              context = ssl.create_default_context(cafile=str(mount / "ca.crt")) if api.startswith("https:") else None
              base = f"{api}/api/v1/namespaces/{namespace}/secrets"
              headers = {"Authorization": f"Bearer {bearer}", "Accept": "application/json"}
              for token in tokens:
                  name, key, size = token["name"], token["key"], token["size"]
                  url = f"{base}/{name}"
                  try:
                      with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=10, context=context) as answer:
                          record = json.loads(answer.read() or b"{}")
                  except urllib.error.HTTPError as error:
                      if error.code != 404:
                          raise
                      record = None
                  data = dict((record or {}).get("data") or {})
                  if data.get(key):
                      print(f"tokens: {name} already holds {key}", flush=True)
                      continue
                  data[key] = base64.b64encode(secrets.token_urlsafe(size).encode()).decode()
                  body = {
                      "apiVersion": "v1",
                      "kind": "Secret",
                      "metadata": {
                          "name": name,
                          "namespace": namespace,
                          "labels": {
                              "app.kubernetes.io/part-of": "emuplane",
                              "app.kubernetes.io/component": "tokens",
                          },
                      },
                      "type": "Opaque",
                      "data": data,
                  }
                  if record:
                      body["metadata"]["resourceVersion"] = record["metadata"]["resourceVersion"]
                      method, target = "PUT", url
                  else:
                      method, target = "POST", base
                  request = urllib.request.Request(
                      target,
                      data=json.dumps(body).encode(),
                      method=method,
                      headers={**headers, "Content-Type": "application/json"},
                  )
                  with urllib.request.urlopen(request, timeout=10, context=context) as answer:
                      print(f"tokens: wrote {name} ({key})", flush=True)
          securityContext:
{{ toYaml $containerSecurityContext | indent 12 }}
          resources:
{{ toYaml $v.resources | indent 12 }}
{{- end }}
