// Surfaces the emulator answers none of. A hidden surface keeps its menu entry, tab and page in
// the code; removing it here brings the entry back when the emulator gains the operations.
export const UNSUPPORTED = new Set([
  'console:switch-role',
  'cloudformation:hooks',
  'cloudformation:iac-generator',
  'cloudformation:registry',
  'cloudformation:spotlight',
  'cloudformation:stack-refactors',
  'cloudwatch:anomaly-detection',
  'cloudwatch:contributor-insights',
  'cloudwatch:data-protection',
  'cloudwatch:field-indexes',
  'cloudwatch:log-anomalies',
  'cloudwatch:metric-explorer',
  'cloudwatch:metric-streams',
  'cloudwatch:metrics-insights',
  'cloudwatch:query-studio',
  'cloudwatch:transformers',
])

export const supports = (surface) => !surface || !UNSUPPORTED.has(surface)
