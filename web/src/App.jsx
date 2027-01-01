import { Suspense, lazy } from 'react'
import { Routes, Route, Navigate, useParams } from 'react-router-dom'
import ErrorBoundary from '@cloudscape-design/components/error-boundary'
import { ShellHost } from './components/Shell'
import Redirect from './components/Redirect'
import CloudShellProvider from './components/CloudShellProvider'
import { useSession } from './context'
const Dashboard = lazy(() => import('./pages/Dashboard'))
const Services = lazy(() => import('./pages/Services'))
const ServiceCatalogue = lazy(() => import('./pages/ServiceCatalogue'))
const Resources = lazy(() => import('./pages/Resources'))
const CreateBucket = lazy(() => import('./pages/CreateBucket'))
const S3Section = lazy(() => import('./pages/S3Section'))
const S3TableBucketDetail = lazy(() => import('./pages/S3Tables').then((m) => ({ default: m.S3TableBucketDetail })))
const S3FileAccessPointDetail = lazy(() => import('./pages/S3Files').then((m) => ({ default: m.S3FileAccessPointDetail })))
const S3FileSystemDetail = lazy(() => import('./pages/S3Files').then((m) => ({ default: m.S3FileSystemDetail })))
const IAMSection = lazy(() => import('./pages/IAMSection'))
const IAMGroupDetail = lazy(() => import('./pages/IAMDetail').then((m) => ({ default: m.IAMGroupDetail })))
const IAMInstanceProfiles = lazy(() => import('./pages/IAMDetail').then((m) => ({ default: m.IAMInstanceProfiles })))
const IAMPolicyDetail = lazy(() => import('./pages/IAMDetail').then((m) => ({ default: m.IAMPolicyDetail })))
const IAMRoleDetail = lazy(() => import('./pages/IAMDetail').then((m) => ({ default: m.IAMRoleDetail })))
const IAMServerCertificates = lazy(() => import('./pages/IAMDetail').then((m) => ({ default: m.IAMServerCertificates })))
const IAMUserDetail = lazy(() => import('./pages/IAMDetail').then((m) => ({ default: m.IAMUserDetail })))
const BucketDetail = lazy(() => import('./pages/BucketDetail'))
const AccessPoints = lazy(() => import('./pages/AccessPoints'))
const CreateAccessPoint = lazy(() => import('./pages/CreateAccessPoint'))
const ECRCreate = lazy(() => import('./pages/ECR').then((m) => ({ default: m.ECRCreate })))
const ECRRegistry = lazy(() => import('./pages/ECR').then((m) => ({ default: m.ECRRegistry })))
const ECRRepository = lazy(() => import('./pages/ECR').then((m) => ({ default: m.ECRRepository })))
const ECRRepositories = lazy(() => import('./pages/ECR').then((m) => ({ default: m.ECRRepositories })))
const LambdaFunctions = lazy(() => import('./pages/Lambda').then((m) => ({ default: m.LambdaFunctions })))
const LambdaLayers = lazy(() => import('./pages/Lambda').then((m) => ({ default: m.LambdaLayers })))
const LambdaLayer = lazy(() => import('./pages/Lambda').then((m) => ({ default: m.LambdaLayer })))
const LambdaCreate = lazy(() => import('./pages/LambdaCreate').then((m) => ({ default: m.LambdaCreate })))
const LambdaFunction = lazy(() => import('./pages/LambdaFunction').then((m) => ({ default: m.LambdaFunction })))
const LogGroups = lazy(() => import('./pages/Logs').then((m) => ({ default: m.LogGroups })))
const CreateLogGroup = lazy(() => import('./pages/Logs').then((m) => ({ default: m.CreateLogGroup })))
const LogGroup = lazy(() => import('./pages/Logs').then((m) => ({ default: m.LogGroup })))
const CreateMetricFilter = lazy(() =>
  import('./pages/Logs').then((m) => ({ default: m.CreateMetricFilter })),
)
const LogGroupDataProtectionPolicy = lazy(() =>
  import('./pages/Logs').then((m) => ({ default: m.LogGroupDataProtectionPolicy })),
)
const AnomalyDetectionConfiguration = lazy(() =>
  import('./pages/Logs').then((m) => ({ default: m.AnomalyDetectionConfiguration })),
)
const LogStream = lazy(() => import('./pages/Logs').then((m) => ({ default: m.LogStream })))
const CloudWatchOverview = lazy(() => import('./pages/CloudWatch').then((m) => ({ default: m.CloudWatchOverview })))
const CloudWatchLogsInsights = lazy(() => import('./pages/CloudWatch').then((m) => ({ default: m.CloudWatchLogsInsights })))
const CloudWatchLogAnomalies = lazy(() => import('./pages/CloudWatch').then((m) => ({ default: m.CloudWatchLogAnomalies })))
const CloudWatchLogDelivery = lazy(() => import('./pages/CloudWatch').then((m) => ({ default: m.CloudWatchLogDelivery })))
const CloudWatchLogAnalytics = lazy(() => import('./pages/CloudWatchLogAnalytics'))
const CloudWatchMetrics = lazy(() =>
  import('./pages/CloudWatchMetrics').then((m) => ({ default: m.CloudWatchMetrics })),
)
const CloudWatchQueryStudio = lazy(() =>
  import('./pages/CloudWatchMetrics').then((m) => ({ default: m.CloudWatchQueryStudio })),
)
const CloudWatchExplorer = lazy(() =>
  import('./pages/CloudWatchMetrics').then((m) => ({ default: m.CloudWatchExplorer })),
)
const CloudWatchStreams = lazy(() =>
  import('./pages/CloudWatchMetrics').then((m) => ({ default: m.CloudWatchStreams })),
)
const CreateMetricStream = lazy(() =>
  import('./pages/CloudWatchMetrics').then((m) => ({ default: m.CreateMetricStream })),
)
const LogGroupManageTransformer = lazy(() =>
  import('./pages/CloudWatchTransformers').then((m) => ({ default: m.LogGroupManageTransformer })),
)
const CreateTransformer = lazy(() =>
  import('./pages/CloudWatchTransformers').then((m) => ({ default: m.CreateTransformer })),
)
const TransformerPolicies = lazy(() =>
  import('./pages/CloudWatchTransformers').then((m) => ({ default: m.TransformerPolicies })),
)
const Route53Create = lazy(() => import('./pages/Route53').then((m) => ({ default: m.Route53Create })))
const Route53HostedZone = lazy(() => import('./pages/Route53').then((m) => ({ default: m.Route53HostedZone })))
const Route53HostedZones = lazy(() => import('./pages/Route53').then((m) => ({ default: m.Route53HostedZones })))
const MonitoringAlarms = lazy(() => import('./pages/Monitoring').then((m) => ({ default: m.MonitoringAlarms })))
const MonitoringDashboards = lazy(() => import('./pages/Monitoring').then((m) => ({ default: m.MonitoringDashboards })))
const CloudWatchDashboard = lazy(() => import('./components/Monitoring').then((m) => ({ default: m.CloudWatchDashboard })))
const MonitoringMetrics = lazy(() => import('./pages/Monitoring').then((m) => ({ default: m.MonitoringMetrics })))
const SwitchRole = lazy(() => import('./pages/SwitchRole'))
const DynamoDBBackups = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBBackups })))
const DynamoDBCreate = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBCreate })))
const DynamoDBDashboard = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBDashboard })))
const DynamoDBExplore = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBExplore })))
const DynamoDBExports = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBExports })))
const DynamoDBImports = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBImports })))
const DynamoDBIntegrations = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBIntegrations })))
const DynamoDBPartiQL = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBPartiQL })))
const DynamoDBSettings = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBSettings })))
const DynamoDBTable = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBTable })))
const DynamoDBTables = lazy(() => import('./pages/DynamoDB').then((m) => ({ default: m.DynamoDBTables })))
const ElastiCacheCache = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheCache })))
const ElastiCacheCaches = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheCaches })))
const ElastiCacheCreate = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheCreate })))
const ElastiCacheEvents = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheEvents })))
const ElastiCacheParameterGroup = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheParameterGroup })))
const ElastiCacheParameterGroups = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheParameterGroups })))
const ElastiCacheReplicationGroup = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheReplicationGroup })))
const ElastiCacheReplicationGroups = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheReplicationGroups })))
const ElastiCacheServerless = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheServerless })))
const ElastiCacheServerlessCache = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheServerlessCache })))
const ElastiCacheSnapshots = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheSnapshots })))
const ElastiCacheSubnetGroups = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheSubnetGroups })))
const ElastiCacheUserGroups = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheUserGroups })))
const ElastiCacheUsers = lazy(() => import('./pages/ElastiCache').then((m) => ({ default: m.ElastiCacheUsers })))
const ACMCertificateDetail = lazy(() => import('./pages/ACM').then((m) => ({ default: m.ACMCertificateDetail })))
const ACMCertificates = lazy(() => import('./pages/ACM').then((m) => ({ default: m.ACMCertificates })))
const ACMImportCertificate = lazy(() => import('./pages/ACM').then((m) => ({ default: m.ACMImportCertificate })))
const ACMRequestCertificate = lazy(() => import('./pages/ACM').then((m) => ({ default: m.ACMRequestCertificate })))
const KMSHome = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSHome })))
const KMSCustomerKeys = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSCustomerKeys })))
const KMSAwsManagedKeys = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSAwsManagedKeys })))
const KMSSharedKeys = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSSharedKeys })))
const KMSCloudHsmKeyStores = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSCloudHsmKeyStores })))
const KMSExternalKeyStores = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSExternalKeyStores })))
const KMSCreateKey = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSCreateKey })))
const KMSKeyDetail = lazy(() => import('./pages/KMS').then((m) => ({ default: m.KMSKeyDetail })))
const APIGatewayApis = lazy(() => import('./pages/APIGateway').then((m) => ({ default: m.APIGatewayApis })))
const APIGatewayApi = lazy(() => import('./pages/APIGateway').then((m) => ({ default: m.APIGatewayApi })))
const OrganizationsHome = lazy(() => import('./pages/Organizations').then((m) => ({ default: m.OrganizationsHome })))
const OrganizationsCreate = lazy(() => import('./pages/Organizations').then((m) => ({ default: m.OrganizationsCreate })))
const OrganizationsAccount = lazy(() => import('./pages/Organizations').then((m) => ({ default: m.OrganizationsAccount })))
const OrganizationsInvitations = lazy(() => import('./pages/Organizations').then((m) => ({ default: m.OrganizationsInvitations })))
const OrganizationsSettings = lazy(() => import('./pages/Organizations').then((m) => ({ default: m.OrganizationsSettings })))
const OrganizationsAccounts = lazy(() => import('./pages/OrganizationsAccounts').then((m) => ({ default: m.OrganizationsAccounts })))
const OrganizationsAddAccount = lazy(() => import('./pages/OrganizationsAccounts').then((m) => ({ default: m.OrganizationsAddAccount })))
const OrganizationsPolicies = lazy(() => import('./pages/OrganizationsPolicies').then((m) => ({ default: m.OrganizationsPolicies })))
const OrganizationsPolicyType = lazy(() => import('./pages/OrganizationsPolicies').then((m) => ({ default: m.OrganizationsPolicyType })))
const OrganizationsPolicyDetail = lazy(() => import('./pages/OrganizationsPolicies').then((m) => ({ default: m.OrganizationsPolicyDetail })))
const SecurityCredentials = lazy(() => import('./pages/SecurityCredentials'))
const About = lazy(() => import('./pages/About'))
const Traffic = lazy(() => import('./pages/Traffic'))
const CloudShell = lazy(() => import('./pages/CloudShell'))
const CloudShellFull = lazy(() => import('./pages/CloudShell').then((m) => ({ default: m.CloudShellFull })))
const SignIn = lazy(() => import('./pages/SignIn'))
const CloudFrontDistribution = lazy(() => import('./pages/CloudFront').then((m) => ({ default: m.CloudFrontDistribution })))
const CloudFrontDistributions = lazy(() => import('./pages/CloudFront').then((m) => ({ default: m.CloudFrontDistributions })))
const CloudFrontFunction = lazy(() => import('./pages/CloudFront').then((m) => ({ default: m.CloudFrontFunction })))
const CloudFrontFunctions = lazy(() => import('./pages/CloudFront').then((m) => ({ default: m.CloudFrontFunctions })))
const CloudFrontOriginAccess = lazy(() => import('./pages/CloudFront').then((m) => ({ default: m.CloudFrontOriginAccess })))
const CloudFormationStacks = lazy(() => import('./pages/CloudFormation').then((m) => ({ default: m.CloudFormationStacks })))
const CloudFormationCreate = lazy(() => import('./pages/CloudFormation').then((m) => ({ default: m.CloudFormationCreate })))
const CloudFormationTemplateTools = lazy(() => import('./pages/CloudFormation').then((m) => ({ default: m.CloudFormationTemplateTools })))
const CloudFormationExports = lazy(() => import('./pages/CloudFormation').then((m) => ({ default: m.CloudFormationExports })))
const CloudFormationStackSets = lazy(() => import('./pages/CloudFormation').then((m) => ({ default: m.CloudFormationStackSets })))
const CloudFormationStack = lazy(() => import('./pages/CloudFormationStack').then((m) => ({ default: m.CloudFormationStack })))
const CloudFormationArea = lazy(() => import('./pages/CloudFormationAreas').then((m) => ({ default: m.CloudFormationArea })))
const CloudFrontPolicies = lazy(() => import('./pages/CloudFront').then((m) => ({ default: m.CloudFrontPolicies })))
const SecretsManagerSecrets = lazy(() => import('./pages/SecretsManager').then((m) => ({ default: m.SecretsManagerSecrets })))
const SecretsManagerCreate = lazy(() => import('./pages/SecretsManager').then((m) => ({ default: m.SecretsManagerCreate })))
const SecretsManagerSecret = lazy(() => import('./pages/SecretsManager').then((m) => ({ default: m.SecretsManagerSecret })))
const EC2Dashboard = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2Dashboard })))
const VPCDashboard = lazy(() => import('./pages/VPC').then((m) => ({ default: m.VPCDashboard })))
const VPCSettings = lazy(() => import('./pages/VPC').then((m) => ({ default: m.VPCSettings })))
const EC2Instances = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2Instances })))
const EC2InstanceDetail = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2InstanceDetail })))
const EC2Connect = lazy(() => import('./pages/EC2Connect').then((m) => ({ default: m.EC2Connect })))
const EC2LaunchInstance = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2LaunchInstance })))
const EC2InstanceTypes = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2InstanceTypes })))
const EC2SpotRequests = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2SpotRequests })))
const EC2CapacityReservations = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2CapacityReservations })))

const EC2LaunchTemplates = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2LaunchTemplates })))
const EC2LaunchTemplateDetail = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2LaunchTemplateDetail })))
const EC2AMIs = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2AMIs })))
const EC2SecurityGroups = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2SecurityGroups })))
const EC2SecurityGroupDetail = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2SecurityGroupDetail })))
const EC2ElasticIPs = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2ElasticIPs })))
const EC2PlacementGroups = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2PlacementGroups })))
const EC2KeyPairs = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2KeyPairs })))

const EC2Settings = lazy(() => import('./pages/EC2').then((m) => ({ default: m.EC2Settings })))
const EC2Vpcs = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2Vpcs })))
const EC2VpcDetail = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2VpcDetail })))
const EC2Subnets = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2Subnets })))
const EC2SubnetDetail = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2SubnetDetail })))
const CreateVpcWizard = lazy(() => import('./pages/VpcWizard').then((m) => ({ default: m.CreateVpcWizard })))
const EC2RouteTables = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2RouteTables })))
const EC2RouteTableDetail = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2RouteTableDetail })))
const EC2InternetGateways = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2InternetGateways })))
const EC2EgressOnlyInternetGateways = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2EgressOnlyInternetGateways })))
const EC2NatGateways = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2NatGateways })))
const EC2NetworkAcls = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2NetworkAcls })))
const EC2NetworkAclDetail = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2NetworkAclDetail })))
const EC2PeeringConnections = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2PeeringConnections })))
const EC2DhcpOptions = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2DhcpOptions })))
const EC2VpcEndpoints = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2VpcEndpoints })))
const EC2PrefixLists = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2PrefixLists })))
const EC2VpnGateways = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2VpnGateways })))
const EC2VpnConnections = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2VpnConnections })))
const EC2VpnConnectionDetail = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2VpnConnectionDetail })))
const EC2CustomerGateways = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2CustomerGateways })))
const EC2FlowLogs = lazy(() => import('./pages/EC2Network').then((m) => ({ default: m.EC2FlowLogs })))
const EC2NetworkInterfaces = lazy(() => import('./pages/EC2Advanced').then((m) => ({ default: m.EC2NetworkInterfaces })))
const VpcResourceDetail = lazy(() => import('./pages/VpcDetail').then((m) => ({ default: m.VpcResourceDetail })))
const EC2TransitGateways = lazy(() => import('./pages/EC2Advanced').then((m) => ({ default: m.EC2TransitGateways })))
const EC2TransitGatewayDetail = lazy(() => import('./pages/EC2Advanced').then((m) => ({ default: m.EC2TransitGatewayDetail })))
const EC2VerifiedAccess = lazy(() => import('./pages/EC2Advanced').then((m) => ({ default: m.EC2VerifiedAccess })))

/** The console's service path is `/<service>/home?region=<region>`; the old `/resources/<service>` path redirects into it. */
function ServiceRedirect() {
  const { service = 's3' } = useParams()
  const { region } = useSession()
  return <Navigate to={`/${service}/home?region=${region}`} replace />
}

export default function App() {
  return (
    <ErrorBoundary onError={({ error }) => console.error('ministack console:', error)}>
      <CloudShellProvider>
      <ShellHost>
      <Suspense fallback={<div role="status" style={{ padding: '2rem' }}>Loading…</div>}>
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
        {/* KMS: the overview, customer and AWS managed keys, custom key stores, Create key and one key's tabs. */}
        <Route path="/kms/home" element={<KMSHome />} />
        <Route path="/kms/keys" element={<KMSCustomerKeys />} />
        <Route path="/kms/keys/:keyId" element={<KMSKeyDetail />} />
        <Route path="/kms/aws-managed" element={<KMSAwsManagedKeys />} />
        <Route path="/kms/shared" element={<KMSSharedKeys />} />
        <Route path="/kms/custom-key-stores/cloudhsm" element={<KMSCloudHsmKeyStores />} />
        <Route path="/kms/custom-key-stores/external" element={<KMSExternalKeyStores />} />
        <Route path="/kms/create" element={<KMSCreateKey />} />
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
        {/* CloudFormation: stacks, one stack's tabs, template studio, exports and stack sets. */}
        <Route path="/cloudformation/home" element={<CloudFormationStacks />} />
        <Route path="/cloudformation/create" element={<CloudFormationCreate />} />
        <Route path="/cloudformation/stacks/:name" element={<CloudFormationStack />} />
        <Route path="/cloudformation/templates" element={<CloudFormationTemplateTools />} />
        <Route path="/cloudformation/exports" element={<CloudFormationExports />} />
        <Route path="/cloudformation/stack-sets" element={<CloudFormationStackSets />} />
        {/* The AWS areas the emulator answers no operations for, kept behind their routes. */}
        <Route
          path="/cloudformation/stack-refactors"
          element={<CloudFormationArea area="stack-refactors" />}
        />
        <Route
          path="/cloudformation/iac-generator"
          element={<CloudFormationArea area="iac-generator" />}
        />
        <Route path="/cloudformation/hooks" element={<CloudFormationArea area="hooks" />} />
        <Route
          path="/cloudformation/hooks/invocations"
          element={<CloudFormationArea area="hook-invocations" />}
        />
        <Route
          path="/cloudformation/hooks/controls"
          element={<CloudFormationArea area="hooks-controls" />}
        />
        <Route
          path="/cloudformation/registry/public-extensions"
          element={<CloudFormationArea area="registry-public" />}
        />
        <Route
          path="/cloudformation/registry/activated-extensions"
          element={<CloudFormationArea area="registry-activated" />}
        />
        <Route
          path="/cloudformation/registry/publisher"
          element={<CloudFormationArea area="registry-publisher" />}
        />
        <Route path="/cloudformation/spotlight" element={<CloudFormationArea area="spotlight" />} />
        {/* Secrets Manager: the secrets list, Store a new secret wizard and one secret's tabs. */}
        <Route path="/secretsmanager/home" element={<SecretsManagerSecrets />} />
        <Route path="/secretsmanager/create" element={<SecretsManagerCreate />} />
        <Route path="/secretsmanager/secrets/:name" element={<SecretsManagerSecret />} />
        {/* EC2: instances, launch flows, images, key pairs and network interfaces. */}
        <Route path="/ec2/home" element={<EC2Dashboard />} />
        <Route path="/ec2/instances" element={<EC2Instances />} />
        <Route path="/ec2/instances/:id" element={<EC2InstanceDetail />} />
        <Route path="/ec2/instances/:id/connect" element={<EC2Connect />} />
        <Route path="/ec2/launch-instance" element={<EC2LaunchInstance />} />
        <Route path="/ec2/instance-types" element={<EC2InstanceTypes />} />
        <Route path="/ec2/spot-requests" element={<EC2SpotRequests />} />
        <Route path="/ec2/capacity-reservations" element={<EC2CapacityReservations />} />
        <Route path="/ec2/launch-templates" element={<EC2LaunchTemplates />} />
        <Route path="/ec2/launch-templates/:id" element={<EC2LaunchTemplateDetail />} />
        <Route path="/ec2/amis" element={<EC2AMIs />} />
        <Route path="/ec2/placement-groups" element={<EC2PlacementGroups />} />
        <Route path="/ec2/key-pairs" element={<EC2KeyPairs />} />

        <Route path="/ec2/settings" element={<EC2Settings />} />
        <Route path="/ec2/network-interfaces" element={<EC2NetworkInterfaces />} />
        <Route path="/ec2/security-groups" element={<EC2SecurityGroups />} />
        <Route path="/ec2/security-groups/:id" element={<EC2SecurityGroupDetail />} />
        <Route path="/ec2/elastic-ips" element={<EC2ElasticIPs />} />
        <Route path="/ec2/elastic-ips/:id" element={<VpcResourceDetail kind="elastic-ips" />} />
        {/* VPC: the dashboard, VPCs, subnets, routing, gateways, security, endpoints, VPN, Transit Gateways and Verified Access. */}
        <Route path="/vpc/home" element={<VPCDashboard />} />
        <Route path="/vpc/vpcs" element={<EC2Vpcs />} />
        <Route path="/vpc/vpcs/:id" element={<EC2VpcDetail />} />
        <Route path="/vpc/create" element={<CreateVpcWizard />} />
        <Route path="/vpc/subnets" element={<EC2Subnets />} />
        <Route path="/vpc/subnets/:id" element={<EC2SubnetDetail />} />
        <Route path="/vpc/route-tables" element={<EC2RouteTables />} />
        <Route path="/vpc/route-tables/:id" element={<EC2RouteTableDetail />} />
        <Route path="/vpc/internet-gateways" element={<EC2InternetGateways />} />

        <Route path="/vpc/internet-gateways/:id" element={<VpcResourceDetail kind="internet-gateways" />} />
        <Route path="/vpc/egress-only-internet-gateways" element={<EC2EgressOnlyInternetGateways />} />

        <Route path="/vpc/egress-only-internet-gateways/:id" element={<VpcResourceDetail kind="egress-only-internet-gateways" />} />
        <Route path="/vpc/nat-gateways" element={<EC2NatGateways />} />

        <Route path="/vpc/nat-gateways/:id" element={<VpcResourceDetail kind="nat-gateways" />} />
        <Route path="/vpc/network-acls" element={<EC2NetworkAcls />} />
        <Route path="/vpc/network-acls/:id" element={<EC2NetworkAclDetail />} />
        <Route path="/vpc/peering-connections" element={<EC2PeeringConnections />} />

        <Route path="/vpc/peering-connections/:id" element={<VpcResourceDetail kind="peering-connections" />} />
        <Route path="/vpc/dhcp-options" element={<EC2DhcpOptions />} />

        <Route path="/vpc/dhcp-options/:id" element={<VpcResourceDetail kind="dhcp-options" />} />
        <Route path="/vpc/elastic-ips" element={<EC2ElasticIPs />} />

        <Route path="/vpc/elastic-ips/:id" element={<VpcResourceDetail kind="elastic-ips" />} />
        <Route path="/vpc/prefix-lists" element={<EC2PrefixLists />} />

        <Route path="/vpc/prefix-lists/:id" element={<VpcResourceDetail kind="prefix-lists" />} />
        <Route path="/vpc/flow-logs" element={<EC2FlowLogs />} />
        <Route path="/vpc/security-groups" element={<EC2SecurityGroups />} />
        <Route path="/vpc/security-groups/:id" element={<EC2SecurityGroupDetail />} />
        <Route path="/vpc/endpoints" element={<EC2VpcEndpoints />} />

        <Route path="/vpc/endpoints/:id" element={<VpcResourceDetail kind="endpoints" />} />
        <Route path="/vpc/vpn-gateways" element={<EC2VpnGateways />} />

        <Route path="/vpc/vpn-gateways/:id" element={<VpcResourceDetail kind="vpn-gateways" />} />
        <Route path="/vpc/vpn-connections" element={<EC2VpnConnections />} />
        <Route path="/vpc/vpn-connections/:id" element={<EC2VpnConnectionDetail />} />
        <Route path="/vpc/customer-gateways" element={<EC2CustomerGateways />} />

        <Route path="/vpc/customer-gateways/:id" element={<VpcResourceDetail kind="customer-gateways" />} />
        <Route path="/vpc/transit-gateways" element={<EC2TransitGateways />} />
        <Route path="/vpc/transit-gateways/:id" element={<EC2TransitGatewayDetail />} />
        <Route path="/vpc/verified-access" element={<EC2VerifiedAccess />} />
        <Route path="/vpc/settings" element={<VPCSettings />} />
        {/* CloudWatch: one service; logs, metrics, alarms, dashboards and insights live under it. */}
        <Route path="/cloudwatch/home" element={<CloudWatchOverview />} />
        <Route path="/cloudwatch/log-groups" element={<LogGroups />} />
        <Route path="/cloudwatch/log-groups/create" element={<CreateLogGroup />} />
        <Route
          path="/cloudwatch/log-groups/:name/metric-filters/create"
          element={<CreateMetricFilter />}
        />
        <Route
          path="/cloudwatch/log-groups/:name/data-protection"
          element={<LogGroupDataProtectionPolicy />}
        />
        <Route
          path="/cloudwatch/log-groups/:name/anomaly-detection/configuration"
          element={<AnomalyDetectionConfiguration />}
        />
        <Route
          path="/cloudwatch/log-groups/:name/transformer"
          element={<LogGroupManageTransformer />}
        />
        <Route path="/cloudwatch/settings/logs/transformer-create" element={<CreateTransformer />} />
        <Route
          path="/cloudwatch/settings/logs/transformer-policies"
          element={<TransformerPolicies />}
        />
        <Route path="/cloudwatch/log-groups/:name" element={<LogGroup />} />
        <Route path="/cloudwatch/log-groups/:name/streams/:stream" element={<LogStream />} />
        <Route path="/cloudwatch/logs-insights" element={<CloudWatchLogsInsights />} />
        <Route path="/cloudwatch/log-analytics" element={<CloudWatchLogAnalytics />} />
        <Route path="/cloudwatch/log-anomalies" element={<CloudWatchLogAnomalies />} />
        <Route path="/cloudwatch/log-anomalies/create" element={<AnomalyDetectionConfiguration />} />
        <Route path="/cloudwatch/log-delivery" element={<CloudWatchLogDelivery />} />
        <Route path="/cloudwatch/metrics" element={<CloudWatchMetrics />} />
        <Route path="/cloudwatch/query-studio" element={<CloudWatchQueryStudio />} />
        <Route path="/cloudwatch/explorer" element={<CloudWatchExplorer />} />
        <Route path="/cloudwatch/streams" element={<CloudWatchStreams />} />
        <Route path="/cloudwatch/streams/create" element={<CreateMetricStream />} />
        <Route path="/cloudwatch/alarms" element={<MonitoringAlarms />} />
        <Route path="/cloudwatch/dashboards" element={<MonitoringDashboards />} />
        <Route path="/cloudwatch/dashboards/:name" element={<CloudWatchDashboard />} />
        {/* The former Logs and Metrics URLs stay reachable. */}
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
        {/* AWS Organizations: This AWS account, Invitations, AWS accounts, Policies and Settings. */}
        <Route path="/organizations/home" element={<OrganizationsHome />} />
        <Route path="/organizations/create" element={<OrganizationsCreate />} />
        <Route path="/organizations/account" element={<OrganizationsAccount />} />
        <Route path="/organizations/invitations" element={<OrganizationsInvitations />} />
        <Route path="/organizations/accounts" element={<OrganizationsAccounts />} />
        <Route path="/organizations/accounts/add" element={<OrganizationsAddAccount />} />
        <Route path="/organizations/policies" element={<OrganizationsPolicies />} />
        <Route path="/organizations/policies/:type" element={<OrganizationsPolicyType />} />
        <Route path="/organizations/policies/:type/:policyId" element={<OrganizationsPolicyDetail />} />
        <Route path="/organizations/settings" element={<OrganizationsSettings />} />
        <Route path="/resources/:service" element={<ServiceRedirect />} />
        {/* The Account menu entry and every old /Account link open This AWS account. */}
        <Route path="/Account" element={<Redirect to="/organizations/account" />} />
        <Route path="/credentials" element={<SecurityCredentials />} />
        <Route path="/settings" element={<Redirect to="/organizations/account" />} />
        <Route path="/switch-role" element={<SwitchRole />} />
        <Route path="/about" element={<About />} />
        <Route path="/traffic" element={<Traffic />} />
        <Route path="/shell" element={<CloudShell />} />
        <Route path="/shell/full" element={<CloudShellFull />} />
        {/* The sign-in screens are the login page: the route works without a session, and POST /api/auth/login mints the cookie. */}
        <Route path="/login" element={<SignIn />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </Suspense>
      </ShellHost>
      </CloudShellProvider>
    </ErrorBoundary>
  )
}