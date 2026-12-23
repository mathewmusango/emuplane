{{/* Normalized monitoring values: signal-oriented, with legacy metrics/otel aliases. */}}
{{- define "emuplane.monitoring" -}}
{{- $m := .Values.monitoring | default dict -}}
{{- $metricsRaw := dig "metrics" (dict) $m -}}
{{- $legacyOtel := dig "otel" (dict) $m -}}
{{- $legacyPull := or (not (empty (dig "token" "" $metricsRaw))) (not (empty (dig "tokenSecret" "" $metricsRaw))) (dig "scrapeAnnotations" false $metricsRaw) (dig "podMonitor" "enabled" false $metricsRaw) -}}
{{- $legacyPush := hasKey $m "otel" -}}
{{- $pull := dig "pull" (dict) $metricsRaw -}}
{{- $pullMethod := dig "method" "" $pull -}}
{{- $pullToken := dig "token" "" $pull -}}
{{- $pullTokenSecret := dig "tokenSecret" "" $pull -}}
{{- $pullTokenKey := default "token" (dig "tokenKey" "" $pull) -}}
{{- $pullInterval := toString (dig "interval" "30s" $pull) -}}
{{- $pullScrapeTimeout := toString (dig "scrapeTimeout" "10s" $pull) -}}
{{- $pullLabels := dig "labels" (dict) $pull -}}
{{- $newPullSet := or (not (empty $pullMethod)) (not (empty $pullToken)) (not (empty $pullTokenSecret)) (not (empty $pullLabels)) (ne $pullInterval "30s") (ne $pullScrapeTimeout "10s") -}}
{{- if $legacyPull -}}
{{- $pm := dig "podMonitor" (dict) $metricsRaw -}}
{{- $ann := dig "scrapeAnnotations" false $metricsRaw -}}
{{- if and $ann (dig "enabled" false $pm) -}}
{{- fail "monitoring: monitoring.metrics.scrapeAnnotations and monitoring.metrics.podMonitor.enabled cannot both be true; choose one pull method" -}}
{{- end -}}
{{- if dig "enabled" false $pm -}}{{- $pullMethod = "podMonitor" -}}{{- else if $ann -}}{{- $pullMethod = "annotations" -}}{{- end -}}
{{- $pullToken = dig "token" "" $metricsRaw -}}
{{- $pullTokenSecret = dig "tokenSecret" "" $metricsRaw -}}
{{- $pullTokenKey = default "token" (dig "tokenKey" "" $metricsRaw) -}}
{{- $pullInterval = toString (dig "interval" "30s" $pm) -}}
{{- $pullScrapeTimeout = toString (dig "scrapeTimeout" "10s" $pm) -}}
{{- $pullLabels = dig "labels" (dict) $pm -}}
{{- end -}}
{{- if not (has $pullMethod (list "" "annotations" "podMonitor" "serviceMonitor")) -}}
{{- fail (printf "monitoring.metrics.pull.method must be annotations, podMonitor or serviceMonitor (got %q)" $pullMethod) -}}
{{- end -}}
{{- $pushRaw := dig "push" (dict) $metricsRaw -}}
{{- $logsRaw := dig "otlp" (dict) (dig "logs" (dict) $m) -}}
{{- $tracesRaw := dig "otlp" (dict) (dig "traces" (dict) $m) -}}
{{- $base := dig "endpoint" "" $m -}}
{{- $protocol := dig "protocol" "http/json" $m -}}
{{- $serviceName := dig "serviceName" "emuplane" $m -}}
{{- $tlsVerify := dig "tlsVerify" true $m -}}
{{- $headers := dig "headers" "" $m -}}
{{- $headersSecret := dig "headersSecret" "" $m -}}
{{- $headersKey := default "OTEL_EXPORTER_OTLP_HEADERS" (dig "headersKey" "" $m) -}}
{{- $metricsPushHeaders := dig "headers" "" $pushRaw -}}
{{- $metricsPushHeadersSecret := dig "headersSecret" "" $pushRaw -}}
{{- $metricsPushHeadersKey := default $headersKey (dig "headersKey" "" $pushRaw) -}}
{{- $logsHeaders := dig "headers" "" $logsRaw -}}
{{- $logsHeadersSecret := dig "headersSecret" "" $logsRaw -}}
{{- $logsHeadersKey := default $headersKey (dig "headersKey" "" $logsRaw) -}}
{{- $tracesHeaders := dig "headers" "" $tracesRaw -}}
{{- $tracesHeadersSecret := dig "headersSecret" "" $tracesRaw -}}
{{- $tracesHeadersKey := default $headersKey (dig "headersKey" "" $tracesRaw) -}}
{{- if or (and $metricsPushHeaders $metricsPushHeadersSecret) (and $logsHeaders $logsHeadersSecret) (and $tracesHeaders $tracesHeadersSecret) -}}
{{- fail "monitoring: a signal's headers and headersSecret cannot both be set; use the Secret" -}}
{{- end -}}
{{- if and $headers $headersSecret -}}
{{- fail "monitoring.headers and monitoring.headersSecret cannot both be set; use the Secret" -}}
{{- end -}}
{{- $resourceAttributes := dig "resourceAttributes" "" $m -}}
{{- $timeout := toString (dig "timeoutMillis" 10000 $m) -}}
{{- $sdkDisabled := dig "sdkDisabled" false $m -}}
{{- $metricsEnabled := dig "enabled" false $pushRaw -}}
{{- $metricsEndpoint := dig "endpoint" "" $pushRaw -}}
{{- $metricsInterval := toString (dig "intervalMillis" 60000 $pushRaw) -}}
{{- $logsEnabled := dig "enabled" false $logsRaw -}}
{{- $logsEndpoint := dig "endpoint" "" $logsRaw -}}
{{- $logsInterval := toString (dig "intervalMillis" 5000 $logsRaw) -}}
{{- $tracesEnabled := dig "enabled" false $tracesRaw -}}
{{- $tracesEndpoint := dig "endpoint" "" $tracesRaw -}}
{{- $tracesInterval := toString (dig "intervalMillis" 5000 $tracesRaw) -}}
{{- $sampler := dig "sampler" "parentbased_always_on" $tracesRaw -}}
{{- $samplerArg := toString (dig "samplerArg" "" $tracesRaw) -}}
{{- $newPushSet := or $metricsEnabled $logsEnabled $tracesEnabled $sdkDisabled (not (empty $metricsEndpoint)) (not (empty $logsEndpoint)) (not (empty $tracesEndpoint)) (not (empty $base)) (not (empty $headersSecret)) -}}
{{- if and $legacyPush $newPushSet -}}
{{- fail "monitoring: monitoring.otel cannot be combined with monitoring.endpoint, monitoring.metrics.push, monitoring.logs or monitoring.traces" -}}
{{- end -}}
{{- if and $legacyPull (or $newPullSet $newPushSet) -}}
{{- fail "monitoring: legacy monitoring.metrics keys cannot be combined with monitoring.metrics.pull or .push" -}}
{{- end -}}
{{- if $legacyPush -}}
{{- $le := dig "endpoints" (dict) $legacyOtel -}}
{{- $base = dig "endpoint" "" $legacyOtel -}}
{{- $protocol = coalesce (dig "protocol" "" $legacyOtel) (dig "metricsProtocol" "" $legacyOtel) "http/json" -}}
{{- $serviceName = dig "serviceName" "emuplane" $legacyOtel -}}
{{- $headers = dig "headers" "" $legacyOtel -}}
{{- $resourceAttributes = dig "resourceAttributes" "" $legacyOtel -}}
{{- $timeout = toString (dig "timeoutMillis" 10000 $legacyOtel) -}}
{{- $sdkDisabled = dig "sdkDisabled" false $legacyOtel -}}
{{- $metricsEndpoint = coalesce (dig "metrics" "" $le) (dig "metricsEndpoint" "" $legacyOtel) "" -}}
{{- $logsEndpoint = coalesce (dig "logs" "" $le) (dig "logsEndpoint" "" $legacyOtel) "" -}}
{{- $tracesEndpoint = coalesce (dig "traces" "" $le) (dig "tracesEndpoint" "" $legacyOtel) "" -}}
{{- $metricsInterval = toString (dig "exportIntervalMillis" (dig "metricsIntervalMillis" 60000 $legacyOtel) $legacyOtel) -}}
{{- $logsInterval = toString (dig "logsIntervalMillis" 5000 $legacyOtel) -}}
{{- $tracesInterval = toString (dig "tracesIntervalMillis" 5000 $legacyOtel) -}}
{{- $ls := dig "signals" (dict) $legacyOtel -}}
{{- if $ls -}}
{{- $metricsEnabled = dig "metrics" true $ls -}}
{{- $tracesEnabled = dig "traces" false $ls -}}
{{- $logsEnabled = dig "logs" true $ls -}}
{{- else -}}
{{- $metricsEnabled = ne (lower (default "otlp" (dig "metricsExporter" "otlp" $legacyOtel))) "none" -}}
{{- $logsEnabled = ne (lower (default "otlp" (dig "logsExporter" "otlp" $legacyOtel))) "none" -}}
{{- $tracesEnabled = or (ne (lower (default "none" (dig "tracesExporter" "none" $legacyOtel))) "none") (dig "traces" "enabled" false $legacyOtel) -}}
{{- end -}}
{{- $sampler = dig "traces" "sampler" "parentbased_always_on" $legacyOtel -}}
{{- $samplerArg = toString (dig "traces" "samplerArg" "" $legacyOtel) -}}
{{- end -}}
{{- $metricsAvail := or (not (empty $base)) (not (empty $metricsEndpoint)) -}}
{{- $logsAvail := or (not (empty $base)) (not (empty $logsEndpoint)) -}}
{{- $tracesAvail := or (not (empty $base)) (not (empty $tracesEndpoint)) -}}
{{- if not $legacyPush -}}
{{- if and $metricsEnabled (not $metricsAvail) -}}
{{- fail "monitoring.metrics.push is enabled but has no endpoint; set monitoring.endpoint or monitoring.metrics.push.endpoint" -}}
{{- end -}}
{{- if and $logsEnabled (not $logsAvail) -}}
{{- fail "monitoring.logs.otlp is enabled but has no endpoint; set monitoring.endpoint or monitoring.logs.otlp.endpoint" -}}
{{- end -}}
{{- if and $tracesEnabled (not $tracesAvail) -}}
{{- fail "monitoring.traces.otlp is enabled but has no endpoint; set monitoring.endpoint or monitoring.traces.otlp.endpoint" -}}
{{- end -}}
{{- else -}}
{{- $metricsEnabled = and $metricsEnabled $metricsAvail -}}
{{- $logsEnabled = and $logsEnabled $logsAvail -}}
{{- $tracesEnabled = and $tracesEnabled $tracesAvail -}}
{{- end -}}
{{- if and (or $metricsEnabled $logsEnabled $tracesEnabled) (ne $protocol "http/json") -}}
{{- fail (printf "monitoring.protocol must be http/json (got %q)" $protocol) -}}
{{- end -}}
{{- $out := dict
  "endpoint" $base
  "metrics" (dict
    "pull" (dict
      "method" $pullMethod
      "token" $pullToken
      "tokenSecret" $pullTokenSecret
      "tokenKey" $pullTokenKey
      "interval" $pullInterval
      "scrapeTimeout" $pullScrapeTimeout
      "labels" $pullLabels)
    "push" (dict
      "enabled" $metricsEnabled
      "endpoint" $metricsEndpoint
      "intervalMillis" $metricsInterval
      "headers" $metricsPushHeaders
      "headersSecret" $metricsPushHeadersSecret
      "headersKey" $metricsPushHeadersKey))
  "logs" (dict
    "otlp" (dict
      "enabled" $logsEnabled
      "endpoint" $logsEndpoint
      "intervalMillis" $logsInterval
      "headers" $logsHeaders
      "headersSecret" $logsHeadersSecret
      "headersKey" $logsHeadersKey))
  "traces" (dict
    "otlp" (dict
      "enabled" $tracesEnabled
      "endpoint" $tracesEndpoint
      "intervalMillis" $tracesInterval
      "headers" $tracesHeaders
      "headersSecret" $tracesHeadersSecret
      "headersKey" $tracesHeadersKey
      "sampler" $sampler
      "samplerArg" $samplerArg))
  "protocol" $protocol
  "serviceName" $serviceName
  "tlsVerify" $tlsVerify
  "headers" $headers
  "headersSecret" $headersSecret
  "headersKey" $headersKey
  "resourceAttributes" $resourceAttributes
  "timeoutMillis" $timeout
  "sdkDisabled" $sdkDisabled
-}}
{{- $out | toJson -}}
{{- end -}}
