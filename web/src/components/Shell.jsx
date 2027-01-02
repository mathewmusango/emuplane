import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Activity,
  Archive,
  BarChart3,
  Bell,
  Box as BoxIcon,
  Compass,
  Database,
  Download,
  FileBadge,
  FileText,
  Files,
  Folder,
  GitBranch,
  Globe,
  House,
  Info,
  KeyRound,
  Lock,
  LayoutDashboard,
  Grip,
  Layers,
  Network,
  Package,
  Plug,
  Plus,
  ScrollText,
  Search,
  Settings,
  Share2,
  Shield,
  SlidersHorizontal,
  Table2,
  Terminal,
  Upload,
  User,
  Users,
  Zap,
} from 'lucide-react'
import AppLayout from '@cloudscape-design/components/app-layout'
import PageGuide from './PageGuide'
import BreadcrumbGroup from '@cloudscape-design/components/breadcrumb-group'
import SideNavigation from '@cloudscape-design/components/side-navigation'
import { useSession } from '../context'
import { useCloudShell } from './CloudShellProvider'
import { api } from '../api'
import { useThemeMode } from './themeToggle'
import TopBar from './TopBar'
import { useNavCollapsed, useRecent } from '../prefs'
import { serviceLongName } from '../serviceLabels'
import { serviceHref } from '../serviceRoutes'
import { consoleServices } from '../serviceCatalogue'
import { consoleBase, consoleRoute, consoleUrl } from '../consoleUrl'
import { openTab } from '../openTab'
import { hasServiceIcon } from '../serviceIcons'
import { supports } from '../emulatorSupport'
import ServicesMenu from './ServicesMenu'
import CloudShellPanel from './CloudShellPanel'
import TourHost from './Tour'

// About sits under every service list, on every page; the account is in the account menu and
// on the Organizations pages, which own This AWS account.
const accountItems = () => [{ type: 'link', text: 'About', href: '/about' }]

// Services the page's flow points at; each opens in a new tab so the page stays put.
const RELATED_SERVICES = {
  cloudformation: [{ label: 'Amazon S3', service: 's3' }],
  cloudwatch: [{ label: 'AWS KMS', service: 'kms' }],
}

const relatedServices = (serviceHome, region = '') => {
  const related = RELATED_SERVICES[serviceHome]
  if (!related?.length) return []
  return [
    { type: 'divider' },
    {
      type: 'section',
      text: 'Related services',
      items: related.map((item) => {
        const base = serviceHref(item.service)
        const href = region
          ? `${base}${base.includes('?') ? '&' : '?'}region=${encodeURIComponent(region)}`
          : base
        return {
          type: 'link',
          text: item.label,
          href: `${window.location.origin}${consoleUrl(href)}`,
          external: true,
          externalIconAriaLabel: 'Opens in a new tab',
          icon: navIcon(href),
        }
      }),
    },
  ]
}

const navItems = () => [
  { type: 'link', text: 'Home', href: '/' },
  { type: 'link', text: 'All services', href: '/services' },
  { type: 'divider' },
  ...accountItems(),
]

const NAV_ICONS = {
  '/': House,
  '/services': Grip,
  '/Account': User,
  '/about': Info,
  '/s3/home': Folder,
  '/s3/table-buckets': Table2,
  '/s3/files': Files,
  '/s3/access-points': Share2,
  '/iam/dashboard': LayoutDashboard,
  '/iam/roles': Shield,
  '/iam/policies': ScrollText,
  '/iam/users': User,
  '/iam/groups': Users,
  '/iam/providers': KeyRound,
  '/iam/server-certificates': FileBadge,
  '/iam/settings': Settings,
  '/iam/report': FileText,
  '/ecr/home': Package,
  '/ecr/registry': Settings,
  '/route53/home': Globe,
  '/route53/create': Plus,
  '/monitoring/home': BarChart3,
  '/monitoring/alarms': Bell,
  '/monitoring/dashboards': LayoutDashboard,
  '/cloudwatch/home': BarChart3,
  '/cloudwatch/log-groups': ScrollText,
  '/cloudwatch/logs-insights': Search,
  '/cloudwatch/log-analytics': Search,
  '/cloudwatch/log-anomalies': Activity,
  '/cloudwatch/settings/logs/transformer-policies': Settings,
  '/cloudwatch/log-delivery': Upload,
  '/cloudwatch/metrics': BarChart3,
  '/cloudwatch/query-studio': Search,
  '/cloudwatch/explorer': Search,
  '/cloudwatch/streams': Activity,
  '/cloudwatch/alarms': Bell,
  '/cloudwatch/dashboards': LayoutDashboard,
  '/lambda/home': Zap,
  '/lambda/create': Plus,
  '/lambda/layers': Layers,
  '/dynamodb/home': LayoutDashboard,
  '/dynamodb/tables': Table2,
  '/dynamodb/explore': Search,
  '/dynamodb/partiql': Terminal,
  '/dynamodb/backups': Archive,
  '/dynamodb/exports': Upload,
  '/dynamodb/imports': Download,
  '/dynamodb/integrations': Plug,
  '/dynamodb/settings': Settings,
  '/elasticache/home': Database,
  '/apigateway/home': Network,
  '/elasticache/serverless': Database,
  '/elasticache/replication-groups': GitBranch,
  '/elasticache/snapshots': Archive,
  '/elasticache/subnet-groups': Network,
  '/elasticache/parameter-groups': SlidersHorizontal,
  '/elasticache/users': User,
  '/elasticache/user-groups': Users,
  '/elasticache/events': Activity,
  '/cloudfront/home': Network,
  '/cloudfront/policies': ScrollText,
  '/cloudfront/functions': Zap,
  '/cloudfront/origin-access': KeyRound,
  '/logs/home': ScrollText,
  '/logs/groups': ScrollText,
  '/acm/home': FileBadge,
  '/secretsmanager/home': Lock,
  '/kms/home': KeyRound,
  '/kms/keys': KeyRound,
  '/kms/aws-managed': Shield,
  '/kms/shared': Users,
  '/kms/custom-key-stores/cloudhsm': Database,
  '/kms/custom-key-stores/external': Settings,
  '/ec2/home': LayoutDashboard,
  '/ec2/instances': Activity,
  '/ec2/launch-instance': Plus,
  '/ec2/instance-types': Table2,
  '/ec2/launch-templates': Files,
  '/ec2/spot-requests': Zap,
  '/ec2/capacity-reservations': Archive,
  '/ec2/amis': Package,
  '/ec2/key-pairs': KeyRound,
  '/ec2/placement-groups': Layers,
  '/ec2/network-interfaces': Plug,
  '/ec2/security-groups': Shield,
  '/ec2/elastic-ips': Globe,
  '/ec2/settings': Settings,
  '/vpc/home': LayoutDashboard,
  '/vpc/vpcs': Network,
  '/vpc/subnets': Network,
  '/vpc/route-tables': Share2,
  '/vpc/internet-gateways': Globe,
  '/vpc/egress-only-internet-gateways': Globe,
  '/vpc/nat-gateways': Network,
  '/vpc/network-acls': Shield,
  '/vpc/peering-connections': Share2,
  '/vpc/dhcp-options': SlidersHorizontal,
  '/vpc/elastic-ips': Globe,
  '/vpc/prefix-lists': ScrollText,
  '/vpc/flow-logs': FileText,
  '/vpc/security-groups': Shield,
  '/vpc/endpoints': Plug,
  '/vpc/vpn-gateways': Lock,
  '/vpc/vpn-connections': Lock,
  '/vpc/customer-gateways': Lock,
  '/vpc/transit-gateways': GitBranch,
  '/vpc/verified-access': Shield,
  '/vpc/settings': Settings,
  '/organizations/home': Folder,
  '/organizations/create': Plus,
  '/organizations/account': User,
  '/organizations/accounts': Users,
  '/organizations/policies': ScrollText,
  '/organizations/settings': Settings,
  '/organizations/invitations': FileText,
}

const navIcon = (href) => {
  const Icon = NAV_ICONS[href] || BoxIcon
  return (
    <span className="side-nav-icon">
      <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
    </span>
  )
}

// A link the browser follows itself (new tab, middle click) names the console prefix; the router
// strips it again, so one spelling of a path serves both.
const withBase = (href) => {
  if (!href || typeof href !== 'string' || href.startsWith('http') || href === '#') return href
  const base = consoleBase()
  return base && (href === base || href.startsWith(`${base}/`)) ? href : consoleUrl(href)
}

// SideNavigation needs an icon on every link to keep it visible in the collapsed rail.
const decorateNav = (items) => {
  const kept = items
    .map((item) => {
      if (item.type === 'link') {
        if (!supports(item.surface)) return null
        const next = item.icon ? item : { ...item, icon: navIcon(item.href) }
        return { ...next, href: withBase(item.href) }
      }
      if (item.items) {
        const nested = decorateNav(item.items)
        return nested.length ? { ...item, items: nested } : null
      }
      return item
    })
    .filter(Boolean)
  // A hidden surface leaves its divider behind, so dividers that meet or end the list go.
  return kept
    .filter((item, index) => {
      if (item.type !== 'divider') return true
      const previous = kept[index - 1]
      const next = kept[index + 1]
      return Boolean(previous) && previous.type !== 'divider' && Boolean(next)
    })
}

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

const ShellChromeContext = createContext(null)

// AppLayout draws the navigation column at its navigationWidth plus a 1px divider.
const NAV_WIDTH = { open: 280, rail: 68 }

function ShellChrome({ activeHref, breadcrumbs = [], children }) {
  const navigate = useNavigate()
  const location = useLocation()
  const { meta, me, account, region, setRegion } = useSession()
  const accountRow = meta?.accounts?.find((item) => item.account_id === account)
  const { addRecent } = useRecent(account)
  const { dark, toggle: toggleTheme } = useThemeMode()
  const { collapsed: navCollapsed, setCollapsed: setNavCollapsed } = useNavCollapsed()
  const navWidth = navCollapsed ? NAV_WIDTH.rail : NAV_WIDTH.open
  const [catalogue, setCatalogue] = useState(null)
  const [servicesOpen, setServicesOpen] = useState(false)
  const cloudShell = useCloudShell()
  const fullShell = location.pathname === '/shell/full'
  const onShell = location.pathname === '/shell' || fullShell
  const toggleShell = () => {
    cloudShell?.setPanelOpen?.(onShell ? false : !cloudShell?.panelOpen)
    if (onShell) cloudShell?.setMinimized?.(false)
  }

  useEffect(() => {
    loadCatalogue().then(setCatalogue).catch(() => setCatalogue(null))
  }, [])

  useEffect(() => {
    setServicesOpen(false)
  }, [location.pathname])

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
    navigate(consoleRoute(href))
  }

  // Cloudscape's follow events are cancelable: prevent the anchor's own, full-page navigation
  // and let the router change the page inside the mounted shell.
  const follow = (event) => {
    const href = event.detail?.href
    if (!href || href === '#') return
    if (href.startsWith('http')) {
      if (event.detail?.external) {
        event.preventDefault()
        openTab(href)
      }
      return
    }
    event.preventDefault()
    go(href)
  }

  // On `/<service>/home` the sidebar is the service's own; S3 hangs more pages off that nav (create, bucket types, files tabs).
  const serviceHome = (() => {
    const parts = location.pathname.split('/').filter(Boolean)
    if (parts[0] === 'logs' || parts[0] === 'monitoring') return 'cloudwatch'
    if (['s3', 'iam', 'ecr', 'dynamodb', 'lambda', 'cloudwatch', 'elasticache', 'acm', 'apigateway', 'route53', 'cloudfront', 'cloudformation', 'secretsmanager', 'kms', 'ec2', 'vpc', 'organizations'].includes(parts[0])) return parts[0]
    return parts.length === 2 && (parts[1] === 'home' || parts[1] === 'create')
      ? parts[0]
      : ''
  })()
  const resourceNavLabel = {
    apigateway: 'APIs',
    dynamodb: 'Tables',
    lambda: 'Functions',
    cloudwatch: 'Log groups',
    elasticache: 'Caches',
    acm: 'Certificates',
    secretsmanager: 'Secrets',
    kms: 'Keys',
    route53: 'Hosted zones',
    ec2: 'Instances',
    vpc: 'VPCs',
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
      return activeHref || location.pathname
    }
    if (serviceHome === 'ecr') {
      return location.pathname === '/ecr/registry' ? '/ecr/registry' : serviceBase
    }
    if (serviceHome === 'cloudfront') {
      if (location.pathname.startsWith('/cloudfront/policies')) return '/cloudfront/policies'
      if (location.pathname.startsWith('/cloudfront/functions')) return '/cloudfront/functions'
      if (location.pathname.startsWith('/cloudfront/origin-access')) return '/cloudfront/origin-access'
      return serviceBase
    }
    if (serviceHome === 'monitoring') {
      if (location.pathname.startsWith('/monitoring/alarms')) return '/monitoring/alarms'
      if (location.pathname.startsWith('/monitoring/dashboards')) return '/monitoring/dashboards'
      return '/monitoring/home'
    }
    if (serviceHome === 'cloudwatch') {
      if (location.pathname.startsWith('/cloudwatch/log-groups')) return '/cloudwatch/log-groups'
      if (location.pathname.startsWith('/logs/')) return '/cloudwatch/log-groups'
      if (location.pathname.startsWith('/cloudwatch/log-analytics')) return '/cloudwatch/log-analytics'
      if (location.pathname.startsWith('/cloudwatch/logs-insights')) return '/cloudwatch/logs-insights'
      if (location.pathname.startsWith('/cloudwatch/log-anomalies')) return '/cloudwatch/log-anomalies'
      if (location.pathname.startsWith('/cloudwatch/log-delivery')) return '/cloudwatch/log-delivery'
      if (location.pathname.startsWith('/cloudwatch/settings/logs')) return '/cloudwatch/settings/logs/transformer-policies'
      if (location.pathname.startsWith('/cloudwatch/query-studio')) return '/cloudwatch/query-studio'
      if (location.pathname.startsWith('/cloudwatch/metrics')) return '/cloudwatch/metrics'
      if (location.pathname.startsWith('/cloudwatch/explorer')) return '/cloudwatch/explorer'
      if (location.pathname.startsWith('/cloudwatch/streams')) return '/cloudwatch/streams'
      if (location.pathname.startsWith('/monitoring/alarms')) return '/cloudwatch/alarms'
      if (location.pathname.startsWith('/monitoring/dashboards')) return '/cloudwatch/dashboards'
      if (location.pathname.startsWith('/monitoring/')) return '/cloudwatch/metrics'
      if (location.pathname.startsWith('/cloudwatch/alarms')) return '/cloudwatch/alarms'
      if (location.pathname.startsWith('/cloudwatch/dashboards')) return '/cloudwatch/dashboards'
      return '/cloudwatch/home'
    }
    if (serviceHome === 'lambda') {
      if (location.pathname.startsWith('/lambda/layers')) return '/lambda/layers'
      if (location.pathname === '/lambda/create') return '/lambda/create'
      return serviceBase
    }
    if (serviceHome === 'route53') {
      return location.pathname === '/route53/create' ? '/route53/create' : serviceBase
    }
    if (serviceHome === 'kms' || serviceHome === 'ec2' || serviceHome === 'vpc') {
      return activeHref || location.pathname
    }
    if (serviceHome === 'organizations') {
      if (activeHref) return activeHref
      if (location.pathname.startsWith('/organizations/policies')) return '/organizations/policies'
      if (location.pathname.startsWith('/organizations/accounts')) return '/organizations/accounts'
      if (location.pathname.startsWith('/organizations/settings')) return '/organizations/settings'
      if (location.pathname.startsWith('/organizations/invitations')) {
        return '/organizations/invitations'
      }
      if (location.pathname.startsWith('/organizations/home')) return '/organizations/home'
      return location.pathname
    }
    if (serviceHome === 'cloudformation') {
      if (activeHref) return activeHref
      if (location.pathname.startsWith('/cloudformation/stacks')) return '/cloudformation/home'
      return location.pathname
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
    if (serviceHome === 'cloudwatch') {
      return [
        { type: 'link', text: 'Overview', href: '/cloudwatch/home' },
        { type: 'link', text: 'Dashboards', href: '/cloudwatch/dashboards' },
        { type: 'link', text: 'Alarms', href: '/cloudwatch/alarms' },
        {
          type: 'section',
          text: 'Logs',
          items: [
            { type: 'link', text: 'Log management', href: '/cloudwatch/log-groups' },
            { type: 'link', text: 'Log analytics', href: '/cloudwatch/log-analytics' },
            {
              type: 'link',
              text: 'Log anomalies',
              href: '/cloudwatch/log-anomalies',
              surface: 'cloudwatch:log-anomalies',
            },
          ],
        },
        {
          type: 'section',
          text: 'Metrics',
          items: [
            {
              type: 'link',
              text: 'Query Studio',
              href: '/cloudwatch/query-studio',
              surface: 'cloudwatch:query-studio',
            },
            { type: 'link', text: 'Classic metrics', href: '/cloudwatch/metrics' },
            {
              type: 'link',
              text: 'Explorer',
              href: '/cloudwatch/explorer',
              surface: 'cloudwatch:metric-explorer',
            },
            {
              type: 'link',
              text: 'Streams',
              href: '/cloudwatch/streams',
              surface: 'cloudwatch:metric-streams',
            },
          ],
        },
        {
          type: 'section',
          text: 'Setup',
          items: [
            {
              type: 'link',
              text: 'Settings',
              href: '/cloudwatch/settings/logs/transformer-policies',
              surface: 'cloudwatch:transformers',
            },
          ],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        ...relatedServices('cloudwatch', region),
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
    if (serviceHome === 'route53') {
      return [
        {
          type: 'section',
          text: 'Hosted zones',
          items: [
            { type: 'link', text: 'Hosted zones', href: serviceBase },
            { type: 'link', text: 'Create hosted zone', href: '/route53/create' },
          ],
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
    if (serviceHome === 'acm') {
      return [
        { type: 'link', text: 'Certificates', href: '/acm/home' },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'cloudformation') {
      return [
        { type: 'link', text: 'Stacks', href: '/cloudformation/home' },
        {
          type: 'link',
          text: 'Stack refactors',
          href: '/cloudformation/stack-refactors',
          surface: 'cloudformation:stack-refactors',
        },
        { type: 'divider' },
        { type: 'link', text: 'StackSets', href: '/cloudformation/stack-sets' },
        { type: 'link', text: 'Exports', href: '/cloudformation/exports' },
        { type: 'divider' },
        {
          type: 'link',
          text: 'IaC generator',
          href: '/cloudformation/iac-generator',
          surface: 'cloudformation:iac-generator',
        },
        {
          type: 'link',
          text: 'Template studio',
          href: '/cloudformation/templates',
        },
        { type: 'divider' },
        {
          type: 'link',
          text: 'Hooks overview',
          href: '/cloudformation/hooks',
          surface: 'cloudformation:hooks',
        },
        {
          type: 'link',
          text: 'Invocation summary',
          href: '/cloudformation/hooks/invocations',
          surface: 'cloudformation:hooks',
        },
        {
          type: 'link',
          text: 'Hooks',
          href: '/cloudformation/hooks/controls',
          surface: 'cloudformation:hooks',
        },
        { type: 'divider' },
        {
          type: 'section',
          text: 'Registry',
          items: [
            {
              type: 'link',
              text: 'Public extensions',
              href: '/cloudformation/registry/public-extensions',
              surface: 'cloudformation:registry',
            },
            {
              type: 'link',
              text: 'Activated extensions',
              href: '/cloudformation/registry/activated-extensions',
              surface: 'cloudformation:registry',
            },
            {
              type: 'link',
              text: 'Publisher',
              href: '/cloudformation/registry/publisher',
              surface: 'cloudformation:registry',
            },
          ],
        },
        { type: 'divider' },
        {
          type: 'link',
          text: 'Spotlight',
          href: '/cloudformation/spotlight',
          surface: 'cloudformation:spotlight',
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        ...relatedServices('cloudformation', region),
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'secretsmanager') {
      return [
        {
          type: 'section',
          text: 'Secrets',
          items: [{ type: 'link', text: 'Secrets', href: '/secretsmanager/home' }],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'kms') {
      return [
        { type: 'link', text: 'AWS managed keys', href: '/kms/aws-managed' },
        { type: 'link', text: 'Customer managed keys', href: '/kms/keys' },
        { type: 'link', text: 'Keys shared with me', href: '/kms/shared' },
        {
          type: 'section',
          text: 'Custom key stores',
          items: [
            { type: 'link', text: 'AWS CloudHSM key stores', href: '/kms/custom-key-stores/cloudhsm' },
            { type: 'link', text: 'External key stores', href: '/kms/custom-key-stores/external' },
          ],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'organizations') {
      const organization = meta?.me?.organization
      return [
        { type: 'link', text: 'This AWS account', href: '/organizations/account' },
        // An account with no organization sees Invitations, as AWS shows it; a member does not.
        ...(organization
          ? []
          : [{ type: 'link', text: 'Invitations', href: '/organizations/invitations' }]),
        ...(organization
          ? [
              { type: 'link', text: 'AWS accounts', href: '/organizations/accounts' },
              { type: 'link', text: 'Policies', href: '/organizations/policies' },
              { type: 'link', text: 'Settings', href: '/organizations/settings' },
            ]
          : []),
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'cloudfront') {
      return [
        { type: 'link', text: 'Distributions', href: '/cloudfront/home' },
        { type: 'link', text: 'Policies', href: '/cloudfront/policies' },
        { type: 'link', text: 'Functions', href: '/cloudfront/functions' },
        { type: 'link', text: 'Origin access', href: '/cloudfront/origin-access' },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'apigateway') {
      return [
        {
          type: 'section',
          text: 'APIs',
          items: [{ type: 'link', text: 'APIs', href: '/apigateway/home' }],
        },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'ec2') {
      return [
        { type: 'link', text: 'Dashboard', href: '/ec2/home' },
        {
          type: 'section',
          text: 'Instances',
          items: [
            { type: 'link', text: 'Instances', href: '/ec2/instances' },
            { type: 'link', text: 'Launch instance', href: '/ec2/launch-instance' },
            { type: 'link', text: 'Instance types', href: '/ec2/instance-types' },
            { type: 'link', text: 'Launch templates', href: '/ec2/launch-templates' },
            { type: 'link', text: 'Spot requests', href: '/ec2/spot-requests' },
            { type: 'link', text: 'Capacity reservations', href: '/ec2/capacity-reservations' },
          ],
        },
        {
          type: 'section',
          text: 'Images',
          items: [{ type: 'link', text: 'AMIs', href: '/ec2/amis' }],
        },
        {
          type: 'section',
          text: 'Network & security',
          items: [
            { type: 'link', text: 'Network interfaces', href: '/ec2/network-interfaces' },
            { type: 'link', text: 'Security groups', href: '/ec2/security-groups' },
            { type: 'link', text: 'Elastic IPs', href: '/ec2/elastic-ips' },
            { type: 'link', text: 'Placement groups', href: '/ec2/placement-groups' },
            { type: 'link', text: 'Key pairs', href: '/ec2/key-pairs' },
          ],
        },
        { type: 'link', text: 'Settings', href: '/ec2/settings' },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
    }
    if (serviceHome === 'vpc') {
      return [
        { type: 'link', text: 'VPC dashboard', href: '/vpc/home' },
        {
          type: 'section',
          text: 'Virtual private cloud',
          items: [
            { type: 'link', text: 'Your VPCs', href: '/vpc/vpcs' },
            { type: 'link', text: 'Subnets', href: '/vpc/subnets' },
            { type: 'link', text: 'Route tables', href: '/vpc/route-tables' },
            { type: 'link', text: 'Internet gateways', href: '/vpc/internet-gateways' },
            { type: 'link', text: 'Egress-only internet gateways', href: '/vpc/egress-only-internet-gateways' },
            { type: 'link', text: 'DHCP option sets', href: '/vpc/dhcp-options' },
            { type: 'link', text: 'Elastic IPs', href: '/vpc/elastic-ips' },
            { type: 'link', text: 'Managed prefix lists', href: '/vpc/prefix-lists' },
            { type: 'link', text: 'NAT gateways', href: '/vpc/nat-gateways' },
            { type: 'link', text: 'Peering connections', href: '/vpc/peering-connections' },
            { type: 'link', text: 'Flow logs', href: '/vpc/flow-logs' },
          ],
        },
        {
          type: 'section',
          text: 'Security',
          items: [
            { type: 'link', text: 'Network ACLs', href: '/vpc/network-acls' },
            { type: 'link', text: 'Security groups', href: '/vpc/security-groups' },
          ],
        },
        {
          type: 'section',
          text: 'PrivateLink and Lattice',
          items: [{ type: 'link', text: 'Endpoints', href: '/vpc/endpoints' }],
        },
        {
          type: 'section',
          text: 'Virtual private network (VPN)',
          items: [
            { type: 'link', text: 'Customer gateways', href: '/vpc/customer-gateways' },
            { type: 'link', text: 'Virtual private gateways', href: '/vpc/vpn-gateways' },
            { type: 'link', text: 'Site-to-Site VPN connections', href: '/vpc/vpn-connections' },
          ],
        },
        {
          type: 'section',
          text: 'AWS Verified Access',
          items: [{ type: 'link', text: 'Verified Access', href: '/vpc/verified-access' }],
        },
        {
          type: 'section',
          text: 'Transit gateways',
          items: [{ type: 'link', text: 'Transit gateways', href: '/vpc/transit-gateways' }],
        },
        { type: 'link', text: 'Settings', href: '/vpc/settings' },
        { type: 'divider' },
        { type: 'link', text: 'All services', href: '/services' },
        { type: 'divider' },
        ...accountItems(),
      ]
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
  // Services AWS runs globally: the console shows Global instead of a region.
  const GLOBAL_ROUTES = [/^\/iam(\/|$)/, /^\/Account$/, /^\/about$/, /^\/credentials$/, /^\/sts(\/|$)/, /^\/organizations(\/|$)/]
  const regionGlobal = GLOBAL_ROUTES.some((pattern) => pattern.test(location.pathname))

  const REGION_FIXED = [
    /^\/ecr\/repositories\/[^/]+$/,
    /^\/s3\/buckets\/[^/]+$/,
    /^\/s3\/table-buckets\/[^/]+$/,
    /^\/s3\/files\/[^/]+/,
    /^\/dynamodb\/tables\/[^/]+$/,
    /^\/lambda\/functions\/[^/]+$/,
    /^\/lambda\/layers\/[^/]+/,
    /^\/logs\/groups\/[^/]+$/,
    /^\/cloudwatch\/log-groups\/[^/]+$/,
    /^\/cloudwatch\/log-groups\/[^/]+\/streams\/[^/]+$/,
    /^\/elasticache\/caches\/[^/]+$/,
    /^\/elasticache\/replication-groups\/[^/]+$/,
    /^\/elasticache\/serverless\/[^/]+$/,
    /^\/elasticache\/parameter-groups\/[^/]+$/,
    /^\/apigateway\/apis\/[^/]+$/,
    /^\/route53\/hosted-zones\/[^/]+$/,
    /^\/cloudfront\/distributions\/[^/]+$/,
    /^\/cloudfront\/functions\/[^/]+$/,
    /^\/secretsmanager\/secrets\/[^/]+$/,
    /^\/cloudformation\/stacks\/[^/]+$/,
    /^\/kms\/keys\/[^/]+$/,
    /^\/ec2\/instances\/[^/]+$/,
    /^\/ec2\/launch-templates\/[^/]+$/,
    /^\/vpc\/vpcs\/[^/]+$/,
    /^\/vpc\/route-tables\/[^/]+$/,
    /^\/vpc\/network-acls\/[^/]+$/,
    /^\/vpc\/security-groups\/[^/]+$/,
    /^\/vpc\/transit-gateways\/[^/]+$/,
  ]
  const exploreTable = new URLSearchParams(location.search).get('table')
  const regionFixed =
    (location.pathname === '/dynamodb/explore' && Boolean(exploreTable)) ||
    REGION_FIXED.some((pattern) => pattern.test(location.pathname))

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

  return (
    <div className="console-shell">
      <TopBar
        me={me}
        account={account}
        accountName={accountRow?.name || ''}
        accountAlias={accountRow?.alias || meta?.me?.alias || ''}
        accountColor={meta?.me?.color || accountRow?.color || ''}
        regions={meta?.regions || []}
        region={region}
        regionFixed={regionFixed}
        regionGlobal={regionGlobal}
        onRegion={changeRegion}
        serviceNames={serviceNames}
        servicesOpen={servicesOpen}
        onToggleServices={() => setServicesOpen((open) => !open)}
        onCloseServices={() => setServicesOpen(false)}
        onPickService={(name) => {
          setServicesOpen(false)
          go(serviceHref(name))
        }}
        onNavigate={(href) => {
          setServicesOpen(false)
          go(href)
        }}
        dark={dark}
        onToggleTheme={toggleTheme}
        shellOpen={Boolean(cloudShell?.panelOpen)}
        onToggleShell={toggleShell}
      />

      {servicesOpen && (
        <ServicesMenu
          names={serviceNames}
          account={account}
          onClose={() => setServicesOpen(false)}
          onPick={(name) => go(serviceHref(name))}
        />
      )}

      {fullShell ? (
        <div className="cloudshell-host">
          <div className="page-enter" key={location.pathname}>
            {children}
          </div>
        </div>
      ) : (
      <div className="console-offset">
      <AppLayout
        className={`console-layout${navCollapsed ? ' console-layout--collapsed' : ''}`}
        headerSelector="#topbar"
        footerSelector="#console-footer"
        contentType="table"
        disableBodyScroll
        navigationHide={fullShell}
        navigationOpen={!fullShell}
        navigationWidth={navWidth}
        onNavigationChange={() => setNavCollapsed(!navCollapsed)}
        ariaLabels={{
          navigation: 'Console navigation',
          navigationClose: navCollapsed ? 'Expand navigation' : 'Collapse navigation',
          navigationToggle: 'Expand navigation',
        }}
        navigation={
          fullShell ? undefined : (
          <SideNavigation
            className="side-nav"
            collapsed={navCollapsed}
            header={
              serviceHome
                ? {
                    text:
                      serviceHome === 'iam'
                        ? 'Identity and Access Management (IAM)'
                        : serviceLongName(serviceHome),
                    href: withBase(serviceBase),
                  }
                : undefined
            }
            activeHref={navActiveHref ? withBase(navActiveHref) : undefined}
            items={decorateNav(serviceHome ? serviceNav() : navItems())}
            onFollow={follow}
          />
          )
        }
        breadcrumbs={
          fullShell ? undefined : (
          <BreadcrumbGroup
            ariaLabel="Breadcrumb group"
            items={[{ text: 'Home', href: consoleUrl('/') }, ...breadcrumbs].map((item) => ({
              ...item,
              href: withBase(item.href),
            }))}
            onFollow={follow}
          />
          )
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
      )}

      <footer id="console-footer" className="console-footer" aria-label="Console footer">
        <div className="console-footer__entries">
          <Link
            to="/traffic"
            className="console-footer__entry"
            aria-label="Request inspector"
            data-tour="footer-traffic"
          >
            <Activity size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Request inspector</span>
          </Link>
          <button
            type="button"
            className="console-footer__entry"
            aria-label="CloudShell"
            data-tour="footer-shell"
            onClick={toggleShell}
          >
            <Terminal size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>CloudShell</span>
            {cloudShell?.session && (
              <span className="console-footer__live" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            className="console-footer__entry"
            aria-label="Take the tour"
            data-tour="footer-tour"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('emuplane:tour', { detail: { id: 'onboarding' } }),
              )
            }
          >
            <Compass size={16} strokeWidth={1.8} aria-hidden="true" />
            <span>Take the tour</span>
          </button>
        </div>
        {cloudShell?.session && !cloudShell.panelOpen && (!onShell || cloudShell.minimized) && (
          <div className="console-footer__shell" role="region" aria-label="CloudShell minimized">
            <span className="console-footer__shell-text">
              CloudShell · {cloudShell.session.account} · {cloudShell.session.region}
            </span>
            <button
              type="button"
              className="console-footer__entry"
              onClick={() => {
                if (onShell) cloudShell.setMinimized?.(false)
                else cloudShell.setPanelOpen?.(true)
              }}
            >
              Restore
            </button>
            <button type="button" className="console-footer__entry" onClick={cloudShell.end}>
              End
            </button>
          </div>
        )}
        <div className="console-footer__meta">
          © {new Date().getFullYear()} Emuplane {meta?.version || 'dev'} · a local emulator
          frontend, not affiliated with Amazon Web Services
        </div>
      </footer>

      <CloudShellPanel />
      <TourHost />
    </div>
  )
}

// One persistent shell for the routed pages: the chrome stays mounted while the page content changes.
export function ShellHost({ children }) {
  const location = useLocation()
  const [chrome, setChrome] = useState({ activeHref: undefined, breadcrumbs: [] })
  const update = useCallback((next) => {
    setChrome((current) =>
      current.activeHref === next.activeHref &&
      JSON.stringify(current.breadcrumbs) === JSON.stringify(next.breadcrumbs)
        ? current
        : { activeHref: next.activeHref, breadcrumbs: next.breadcrumbs },
    )
  }, [])
  if (
    location.pathname === '/login' ||
    location.pathname === '/signin' ||
    location.pathname === '/switch-role' ||
    (location.pathname.startsWith('/ec2/instances/') && location.pathname.endsWith('/connect'))
  ) {
    return <>{children}</>
  }
  return (
    <ShellChromeContext.Provider value={update}>
      <ShellChrome activeHref={chrome.activeHref} breadcrumbs={chrome.breadcrumbs}>
        {children}
      </ShellChrome>
    </ShellChromeContext.Provider>
  )
}

export function Shell({ activeHref, breadcrumbs = [], children }) {
  const update = useContext(ShellChromeContext)
  useLayoutEffect(() => {
    if (update) update({ activeHref, breadcrumbs })
  }, [update, activeHref, breadcrumbs])
  if (update) return <>{children}</>
  return (
    <ShellChrome activeHref={activeHref} breadcrumbs={breadcrumbs}>
      {children}
    </ShellChrome>
  )
}
