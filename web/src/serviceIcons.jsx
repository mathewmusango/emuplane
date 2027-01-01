// Official AWS architecture-service icons (MIT package `aws-icons`), imported as URLs so Vite fingerprints them.
import account from './assets/aws/account.svg'
import acm from './assets/aws/acm.svg'
import apigateway from './assets/aws/apigateway.svg'
import appconfig from './assets/aws/appconfig.svg'
import appsync from './assets/aws/appsync.svg'
import athena from './assets/aws/athena.svg'
import backup from './assets/aws/backup.svg'
import batch from './assets/aws/batch.svg'
import bedrock from './assets/aws/bedrock.svg'
import bedrockAgentcore from './assets/aws/bedrock-agentcore.svg'
import budgets from './assets/aws/budgets.svg'
import cloudcontrol from './assets/aws/cloudcontrol.svg'
import cloudformation from './assets/aws/cloudformation.svg'
import cloudfront from './assets/aws/cloudfront.svg'
import cloudshell from './assets/aws/cloudshell.svg'
import cloudtrail from './assets/aws/cloudtrail.svg'
import codebuild from './assets/aws/codebuild.svg'
import cognito from './assets/aws/cognito.svg'
import config from './assets/aws/config.svg'
import cur from './assets/aws/cur.svg'
import documentdb from './assets/aws/documentdb.svg'
import dynamodb from './assets/aws/dynamodb.svg'
import ebs from './assets/aws/ebs.svg'
import ec2 from './assets/aws/ec2.svg'
import ecr from './assets/aws/ecr.svg'
import ecs from './assets/aws/ecs.svg'
import eks from './assets/aws/eks.svg'
import elasticache from './assets/aws/elasticache.svg'
import elasticfilesystem from './assets/aws/elasticfilesystem.svg'
import elasticmapreduce from './assets/aws/elasticmapreduce.svg'
import events from './assets/aws/events.svg'
import firehose from './assets/aws/firehose.svg'
import glue from './assets/aws/glue.svg'
import iam from './assets/aws/iam.svg'
import inspector2 from './assets/aws/inspector2.svg'
import iot from './assets/aws/iot.svg'
import iotJobsData from './assets/aws/iot-jobs-data.svg'
import kinesis from './assets/aws/kinesis.svg'
import kinesisanalyticsv2 from './assets/aws/kinesisanalyticsv2.svg'
import kms from './assets/aws/kms.svg'
import lambda from './assets/aws/lambda.svg'
import location from './assets/aws/location.svg'
import logs from './assets/aws/logs.svg'
import mq from './assets/aws/mq.svg'
import msk from './assets/aws/msk.svg'
import opensearch from './assets/aws/opensearch.svg'
import organizations from './assets/aws/organizations.svg'
import rds from './assets/aws/rds.svg'
import route53 from './assets/aws/route53.svg'
import s3 from './assets/aws/s3.svg'
import scheduler from './assets/aws/scheduler.svg'
import secretsmanager from './assets/aws/secretsmanager.svg'
import servicediscovery from './assets/aws/servicediscovery.svg'
import ses from './assets/aws/ses.svg'
import signer from './assets/aws/signer.svg'
import sns from './assets/aws/sns.svg'
import sqs from './assets/aws/sqs.svg'
import ssm from './assets/aws/ssm.svg'
import stepfunctions from './assets/aws/stepfunctions.svg'
import sts from './assets/aws/sts.svg'
import transcribe from './assets/aws/transcribe.svg'
import transfer from './assets/aws/transfer.svg'
import translate from './assets/aws/translate.svg'
import vpc from './assets/aws/vpc.svg'
import waf from './assets/aws/waf.svg'
import { Box as BoxIcon } from 'lucide-react'

const ICONS = {
  account,
  acm,
  apigateway,
  appconfig,
  appsync,
  athena,
  backup,
  batch,
  bedrock,
  'bedrock-agent': bedrock,
  'bedrock-agent-runtime': bedrock,
  'bedrock-runtime': bedrock,
  'bedrock-agentcore': bedrockAgentcore,
  budgets,
  cloudcontrol,
  cloudformation,
  cloudfront,
  cloudshell,
  cloudtrail,
  codebuild,
  cognito,
  'cognito-idp': cognito,
  'cognito-identity': cognito,
  config,
  cur,
  documentdb,
  dynamodb,
  ebs,
  ec2,
  ecr,
  ecs,
  eks,
  elasticache,
  elasticfilesystem,
  elasticmapreduce,
  events,
  firehose,
  glue,
  iam,
  inspector2,
  iot,
  'iot-data': iot,
  'iot-jobs-data': iotJobsData,
  kinesis,
  kinesisanalyticsv2,
  kms,
  lambda,
  'lambda-core': lambda,
  'lambda-microvms': lambda,
  location,
  logs,
  monitoring: logs,
  cloudwatch: logs,
  mq,
  msk,
  opensearch,
  'opensearch-serverless': opensearch,
  organizations,
  rds,
  'rds-data': rds,
  dsql: rds,
  route53,
  s3,
  's3tables': s3,
  's3files': s3,
  scheduler,
  secretsmanager,
  servicediscovery,
  ses,
  signer,
  sns,
  sqs,
  ssm,
  stepfunctions,
  states: stepfunctions,
  sts,
  transcribe,
  transfer,
  translate,
  vpc,
  waf,
  wafv2: waf,
  'elasticloadbalancing': ec2,
  elb: ec2,
  autoscaling: ec2,
}

// One base size for every service mark; --emu-icon-scale multiplies it.
export const SERVICE_ICON_SIZE = 20

export function ServiceIcon({ name, size = SERVICE_ICON_SIZE, className }) {
  const src = ICONS[name]
  const scaled = `calc(${size}px * var(--emu-icon-scale, 1.12))`
  if (!src) {
    return (
      <BoxIcon
        size={size}
        className={className}
        style={{ width: scaled, height: scaled }}
        aria-hidden="true"
      />
    )
  }
  return (
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      className={className}
      style={{ display: 'inline-block', flexShrink: 0, width: scaled, height: scaled }}
      aria-hidden="true"
    />
  )
}

export const hasServiceIcon = (name) => Boolean(ICONS[name])

/** The icon's URL, for Cloudscape `iconUrl` slots (buttons, cards). */
export const serviceIconUrl = (name) => ICONS[name]
