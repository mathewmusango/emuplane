{{/* The Job name carries a hash of what shapes it, so a new image tag (a new
     release) creates a new Job and the bootstrap runs again; unchanged values
     keep the name, so Argo CD's periodic re-sync does not re-run it. */}}
{{- define "emuplane-bootstrap.jobName" -}}
{{- $seed := printf "%s|%s/%s|%s|%s|%s|%s|%v|%v" .Release.Name .Values.image.repository .Values.image.tag (include "emuplane-bootstrap.backendUrl" .) (include "emuplane-bootstrap.configMapName" .) (default "emuplane-bootstrap" .Values.serviceAccount.name) (default "" .Values.appArmorProfile) .Values.extraEnv .Values.job.backoffLimit -}}
{{- printf "emuplane-bootstrap-%s" (sha256sum $seed | trunc 10) -}}
{{- end }}

{{/* `global.backendUrl` wins, then this chart's own value. Standalone defaults to
     the in-namespace Service; a subchart has to be told. */}}
{{- define "emuplane-bootstrap.backendUrl" -}}
{{- $global := .Values.global | default dict -}}
{{- $url := default (dig "backendUrl" "" $global) (default "" .Values.backendUrl) -}}
{{- if not $url -}}
{{- $host := default (dig "backendHost" "" $global) (default "" .Values.backendHost) -}}
{{- if $host -}}
{{- if contains "://" $host -}}{{- $url = $host -}}{{- else -}}{{- $url = printf "http://%s" $host -}}{{- end -}}
{{- end -}}
{{- end -}}
{{- if and (not $url) (hasKey .Values "global") -}}
{{- fail "set global.backendUrl or global.backendHost to the emulator's Service" -}}
{{- end -}}
{{- default "http://ministack.ministack.svc.cluster.local:4566" $url -}}
{{- end }}

{{/* This chart's key wins, then `global`, then (as a subchart) `<release>-config`, which
     the umbrella renders. A standalone chart returns empty and generates its own. */}}
{{- define "emuplane-bootstrap.configMapName" -}}
{{- $global := .Values.global | default dict -}}
{{- $name := default (dig "configMapName" "" $global) .Values.configMapName -}}
{{- if and (not $name) (hasKey .Values "global") -}}
{{- $name = printf "%s-config" .Release.Name -}}
{{- end -}}
{{- $name -}}
{{- end }}
