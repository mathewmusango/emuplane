import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import ErrorBoundary from '@cloudscape-design/components/error-boundary'
import Dashboard from './pages/Dashboard'
import Services from './pages/Services'
import ServiceCatalogue from './pages/ServiceCatalogue'
import Resources from './pages/Resources'
import CreateBucket from './pages/CreateBucket'
import S3Section from './pages/S3Section'
import { S3TableBucketDetail } from './pages/S3Tables'
import { S3FileAccessPointDetail, S3FileSystemDetail } from './pages/S3Files'
import IAMSection from './pages/IAMSection'
import {
  IAMGroupDetail,
  IAMInstanceProfiles,
  IAMPolicyDetail,
  IAMRoleDetail,
  IAMServerCertificates,
  IAMUserDetail,
} from './pages/IAMDetail'
import BucketDetail from './pages/BucketDetail'
import AccessPoints from './pages/AccessPoints'
import CreateAccessPoint from './pages/CreateAccessPoint'
import { ECRCreate, ECRRegistry, ECRRepository, ECRRepositories } from './pages/ECR'
import { LambdaFunctions, LambdaLayers, LambdaLayer } from './pages/Lambda'
import { LambdaCreate } from './pages/LambdaCreate'
import { LambdaFunction } from './pages/LambdaFunction'
import { LogGroups, LogGroup } from './pages/Logs'
import { Route53Create, Route53HostedZone, Route53HostedZones } from './pages/Route53'
import { MonitoringAlarms, MonitoringDashboards, MonitoringMetrics } from './pages/Monitoring'
import {
  DynamoDBBackups,
  DynamoDBCreate,
  DynamoDBDashboard,
  DynamoDBExplore,
  DynamoDBExports,
  DynamoDBImports,
  DynamoDBIntegrations,
  DynamoDBPartiQL,
  DynamoDBSettings,
  DynamoDBTable,
  DynamoDBTables,
} from './pages/DynamoDB'
import {
  ElastiCacheCache,
  ElastiCacheCaches,
  ElastiCacheCreate,
  ElastiCacheEvents,
  ElastiCacheParameterGroup,
  ElastiCacheParameterGroups,
  ElastiCacheReplicationGroup,
  ElastiCacheReplicationGroups,
  ElastiCacheServerless,
  ElastiCacheServerlessCache,
  ElastiCacheSnapshots,
  ElastiCacheSubnetGroups,
  ElastiCacheUserGroups,
  ElastiCacheUsers,
} from './pages/ElastiCache'
import {
  ACMCertificateDetail,
  ACMCertificates,
  ACMImportCertificate,
  ACMRequestCertificate,
} from './pages/ACM'
import { APIGatewayApis, APIGatewayApi } from './pages/APIGateway'
import Account from './pages/Account'
import SecurityCredentials from './pages/SecurityCredentials'
import About from './pages/About'
import Traffic from './pages/Traffic'
import CloudShell from './pages/CloudShell'
import SignIn from './pages/SignIn'
import {
  CloudFrontDistribution,
  CloudFrontDistributions,
  CloudFrontFunction,
  CloudFrontFunctions,
  CloudFrontOriginAccess,
  CloudFrontPolicies,
} from './pages/CloudFront'
import { ShellHost } from './components/Shell'
import { useSession } from './context'

/** The console's service path is `/<service>/home?region=<region>`; the old `/resources/<service>` path redirects into it. */
function ServiceRedirect() {
  const { service = 's3' } = useParams()
  const { region } = useSession()
  return <Navigate to={`/${service}/home?region=${region}`} replace />
}

export default function App() {
  return (
    <ErrorBoundary onError={({ error }) => console.error('ministack console:', error)}>
      <ShellHost>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/services" element={<Services />} />
        {/* Every service the emulator answers, audited against the console's surfaces; read-only. */}
        <Route path="/services/catalogue" element={<ServiceCatalogue />} />
        <Route path="/resources" element={<Navigate to="/services" replace />} />
        {/* S3's create is its own page: one form applies region, ownership, access, versioning, tags, encryption and Object Lock. */}
        <Route path="/s3/create" element={<CreateBucket />} />
        {/* S3 Tables and S3 Files are children of S3, so their pages hang off the S3 nav; directory and vector buckets are not pages. */}
        <Route path="/s3/table-buckets" element={<S3Section section="table-buckets" />} />
        <Route path="/s3/table-buckets/:name" element={<S3TableBucketDetail />} />
        <Route path="/s3/files" element={<S3Section section="files" />} />
        <Route path="/s3/files/:id" element={<S3FileSystemDetail />} />
        <Route path="/s3/files/:id/access-points/:accessPointId" element={<S3FileAccessPointDetail />} />
        {/* One bucket is its own page, with the tabs this instance backs. */}
        <Route path="/s3/buckets/:name" element={<BucketDetail />} />
        {/* Access points are S3 Control, so their pages hang off S3's nav; directory buckets have no backend here. */}
        <Route path="/s3/access-points" element={<AccessPoints />} />
        <Route path="/s3/access-points/create" element={<CreateAccessPoint />} />
        {/* ECR has its own pages: Repositories, Create repository, and one repository's images. */}
        <Route path="/ecr/home" element={<ECRRepositories />} />
        <Route path="/ecr/create" element={<ECRCreate />} />
        <Route path="/ecr/registry" element={<ECRRegistry />} />
        <Route path="/ecr/repositories/:name" element={<ECRRepository />} />
        {/* DynamoDB has its own pages: tables, Create table, and one table's tabs. */}
        <Route path="/dynamodb/home" element={<DynamoDBDashboard />} />
        <Route path="/dynamodb/tables" element={<DynamoDBTables />} />
        <Route path="/dynamodb/create" element={<DynamoDBCreate />} />
        <Route path="/dynamodb/tables/:name" element={<DynamoDBTable />} />
        <Route path="/dynamodb/explore" element={<DynamoDBExplore />} />
        <Route path="/dynamodb/partiql" element={<DynamoDBPartiQL />} />
        <Route path="/dynamodb/backups" element={<DynamoDBBackups />} />
        <Route path="/dynamodb/exports" element={<DynamoDBExports />} />
        <Route path="/dynamodb/imports" element={<DynamoDBImports />} />
        <Route path="/dynamodb/integrations" element={<DynamoDBIntegrations />} />
        <Route path="/dynamodb/settings" element={<DynamoDBSettings />} />
        {/* Lambda's function list, Create function, one function's tabs and the layer catalogue. */}
        <Route path="/lambda/home" element={<LambdaFunctions />} />
        <Route path="/lambda/create" element={<LambdaCreate />} />
        <Route path="/lambda/functions/:name" element={<LambdaFunction />} />
        <Route path="/lambda/layers" element={<LambdaLayers />} />
        <Route path="/lambda/layers/:name" element={<LambdaLayer />} />
        <Route path="/lambda/layers/:name/versions/:version" element={<LambdaLayer />} />
        {/* ElastiCache: caches, the Create cache wizard, replication groups and supporting pages. */}
        <Route path="/elasticache/home" element={<ElastiCacheCaches />} />
        <Route path="/elasticache/create" element={<ElastiCacheCreate />} />
        <Route path="/elasticache/caches/:name" element={<ElastiCacheCache />} />
        <Route path="/elasticache/replication-groups" element={<ElastiCacheReplicationGroups />} />
        <Route path="/elasticache/replication-groups/:name" element={<ElastiCacheReplicationGroup />} />
        <Route path="/elasticache/serverless" element={<ElastiCacheServerless />} />
        <Route path="/elasticache/serverless/:name" element={<ElastiCacheServerlessCache />} />
        <Route path="/elasticache/snapshots" element={<ElastiCacheSnapshots />} />
        <Route path="/elasticache/subnet-groups" element={<ElastiCacheSubnetGroups />} />
        <Route path="/elasticache/parameter-groups" element={<ElastiCacheParameterGroups />} />
        <Route path="/elasticache/parameter-groups/:name" element={<ElastiCacheParameterGroup />} />
        <Route path="/elasticache/users" element={<ElastiCacheUsers />} />
        <Route path="/elasticache/user-groups" element={<ElastiCacheUserGroups />} />
        <Route path="/elasticache/events" element={<ElastiCacheEvents />} />
        {/* ACM: the certificate list, the request and import forms, and one certificate's tabs. */}
        <Route path="/acm/home" element={<ACMCertificates />} />
        <Route path="/acm/request" element={<ACMRequestCertificate />} />
        <Route path="/acm/import" element={<ACMImportCertificate />} />
        <Route path="/acm/certificates/:arn" element={<ACMCertificateDetail />} />
        {/* API Gateway: APIs (HTTP, WebSocket and REST), and one API's routes, integrations, stages and deployments. */}
        <Route path="/apigateway/home" element={<APIGatewayApis />} />
        <Route path="/apigateway/apis/:id" element={<APIGatewayApi />} />
        {/* CloudFront: distributions, policies, functions and origin access controls. */}
        <Route path="/cloudfront/home" element={<CloudFrontDistributions />} />
        <Route path="/cloudfront/distributions/:id" element={<CloudFrontDistribution />} />
        <Route path="/cloudfront/policies" element={<CloudFrontPolicies />} />
        <Route path="/cloudfront/functions" element={<CloudFrontFunctions />} />
        <Route path="/cloudfront/functions/:name" element={<CloudFrontFunction />} />
        <Route path="/cloudfront/origin-access" element={<CloudFrontOriginAccess />} />
        {/* CloudWatch Logs: the groups, and one group's streams and events. */}
        <Route path="/logs/home" element={<LogGroups />} />
        <Route path="/logs/groups/:name" element={<LogGroup />} />
        {/* Route 53: hosted zones, create hosted zone and one zone's record sets, details and tags. */}
        <Route path="/route53/home" element={<Route53HostedZones />} />
        <Route path="/route53/create" element={<Route53Create />} />
        <Route path="/route53/hosted-zones/:id" element={<Route53HostedZone />} />
        {/* CloudWatch Metrics: metrics, alarms (metric and composite) and dashboards. */}
        <Route path="/monitoring/home" element={<MonitoringMetrics />} />
        <Route path="/monitoring/alarms" element={<MonitoringAlarms />} />
        <Route path="/monitoring/dashboards" element={<MonitoringDashboards />} />
        <Route path="/iam/dashboard" element={<IAMSection section="dashboard" />} />
        <Route path="/iam/users" element={<IAMSection section="users" />} />
        <Route path="/iam/users/:name" element={<IAMUserDetail />} />
        <Route path="/iam/groups" element={<IAMSection section="groups" />} />
        <Route path="/iam/groups/:name" element={<IAMGroupDetail />} />
        <Route path="/iam/roles" element={<IAMSection section="roles" />} />
        <Route path="/iam/roles/:name" element={<IAMRoleDetail />} />
        <Route path="/iam/policies" element={<IAMSection section="policies" />} />
        <Route path="/iam/policies/:name" element={<IAMPolicyDetail />} />
        <Route path="/iam/providers" element={<IAMSection section="providers" />} />
        <Route path="/iam/instance-profiles" element={<IAMInstanceProfiles />} />
        <Route path="/iam/server-certificates" element={<IAMServerCertificates />} />
        <Route path="/iam/settings" element={<IAMSection section="settings" />} />
        <Route path="/iam/report" element={<IAMSection section="report" />} />
        <Route path="/:service/home" element={<Resources />} />
        <Route path="/resources/:service" element={<ServiceRedirect />} />
        <Route path="/Account" element={<Account />} />
        <Route path="/credentials" element={<SecurityCredentials />} />
        <Route path="/settings" element={<Navigate to="/Account" replace />} />
        <Route path="/about" element={<About />} />
        <Route path="/traffic" element={<Traffic />} />
        <Route path="/shell" element={<CloudShell />} />
        {/* The sign-in screens are the login page: the route works without a session, and POST /api/auth/login mints the cookie. */}
        <Route path="/login" element={<SignIn />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </ShellHost>
    </ErrorBoundary>
  )
}
