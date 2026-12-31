const config = {
  title: 'Emuplane',
  tagline: 'A console and control plane for local AWS emulation',
  favicon: 'img/mark.png',

  url: 'https://mathewmusango.github.io',
  baseUrl: '/emuplane/',
  organizationName: 'mathewmusango',
  projectName: 'emuplane',
  trailingSlash: true,

  onBrokenLinks: 'throw',
  // Anchors are checked too: a section heading that moves silently breaks every
  // `page.md#heading` that pointed at it, and several pages here link that way.
  onBrokenAnchors: 'throw',

  markdown: {
    mermaid: true,
    hooks: {
      onBrokenMarkdownLinks: 'throw',
    },
  },
  // Diagram support for the fenced ```mermaid blocks.
  themes: ['@docusaurus/theme-mermaid'],

  // Offline full-text search, built with the site.
  plugins: [
    [
      require.resolve('@easyops-cn/docusaurus-search-local'),
      {
        hashed: true,
        indexBlog: false,
        docsRouteBasePath: '/docs',
        highlightSearchTermsOnTargetPage: true,
      },
    ],
  ],

  presets: [
    [
      'classic',
      {
        docs: {
          sidebarPath: require.resolve('./sidebars.js'),
          editUrl: 'https://github.com/mathewmusango/emuplane/tree/main/',
          // Needs full history: CI must check out with `fetch-depth: 0` for this.
          showLastUpdateTime: true,
          // The working docs are `main` at /docs/main/.
          versions: {
            current: { label: 'main', path: 'main' },
          },
        },
        blog: false,
        theme: {
          customCss: require.resolve('./src/css/custom.css'),
        },
      },
    ],
  ],

  themeConfig: {
    navbar: {
      title: 'Emuplane',
      logo: {
        alt: 'Emuplane',
        src: 'img/mark.png',
      },
      items: [
        {
          type: 'docSidebar',
          sidebarId: 'docs',
          position: 'left',
          label: 'Docs',
        },
        {
          type: 'docSidebar',
          sidebarId: 'guides',
          position: 'left',
          label: 'Guides',
        },
        {
          type: 'docSidebar',
          sidebarId: 'reference',
          position: 'left',
          label: 'Reference',
        },
        {
          type: 'docSidebar',
          sidebarId: 'api',
          position: 'left',
          label: 'API',
        },
        {
          to: '/changelog',
          label: 'Changelog',
          position: 'left',
        },
        {
          type: 'docsVersionDropdown',
          position: 'right',
        },
        {
          href: 'https://github.com/mathewmusango/emuplane',
          label: 'GitHub',
          position: 'right',
        },
      ],
    },
    footer: {
      style: 'dark',
      copyright: `© ${new Date().getFullYear()} Emuplane · a local emulator frontend, not affiliated with Amazon Web Services`,
      links: [
        {
          title: 'Docs',
          items: [
            { label: 'Quickstart', to: '/docs/getting-started/quickstart' },
            { label: 'The console', to: '/docs/getting-started/console' },
            { label: 'Architecture', to: '/docs/concepts/architecture' },
            { label: 'S3', to: '/docs/guides/s3' },
            { label: 'IAM', to: '/docs/main/guides/iam' },
          ],
        },
        {
          title: 'Reference',
          items: [
            { label: 'Control API', to: '/docs/reference/control-api' },
            { label: 'S3 coverage', to: '/docs/reference/s3-coverage' },
            { label: 'Configuration', to: '/docs/reference/configuration' },
            { label: 'Limits', to: '/docs/reference/limits' },
          ],
        },
        {
          title: 'Project',
          items: [
            { label: 'Contributing', to: '/contributing' },
            { label: 'GitHub', href: 'https://github.com/mathewmusango/emuplane' },
            {
              label: 'Issues',
              href: 'https://github.com/mathewmusango/emuplane/issues',
            },
            {
              label: 'Discussions',
              href: 'https://github.com/mathewmusango/emuplane/discussions',
            },
            {
              label: 'Container image',
              href: 'https://github.com/mathewmusango/emuplane/pkgs/container/emuplane',
            },
            {
              label: 'Releases',
              href: 'https://github.com/mathewmusango/emuplane/releases',
            },
          ],
        },
        {
          title: 'Communication',
          items: [
            {
              label: 'Email',
              href: 'mailto:mathewmusango@gmail.com',
            },
            {
              label: 'LinkedIn',
              href: 'https://www.linkedin.com/in/mathew-musango/',
            },
            {
              label: 'X (Twitter)',
              href: 'https://x.com/MathewMusango',
            },
          ],
        },
      ],
    },
    prism: {
      theme: require('prism-react-renderer').themes.github,
      darkTheme: require('prism-react-renderer').themes.dracula,
      additionalLanguages: ['bash', 'json', 'python', 'yaml', 'rust'],
    },
    // Follow the reader's system theme, with light as the default.
    colorMode: {
      defaultMode: 'light',
      respectPrefersColorScheme: true,
    },
  },
}

module.exports = config
