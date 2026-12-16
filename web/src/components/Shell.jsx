import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import AppLayout from '@cloudscape-design/components/app-layout'
import PageGuide from './PageGuide'
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group'
import SideNavigation from '@cloudscape-design/components/side-navigation'
import { useSession } from '../context'
import { api } from '../api'
import { useThemeMode } from './themeToggle'
import TopBar from './TopBar'
import { useRecent } from '../prefs'
import { serviceLabel, serviceLongName } from '../serviceLabels'
import { serviceHref } from '../serviceRoutes'
import { consoleServices } from '../serviceCatalogue'
import { consoleUrl } from '../consoleUrl'
import { hasServiceIcon } from '../serviceIcons'
import ServicesMenu from './ServicesMenu'

// Account and About sit under every service list, on every page.
const accountItems = () => [
  { type: 'link', text: 'Account', href: '/Account' },
  { type: 'link', text: 'About', href: '/about' },
]

const navItems = () => [
  { type: 'link', text: 'Home', href: consoleUrl('/') },
  { type: 'link', text: 'All services', href: '/services' },
  { type: 'divider' },
  ...accountItems(),
]

// One cached catalogue shared by the shell search and every page.
let cataloguePromise = null
export function loadCatalogue() {
  if (!cataloguePromise) {
    cataloguePromise = api.actions().catch((err) => {
      cataloguePromise = null
      throw err
    })
  }
  return cataloguePromise
}

const REGION_NAMES = {
  'us-east-1': 'N. Virginia',
  'us-east-2': 'Ohio',
  'us-west-1': 'N. California',
  'us-west-2': 'Oregon',
  'ca-central-1': 'Canada Central',
  'ca-west-1': 'Calgary',
  'sa-east-1': 'São Paulo',
  'mx-central-1': 'Mexico Central',
  'eu-west-1': 'Ireland',
  'eu-west-2': 'London',
  'eu-west-3': 'Paris',
  'eu-central-1': 'Frankfurt',
  'eu-central-2': 'Zurich',
  'eu-north-1': 'Stockholm',
  'eu-south-1': 'Milan',
  'eu-south-2': 'Spain',
  'eusc-de-east-1': 'Brandenburg',
  'ap-south-1': 'Mumbai',
  'ap-south-2': 'Hyderabad',
  'ap-east-1': 'Hong Kong',
  'ap-east-2': 'Taipei',
  'ap-southeast-1': 'Singapore',
  'ap-southeast-2': 'Sydney',
  'ap-southeast-3': 'Jakarta',
  'ap-southeast-4': 'Melbourne',
  'ap-southeast-5': 'Malaysia',
  'ap-southeast-7': 'Thailand',
  'ap-northeast-1': 'Tokyo',
  'ap-northeast-2': 'Seoul',
  'ap-northeast-3': 'Osaka',
  'me-south-1': 'Bahrain',
  'me-central-1': 'UAE',
  'af-south-1': 'Cape Town',
  'il-central-1': 'Israel',
}

export function Shell({ activeHref, breadcrumbs = [], children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { meta, me, account, region, setRegion } = useSession()
  const accountRow = meta?.accounts?.find((item) => item.account_id === account)
  const { addRecent } = useRecent(account)
  const { dark, toggle: toggleTheme } = useThemeMode()
  const [navOpen, setNavOpen] = useState(true)
  const [search, setSearch] = useState('')
  const [catalogue, setCatalogue] = useState(null)
  const [servicesOpen, setServicesOpen] = useState(false)

  useEffect(() => {
    loadCatalogue().then(setCatalogue).catch(() => setCatalogue(null))
  }, [])

  // Every service page counts as a visit: a direct link, a Back press and the service menu all
  // pass through the shell, so the list no longer depends on which page happened to record it.
  useEffect(() => {
    const service = location.pathname.split('/')[1]
    if (service && hasServiceIcon(service)) addRecent(service)
  }, [location.pathname, addRecent])

  const serviceNames = useMemo(() => consoleServices(catalogue), [catalogue])

  const go = (href) => {
    if (href.startsWith('http')) {
      window.location.assign(href)
      return
    }
    navigate(href)
  }

  // On `/<service>/home` the sidebar is the service's own; S3 hangs more pages off that nav (create, bucket types, files tabs).
  const serviceHome = (() => {
    const parts = location.pathname.split('/').filter(Boolean)
    if (['s3', 'iam', 'ecr', 'dynamodb', 'lambda', 'logs', 'monitoring', 'elasticache'].includes(parts[0])) return parts[0]
    return parts.length === 2 && (parts[1] === 'home' || parts[1] === 'create')
      ? parts[0]
      : ''
  })()
  const resourceNavLabel = {
    dynamodb: 'Tables',
    lambda: 'Functions',
    logs: 'Log groups',
    elasticache: 'Caches',
  }[serviceHome] || 'Resources'
  const serviceBase =
    serviceHome === 'iam'
      ? '/iam/dashboard'
      : serviceHome
        ? `/${serviceHome}/home`
        : ''
  const navActiveHref = (() => {
    if (serviceHome === 's3') {
      if (location.pathname.startsWith('/s3/access-points')) return '/s3/access-points'
      if (location.pathname.startsWith('/s3/table-buckets')) return '/s3/table-buckets'
      if (location.pathname.startsWith('/s3/files')) return '/s3/files'
      return activeHref || serviceBase
    }
    if (serviceHome === 'elasticache') {
      return [
        {
          type: 'section',
          text: 'Caches',
          items: [
            { type: 'link', text: 'Caches', href: '/elasticache/home' },
            { type: 'link', text: 'Serverless caches', href: '/elasticache/serverless' },
            { type: 'link', text: 'Replication groups', href: '/elasticache/replication-groups' },
          ],
        },
        {
          type: 'section',
          text: 'Snapshots and management',
          items: [
            { type: 'link', text: 'Snapshots', href: '/elasticache/snapshots' },
            { type: 'link', text: 'Subnet groups', href: '/elasticache/subnet-groups' },
            { type: 'link', text: 'Parameter groups', href: '/elasticache/parameter-groups' },
            { type: 'link', text: 'Users', href: '/elasticache/users' },
            { type: 'link', text: 'User groups', href: '/elasticache/user-groups' },
            { type: 'link', text: 'Events', href: '/elasticache/events' },
          ],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'ecr') {
      return location.pathname === '/ecr/registry' ? '/ecr/registry' : serviceBase
    }
    if (serviceHome === 'monitoring') {
      if (location.pathname.startsWith('/monitoring/alarms')) return '/monitoring/alarms'
      if (location.pathname.startsWith('/monitoring/dashboards')) return '/monitoring/dashboards'
      return '/monitoring/home'
    }
    if (serviceHome === 'lambda') {
      if (location.pathname.startsWith('/lambda/layers')) return '/lambda/layers'
      if (location.pathname === '/lambda/create') return '/lambda/create'
      return serviceBase
    }
    if (serviceHome === 'iam') {
      if (activeHref) return activeHref
      const section = location.pathname.split('/').filter(Boolean)[1] || 'dashboard'
      return section === 'instance-profiles' ? '/iam/roles' : `/iam/${section}`
    }
    if (serviceHome === 'dynamodb') {
      if (activeHref) return activeHref
      if (location.pathname.startsWith('/dynamodb/tables')) return '/dynamodb/tables'
      return location.pathname
    }
    if (serviceHome) return activeHref || serviceBase
    return activeHref || location.pathname
  })()

  const serviceNav = () => {
    if (serviceHome === 's3') {
      return [
        {
          type: 'section',
          text: 'Buckets',
          items: [
            {
              type: 'link',
              text: 'General purpose buckets',
              href: serviceBase,
            },
            { type: 'link', text: 'Table Buckets', href: '/s3/table-buckets' },
          ],
        },
        {
          type: 'section',
          text: 'Files',
          items: [
            { type: 'link', text: 'File Systems', href: '/s3/files' },
          ],
        },
        {
          type: 'section',
          text: 'Access management and security',
          items: [
            { type: 'link', text: 'Access Points', href: '/s3/access-points' },
          ],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'iam') {
      return [
        { type: 'link', text: 'Dashboard', href: '/iam/dashboard' },
        {
          type: 'section',
          text: 'Access Management',
          items: [
            { type: 'link', text: 'Roles', href: '/iam/roles' },
            { type: 'link', text: 'Policies', href: '/iam/policies' },
            { type: 'link', text: 'IAM users', href: '/iam/users' },
            { type: 'link', text: 'IAM user groups', href: '/iam/groups' },
            { type: 'link', text: 'Identity providers', href: '/iam/providers' },
            { type: 'link', text: 'Server certificates', href: '/iam/server-certificates' },
            { type: 'link', text: 'Account settings', href: '/iam/settings' },
          ],
        },
        {
          type: 'section',
          text: 'Access reports',
          items: [{ type: 'link', text: 'Credential report', href: '/iam/report' }],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'ecr') {
      return [
        {
          type: 'section',
          text: 'Private registry',
          items: [
            { type: 'link', text: 'Repositories', href: serviceBase },
            { type: 'link', text: 'Features & Settings', href: '/ecr/registry' },
          ],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'monitoring') {
      return [
        {
          type: 'section',
          text: 'Metrics',
          items: [
            { type: 'link', text: 'Metrics', href: '/monitoring/home' },
            { type: 'link', text: 'Alarms', href: '/monitoring/alarms' },
            { type: 'link', text: 'Dashboards', href: '/monitoring/dashboards' },
          ],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'lambda') {
      return [
        {
          type: 'section',
          text: 'Functions',
          items: [
            { type: 'link', text: 'Functions', href: serviceBase },
            { type: 'link', text: 'Create function', href: '/lambda/create' },
          ],
        },
        {
          type: 'section',
          text: 'Event function resources',
          items: [{ type: 'link', text: 'Layers', href: '/lambda/layers' }],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'dynamodb') {
      return [
        { type: 'link', text: 'Dashboard', href: '/dynamodb/home' },
        { type: 'link', text: 'Tables', href: '/dynamodb/tables' },
        { type: 'link', text: 'Explore items', href: '/dynamodb/explore' },
        { type: 'link', text: 'PartiQL editor', href: '/dynamodb/partiql' },
        { type: 'link', text: 'Backups', href: '/dynamodb/backups' },
        { type: 'link', text: 'Exports to S3', href: '/dynamodb/exports' },
        { type: 'link', text: 'Imports from S3', href: '/dynamodb/imports' },
        { type: 'link', text: 'Integrations', href: '/dynamodb/integrations' },
        { type: 'link', text: 'Settings', href: '/dynamodb/settings' },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    return [
      { type: 'link', text: resourceNavLabel, href: serviceBase },
      { type: 'divider' },
      { type: 'link', text: 'All services', href: '/services' },
      { type: 'divider' },
      ...accountItems(),
    ]
  }

  // Write the region into the URL on the click itself, so the address bar changes without waiting for the effect.
  const changeRegion = (name) => {
    setRegion(name)
    const search = new URLSearchParams(location.search)
    search.set('region', name)
    navigate({ pathname: location.pathname, search: `?${search.toString()}` }, { replace: true })
  }

  // A page that shows one resource fixes the region: the resource belongs to exactly one.
  const REGION_FIXED = [/^\/ecr\/repositories\/[^/]+$/, /^\/s3\/buckets\/[^/]+$/]
  const regionFixed = REGION_FIXED.some((pattern) => pattern.test(location.pathname))

  // Every resource page names its region in the address bar, so a link carries it; only a bare
  // first visit is rewritten, and a page that corrects the region (a bucket's own) wins after.
  useEffect(() => {
    const first = location.pathname.split('/')[1]
    if (!first || !hasServiceIcon(first)) return
    if (new URLSearchParams(location.search).get('region')) return
    const search = new URLSearchParams(location.search)
    search.set('region', region)
    navigate({ pathname: location.pathname, search: `?${search.toString()}` }, { replace: true, state: location.state })
  }, [location.pathname, location.search, location.state, region, navigate])

  const enabled = meta?.regions || []
  const missing = Math.max((meta?.all_regions || []).length - enabled.length, 0)
  const regionItems = [
    ...enabled.map((name) => ({
      id: name,
      text: `${REGION_NAMES[name] || name} · ${name}`,
    })),
    { id: 'divider', text: '-', disabled: true },
    {
      id: 'missing',
      text: `${missing} region${missing === 1 ? '' : 's'} not enabled`,
      disabled: true,
    },
    { id: 'manage', text: 'Manage regions' },
  ]

  return (
    <>
      <TopBar
        me={me}
        account={account}
        accountName={accountRow?.name || ''}
        accountAlias={accountRow?.alias || meta?.me?.alias || ''}
        accountColor={meta?.me?.color || accountRow?.color || ''}
        regions={meta?.regions || []}
        region={region}
        regionFixed={regionFixed}
        onRegion={changeRegion}
        serviceNames={serviceNames}
        servicesOpen={servicesOpen}
        onToggleServices={() => setServicesOpen((open) => !open)}
        onPickService={(name) => go(serviceHref(name))}
        onNavigate={go}
        dark={dark}
        onToggleTheme={toggleTheme}
      />

      {servicesOpen && (
        <ServicesMenu
          names={serviceNames}
          account={account}
          onClose={() => setServicesOpen(false)}
          onPick={(name) => go(serviceHref(name))}
        />
      )}

      <div className="console-offset">
      <AppLayout
        navigationOpen={navOpen}
        onNavigationChange={({ detail }) => setNavOpen(detail.open)}
        navigation={
          <SideNavigation
            header={
              serviceHome
                ? {
                    text:
                      serviceHome === 'iam'
                        ? 'Identity and Access Management (IAM)'
                        : serviceLongName(serviceHome),
                    href: serviceBase,
                  }
                : undefined
            }
            activeHref={navActiveHref}
            items={serviceHome ? serviceNav() : navItems()}
            onFollow={({ detail }) => {
              if (detail.href.startsWith('http') || detail.href === '#') return
              go(detail.href)
            }}
          />
        }
        breadcrumbs={
          <BreadcrumbGroup
            ariaLabel="Breadcrumb group"
            items={[{ text: 'Home', href: consoleUrl('/') }, ...breadcrumbs]}
            onFollow={({ detail }) => {
              if (detail.href.startsWith('http')) return
              go(detail.href)
            }}
          />
        }
        content={
          <div className="page-enter" key={location.pathname}>
            <PageGuide />
            {children}
          </div>
        }
        toolsHide
      />
      </div>
    </>
  )
}
