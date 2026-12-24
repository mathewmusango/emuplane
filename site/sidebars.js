// One sidebar per navbar tab. A doc belongs to exactly one of them, so no page is
// reachable twice and each tab's sidebar is the whole of that area.
module.exports = {
  // The tutorial: read this first, then the pages behind each idea.
  docs: [
    'intro',
    {
      type: 'category',
      label: 'Getting started',
      collapsed: false,
      items: [
        {type: 'doc', id: 'getting-started/index', label: 'Overview'},
        'getting-started/quickstart',
        'getting-started/access',
        'getting-started/console',
        'getting-started/access-keys',
      ],
    },
    {
      type: 'category',
      label: 'Deployment',
      collapsed: false,
      items: [
        {type: 'doc', id: 'deployment/index', label: 'Overview'},
        'deployment/docker',
        'deployment/podman',
        {
          type: 'category',
          label: 'Kubernetes',
          collapsed: false,
          items: [
            {type: 'doc', id: 'deployment/kubernetes', label: 'Running Kubernetes'},
            {type: 'doc', id: 'deployment/kubernetes-values', label: 'Helm values'},
            {type: 'doc', id: 'deployment/kubernetes-hardening', label: 'Hardening'},
            {type: 'doc', id: 'deployment/kubernetes-autoscaling', label: 'Autoscaling'},
            {type: 'doc', id: 'deployment/kubernetes-monitoring', label: 'Monitoring'},
            {type: 'doc', id: 'deployment/cilium-production', label: 'Cilium in production'},
          ],
        },
        'deployment/upgrading',
      ],
    },
    {
      type: 'category',
      label: 'Concepts',
      collapsed: false,
      items: [
        {type: 'doc', id: 'concepts/index', label: 'Overview'},
        'concepts/architecture',
        'concepts/tenancy',
        'concepts/extensions',
        'concepts/service-map',
      ],
    },
    {
      // The operator side: how the thing is run, released and versioned.
      type: 'category',
      label: 'Operations',
      collapsed: false,
      items: [
        {type: 'doc', id: 'operations/index', label: 'Overview'},
        'operations/runbook',
        'operations/releases',
        'operations/image-and-versions',
      ],
    },
  ],

  // Task-shaped pages: one service worked end to end, and the first checks
  // when an endpoint answers something unexpected. A tab of its own, so the
  // docs sidebar stays the tutorial and this list can grow by a guide at a time.
  guides: [
    'guides/index',
    'guides/s3',
    'guides/iam',
    'guides/registry',
    'guides/route53',
    'guides/terraform',
    'guides/troubleshooting',
  ],

  // What the console can do, operation by operation, and what it cannot. The
  // coverage map's group pages are the only per-service navigation; no sidebar
  // grows a line per service, because that list is the group page's table.
  reference: [
    'reference/index',
    {
      type: 'category',
      label: 'Coverage',
      collapsed: false,
      items: [
        {type: 'doc', id: 'coverage/index', label: 'Overview'},
        'coverage/core/index',
        'coverage/extended/index',
        'coverage/infrastructure/index',
        'coverage/cloudformation/index',
      ],
    },
    'reference/configuration',
    'reference/compatibility',
    'reference/aws-api',
    'reference/service-urls',
    'reference/limits',
  ],

  // The control API is generated from the control's own route table, so it is its own tab.
  api: ['reference/control-api'],
}
