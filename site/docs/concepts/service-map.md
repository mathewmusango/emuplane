---
sidebar_position: 4
title: Service map
---

AWS services are not independent endpoints. Almost every resource names another
resource, and the reference has to resolve first: an instance is launched into a
subnet with a security group and an AMI, a Lambda function executes as an IAM
role, a CloudFront distribution needs an origin, an alarm needs a metric and an
SNS topic to notify. The emulator answers each API on its own; the links below
are the order in which the resources have to exist for a call to work, and the
paths the console already checks before a delete.

This page covers every service in Emuplane's catalogue. The mind map is the
high-level view; the tables carry the exact prerequisites for each service.

## Mind map

```mermaid
mindmap
  root((AWS service links))
    Identity and access
      IAM
        Roles
        Policies
        Instance profiles
        Access keys
      STS
        Assumed role sessions
        Web identity
      KMS
        Customer managed keys
        Aliases and grants
      Secrets Manager
        Secrets
        Rotation Lambda
      ACM
        Certificates
        DNS validation
      Cognito
        User pools
        Identity pools
    Network
      VPC
        Subnets
        Route tables
        Internet gateway
        NAT gateway
        Security groups
        Network ACLs
        Peering and transit gateways
        Endpoints
        Flow logs
      Route 53
        Hosted zones
        Records and aliases
        Health checks
      ELBv2 and ALB
        Listeners and certificates
        Target groups
      VPC Lattice
        Service networks and target groups
    Compute
      EC2
        AMI
        Key pair
        Subnet and security group
        Instance profile
        EBS root volume
        Network interface
      EBS
        Availability zone
        Snapshot and AMI
      Lambda
        Execution role
        Code from S3 or ECR
        Triggers
        Optional VPC
      ECS
        Cluster and task definition
        Task roles
        ECR image
        Subnets and security groups
      EKS
        VPC and subnets
        Cluster and node roles
      Auto Scaling
        Launch template
        Target group
        CloudWatch alarms
      Batch
        Compute environment
        Job queue and definition
      EMR
        EC2 and instance profile
        S3 and subnets
    Storage and data
      S3
        Bucket policy and IAM
        KMS encryption
        Event notifications
        Replication target
      S3 Tables
        Table bucket and namespace
      S3 Files
        VPC mount targets
        S3 backing store
      EFS
        VPC and mount targets
      RDS
        VPC and subnet group
        Security group
        KMS and Secrets Manager
      RDS Data API
        RDS cluster
        IAM authentication
      DynamoDB
        KMS key
        Streams
      DynamoDB Streams
        Table stream enabled
      ElastiCache
        Cache subnet group
        Cache security group
      DocumentDB
        VPC and security group
        DocumentDB KMS and secret
      OpenSearch
        VPC or access policy
        KMS and IAM
      MSK
        Cluster subnets
        IAM and KMS
      ECR
        Repository
        Images for ECS Lambda EKS
    Integration and messaging
      SNS
        Subscriptions to SQS Lambda HTTP
      SQS
        Queue policy
        Dead letter queue
      EventBridge
        Rules and targets
        IAM role for targets
      EventBridge Scheduler
        Scheduler role
        Target and dead letter queue
      Step Functions
        State machine role
        Task targets
      Kinesis
        Shards and retention
        Stream KMS key
      Firehose
        Source and destination
        Delivery role
      AmazonMQ
        Broker in a subnet
      SES
        Verified identity
        Route 53 DNS records
    Edge and API
      API Gateway
        Lambda or HTTP integration
        Authorizer
        ACM certificate
        Route 53 record
      CloudFront
        Origin from S3 ALB or API Gateway
        ACM certificate in us-east-1
        Optional WAF
        Route 53 alias
      Route 53 aliases
        Alias to CloudFront ALB or API Gateway
      WAF
        Web ACL rules
        Associated resource
    Analytics and AI
      Glue
        IAM role
        Data Catalog
        S3 data lake
      Athena
        Glue catalog
        S3 output location
      Bedrock
        Model access
        Knowledge base
      Bedrock Agent
        Agent role
        Foundation model
        Action groups
    Operations and governance
      CloudWatch Logs
        Log groups
        Optional KMS
      CloudWatch Metrics
        Alarms
        SNS actions
      CloudTrail
        S3 bucket
        Optional CloudWatch Logs
      AWS Config
        Recorder role
        Delivery bucket
      Backup
        Vault and KMS
        Backup plan role
      CloudFormation
        Templates on S3
        Stack role
        Every service resource
      Organizations
        Accounts
        Service control policies
```

## The chains that matter most

```mermaid
flowchart TB
  subgraph identity["Identity"]
    acc["Account"] --> iam["IAM role or user"]
    iam --> kms["KMS key policy"]
    iam --> sec["Secrets Manager secret"]
  end

  subgraph network["Network"]
    vpc["VPC"] --> subnet["Subnet"]
    subnet --> sg["Security group"]
    subnet --> rt["Route table"]
    rt --> igw["Internet gateway"]
    rt --> nat["NAT gateway"]
    nat --> eip["Elastic IP"]
    vpc --> eni["Network interface"]
    sg --> eni
  end

  subgraph compute["Compute"]
    ami["AMI"] --> ec2["EC2 instance"]
    kp["Key pair"] --> ec2
    eni --> ec2
    iam --> ec2
    ebs["EBS volume"] --> ec2
    iam --> lambda["Lambda function"]
    s3code["S3 or ECR code"] --> lambda
    iam --> ecs["ECS task"]
    ecr["ECR image"] --> ecs
    sg --> ecs
    iam --> eks["EKS cluster"]
    vpc --> eks
  end

  subgraph data["Storage and data"]
    kms --> s3["S3 bucket"]
    iam --> s3
    kms --> rds["RDS instance"]
    sec --> rds
    vpc --> rds
    kms --> ddb["DynamoDB table"]
    ddb --> stream["DynamoDB stream"]
    vpc --> cache["ElastiCache"]
    ecr --> registry["Container registry"]
  end

  subgraph integration["Messaging"]
    s3 -->|notification| sns["SNS topic"]
    sns -->|subscription| sqs["SQS queue"]
    sqs -->|event source| lambda
    sns -->|subscription| lambda
    ddb -->|stream| lambda
    s3 -->|trigger| lambda
    eb["EventBridge rule"] --> lambda
    eb --> sqs
    eb --> sns
    sf["Step Functions state machine"] --> lambda
    kinesis["Kinesis stream"] --> firehose["Firehose"]
    firehose --> s3
    kinesis --> lambda
  end

  subgraph edge["Edge"]
    r53["Route 53 record"] --> cf["CloudFront distribution"]
    acm["ACM certificate"] --> cf
    s3 --> cf
    r53 --> alb["ALB"]
    acm --> alb
    sg --> alb
    alb --> ec2
    r53 --> apigw["API Gateway"]
    acm --> apigw
    apigw --> lambda
    waf["WAF web ACL"] --> cf
    waf --> alb
    waf --> apigw
  end

  subgraph ops["Operations"]
    lambda --> logs["CloudWatch Logs"]
    ecs --> logs
    apigw --> logs
    s3 --> ctrail["CloudTrail"]
    logs --> ctrail
    cw["CloudWatch alarm"] --> sns
    iam --> cf_stack["CloudFormation stack"]
    cf_stack --> vpc
    cf_stack --> iam
    cf_stack --> s3
    cf_stack --> ec2
  end
```

### What must exist before what

| Creation order | Chain |
| --- | --- |
| **Identity first** | Account → IAM roles and users → policies. Every other service assumes a role, an instance profile or a user key. |
| **Network second** | VPC → subnet → route table (internet gateway or NAT gateway + Elastic IP) → security group → network interface. |
| **Compute third** | AMI + key pair + subnet + security group + IAM instance profile + EBS volume → EC2 instance. Lambda: IAM role + code on S3 or ECR. ECS: cluster + task definition + ECR image + task roles + subnets + security groups. |
| **Data fourth** | KMS key → S3 bucket, DynamoDB table, RDS cluster (with subnet group, security group, Secrets Manager secret), EFS, ElastiCache. |
| **Messaging fifth** | SQS queue policy → SNS subscription; IAM role → EventBridge rule target, Step Functions state machine, Firehose delivery stream. |
| **Edge sixth** | Route 53 hosted zone → ACM certificate → CloudFront distribution with origin, ALB with target group and listener, API Gateway with integration and stage. |
| **Operations last** | CloudTrail trail with S3 bucket and optional CloudWatch Logs group; CloudWatch alarms with SNS actions; AWS Config recorder role and delivery bucket. |

## Dependency reference by catalogue group

### Core

| Service | Needs to exist first | Is referenced by |
| --- | --- | --- |
| **CloudWatch Logs** | Nothing to create a log group; optional KMS key for encryption. | Lambda, API Gateway, ECS, Step Functions, CodeBuild, CloudTrail, VPC Flow Logs, Firehose, OpenSearch. |
| **DynamoDB** | Nothing to create a table; optional KMS key; table stream must be enabled for DynamoDB Streams. | Lambda, EventBridge, Step Functions, AppSync, Application Auto Scaling, Glue, Backup, RDS Data API not applicable. |
| **DynamoDB Streams** | A DynamoDB table with `StreamEnabled`. | Lambda event sources, EventBridge Pipes, Glue, Kinesis adapter. |
| **ECS Container Credentials** | A running ECS task with a task role; the endpoint lives on the task network interface. | Containers running in the task. |
| **ECS Task Metadata V4** | A running ECS task; reads the task definition and the task's network interfaces. | Containers running in the task. |
| **IAM** | The account's root user; IAM users, roles, groups, policies, instance profiles and access keys all live here. | Every service: execution roles, task roles, service-linked roles, instance profiles, key policies, bucket policies. |
| **Lambda** | An IAM execution role; code from an S3 object, an ECR image or inline; optional VPC subnets and security groups; optional KMS key. | API Gateway, S3 notifications, SNS subscriptions, SQS event sources, DynamoDB Streams, EventBridge rules, Step Functions, Cognito triggers, CloudWatch alarms. |
| **Lambda Web Functions** | Same prerequisites as Lambda; the handler is served over HTTP. | API Gateway, Function URLs, CloudFront origins. |
| **S3** | Nothing to create a bucket; bucket policy and IAM permissions decide access; optional KMS key; optional versioning. | CloudFront, Lambda triggers, SNS and SQS notifications, EventBridge notifications, Athena, Glue, Firehose, Backup, CloudTrail, Config, CloudFormation templates, S3 replication, S3 Tables, S3 Files. |
| **Secrets Manager** | Optional KMS key; optional rotation Lambda and its IAM role; optional resource policy. | RDS, ECS task definitions, Lambda, Step Functions, Systems Manager references. |
| **SNS** | Nothing to create a topic; subscriptions need a target SQS queue with a queue policy, a Lambda with a permission, or an HTTP endpoint. | S3 notifications, EventBridge targets, CloudWatch alarm actions, Auto Scaling notifications, CodeBuild notifications, SES events. |
| **SQS** | Nothing to create a queue; optional KMS key; optional dead-letter queue; a queue policy for cross-service sends. | Lambda event sources, EventBridge targets, SNS subscriptions, S3 notifications, Auto Scaling, Step Functions, ECS. |
| **STS** | IAM roles with a trust policy; optional OIDC or SAML identity provider. | Every service assuming a role, SDK sessions, EKS service accounts, ECS task roles. |

### Infrastructure

| Service | Needs to exist first | Is referenced by |
| --- | --- | --- |
| **Account** | The root account is the top of the tree. | Organizations, IAM, STS, Budgets, Cost and Usage Reports, every regional resource. |
| **Amplify Gen 3** | An app/backend referencing IAM, Cognito, S3, CloudFront and AppSync resources. | Front-end clients and deployed branches. |
| **AppConfig** | An application, environment and configuration profile; optional IAM role for deployments. | Lambda, ECS, EC2 agent-based deployments, feature flags read by applications. |
| **Application Auto Scaling** | A scalable target (ECS service, DynamoDB table, ElastiCache replication group, RDS/Aurora, MSK, Lambda concurrency), a service-linked IAM role and CloudWatch metrics. | ECS services, DynamoDB tables, ElastiCache, RDS, MSK, Lambda. |
| **AppSync** | GraphQL API; data sources (DynamoDB, Lambda, OpenSearch, HTTP, RDS Data API); IAM service role; Cognito user pool for auth; optional API keys. | Clients, CloudFront, WAF, CloudWatch Logs. |
| **Athena** | A workgroup, an S3 query-result location and the Glue Data Catalog; optional KMS key. | Step Functions, Lambda, BI tools. |
| **Aurora DSQL** | A cluster endpoint; IAM authentication; optional KMS key. | Application clients, Lambda, ECS. |
| **AutoScaling** | A launch template or launch configuration, an EC2 AMI, subnets, a service-linked IAM role; optional ELB target group, CloudWatch alarms and SNS notifications. | EC2 instances, ELB target groups, CloudWatch. |
| **Batch** | Compute environment (EC2 or ECS, IAM roles, subnets, security groups), job queue, job definition (ECR image, IAM role); optional EFS and S3 mounts. | Step Functions, event-driven job submission. |
| **Cloud Map** | A namespace and service; optional VPC. | ECS service discovery, EKS service discovery, clients resolving instances. |
| **CodeBuild** | A project with an IAM service role, source (S3, ECR, GitHub, CodeCommit), artifacts destination (S3), optional VPC, KMS and CloudWatch Logs. | S3 artifacts, ECR images, CloudFormation, CodePipeline not applicable. |
| **CodeDeploy** | An application and a deployment group, created by CloudFormation (`AWS::CodeDeploy::Application`, `AWS::CodeDeploy::DeploymentGroup` or a SAM `DeploymentPreference`), with an IAM service role; a Lambda alias with a `CodeDeployLambdaAliasUpdate` update policy for a deployment. | Lambda aliases whose traffic a deployment shifts; CloudFormation stack events. |
| **Cognito** | A user pool or identity pool, app client, optional Lambda triggers and identity providers. | API Gateway authorizers, AppSync auth, ALB authentication, Amplify, clients. |
| **DocumentDB** | A subnet group, security group, VPC, optional KMS key and Secrets Manager secret. | Lambda, ECS, EC2 clients. |
| **EBS** | An availability zone; optional KMS key. | EC2 root and data volumes, AMIs from snapshots, Backup. |
| **EC2** | An AMI, a subnet in a VPC, a security group, optional key pair, optional IAM instance profile, an EBS root volume and a network interface. | AutoScaling, ELB/ALB target groups, EFS mounts, Systems Manager, CloudWatch, Backup, ECS container instances, EMR, Batch, EKS nodes. |
| **ECR** | A repository; optional KMS key; image scanning integrates with Inspector2. | ECS task definitions, Lambda container images, EKS pods, CodeBuild. |
| **ECS** | A cluster, task definition (ECR image, task execution role, task role, CPU, memory, log configuration), VPC subnets and security groups for `awsvpc`; optional load-balancer target group and service discovery. | ELB/ALB target groups, Application Auto Scaling, EventBridge, Step Functions, Cloud Map, ECS container credentials and task metadata. |
| **EFS** | A VPC, subnets, security groups, mount targets and optional KMS key. | EC2, ECS, EKS, Lambda access points, Transfer Family. |
| **EKS** | A VPC, subnets, security groups, IAM cluster role, IAM node role, ECR images; optional KMS and CloudWatch Logs. | ALB/Ingress, CloudWatch, Auto Scaling, IAM service accounts. |
| **ElastiCache** | A subnet group, VPC, security groups, parameter group, optional KMS key. | Lambda, EC2, ECS, Application Auto Scaling. |
| **EMR** | EC2 instances and instance profiles, VPC subnets and security groups, S3, IAM service and EC2 roles; optional KMS and CloudWatch. | Step Functions, Glue catalog, S3 data lakes. |
| **EventBridge Scheduler** | An IAM role, a target (Lambda, SQS, SNS, Step Functions, API), optional dead-letter queue. | Target services; schedules are read by the scheduler. |
| **Firehose** | A source (Kinesis stream or direct PUT) and destination (S3, OpenSearch, Redshift, HTTP), IAM role, optional KMS and CloudWatch Logs. | Kinesis, Lambda producers, S3, OpenSearch. |
| **Glue** | An IAM role, S3 data lake, Glue Data Catalog database and tables, optional connections and KMS. | Athena, EMR, Step Functions, Firehose not applicable. |
| **IoT Core** | Things, certificates, policies, optional thing groups; rules reference SNS, SQS, Lambda, DynamoDB, S3. | IoT Jobs, IoT Wireless, device clients, rule targets. |
| **IoT Jobs** | Things and thing groups, a job document and targets. | Device clients polling for jobs. |
| **IoT Wireless** | Service profiles, device profiles, destinations (SNS, SQS, Lambda) and devices. | Device clients and destination services. |
| **OpenSearch Serverless** | A collection with encryption, network and data-access policies, IAM permissions and optional KMS. | Bedrock knowledge bases, Firehose, Lambda, clients. |
| **OpenSearch Service** | A VPC domain with subnets and security groups, access policy, IAM role, optional KMS. | Firehose, Lambda, Glue, CloudWatch Logs, clients. |
| **Organizations** | The management account, member accounts, organizational units and service control policies. | Account, IAM permissions, StackSets deployments, budgets. |
| **RDS** | A VPC, subnet group, security group, parameter group, optional KMS key, Secrets Manager secret and IAM authentication role; optional monitoring role. | RDS Data API, Lambda, ECS, EC2, Backup, Application Auto Scaling. |
| **RDS Data API** | An RDS or Aurora cluster with IAM database authentication, an IAM role and a Secrets Manager secret. | Lambda, AppSync data sources, Step Functions. |
| **Route 53** | A hosted zone and records; health checks reference endpoints or CloudWatch alarms; alias records reference CloudFront, ALB, API Gateway or an Elastic IP; private hosted zones associate with VPCs. | ACM DNS validation, CloudFront, ALB, API Gateway custom domains, SES domain verification, clients. |
| **S3 Files** | A VPC, subnets, security groups, IAM role, mount targets and an S3 backing store. | EC2, ECS, EKS mounts. |
| **S3 Tables** | A table bucket, namespace and table; optional KMS key. | Athena, Glue, EMR, Spark clients. |
| **Signer** | A signing profile/platform; signing jobs reference S3 source and destination and an IAM role. | Lambda code signing, CodeBuild signing, artifact verification. |
| **Transfer Family** | A server with IAM role, S3 bucket or EFS, optional VPC endpoint, ACM certificate and Route 53 hostname, and users. | External SFTP/FTPS clients. |
| **VPC Lattice** | A service network, service, listener and target group; targets are EC2, ECS, Lambda, ALB or IP; IAM and optional ACM. | Clients in associated VPCs, CloudWatch. |
| **WAF (Classic + Regional)** | A web ACL with rules and IP sets; optional logging to S3 or CloudWatch Logs; IAM role for logging. | CloudFront, ALB, API Gateway. |

### Extended

| Service | Needs to exist first | Is referenced by |
| --- | --- | --- |
| **ACM** | A certificate request; DNS validation creates Route 53 records, email validation needs a verified identity. | CloudFront (certificate in `us-east-1`), ALB listeners, API Gateway custom domains, Transfer Family. |
| **Amazon Location (trackers)** | A tracker, geofence collection or map resource; optional IAM and KMS. | Client applications and location updates. |
| **AmazonMQ** | A broker in a VPC with subnets and security groups, broker users and optional KMS. | Lambda, ECS, EC2 JMS/AMQP/MQTT/STOMP clients. |
| **API Gateway v1** | An API with resources and methods, integrations (Lambda permission, HTTP endpoint, AWS service with IAM role), optional authorizers (Cognito or Lambda), API keys and usage plans; a stage and deployment. Custom domains need ACM and Route 53. | CloudFront origins, Route 53 aliases, WAF, CloudWatch Logs, clients. |
| **API Gateway v2** | An HTTP or WebSocket API with routes and integrations (Lambda, HTTP, VPC link), stages, optional authorizers and custom domains (ACM + Route 53). | CloudFront origins, Route 53 aliases, WAF, clients. |
| **AWS Budgets** | An account and optional cost tags; notifications reference SNS topics or email addresses. | SNS notifications, billing readers. |
| **AWS Config** | A configuration recorder with IAM role, delivery channel to S3 and/or SNS; rules are managed or custom Lambda with an IAM role; aggregators reference Organizations accounts. | S3, SNS, Lambda, Systems Manager remediation. |
| **Backup** | A backup vault with KMS key, a backup plan with rules and IAM role, and resource selections by tag or ARN. | EC2, EBS, EFS, RDS, DynamoDB. |
| **Bedrock** | Model access and IAM permissions; custom models reference S3, KMS and an IAM role. | Bedrock Runtime, Bedrock Agents, knowledge bases. |
| **Bedrock Agent** | An IAM service role, a foundation model, optional action groups (Lambda) and knowledge bases (OpenSearch, S3 and IAM role). | Bedrock Agent Runtime, API Gateway, Lambda callers. |
| **Bedrock Agent Runtime** | The agent and knowledge base it invokes. | Application clients and agents. |
| **Bedrock AgentCore** | Gateway, runtime, memory and identity resources; IAM roles, ECR images and Secrets Manager secrets for container runtimes. | Agents calling tools, gateways and memory. |
| **Bedrock Runtime** | Model access and IAM permissions; no prerequisite resource beyond the model. | Applications invoking models, agents. |
| **Cloud Control API** | Resource type support, IAM permissions and optional execution role. | Terraform and tooling operating on supported resources. |
| **CloudFront** | An origin (S3 bucket, ALB, API Gateway or custom HTTP endpoint), optional ACM certificate (in `us-east-1`), cache and origin request policies, response-headers policy, WAF web ACL, CloudFront KVS for functions; Route 53 alias for the domain. | Route 53 aliases, WAF, clients. |
| **CloudFront KeyValueStore (data plane)** | A key-value store referenced by a CloudFront Function. | CloudFront Functions and their distributions. |
| **CloudTrail** | An S3 bucket with a bucket policy allowing CloudTrail, optional CloudWatch Logs group with IAM role, optional SNS topic and KMS key. | CloudWatch Logs, S3, security and audit readers. |
| **CloudWatch Metrics** | Metrics published by services; alarms reference SNS actions or Auto Scaling policies; dashboards reference metrics. | AutoScaling, Application Auto Scaling, EventBridge, RDS, EC2, Lambda. |
| **Cost & Usage Reports** | A report definition with S3 bucket, IAM role and optional KMS key. | S3, Athena and Glue readers. |
| **ELBv2 / ALB** | A VPC, subnets, security groups, listeners with optional ACM/IAM certificates and target groups (EC2, ECS, EKS, Lambda or IP targets); health checks, optional WAF and CloudWatch. | Route 53 aliases, AutoScaling, ECS services, CloudFront origins, VPC Lattice targets. |
| **EventBridge** | Event buses and rules; a rule target references Lambda, SQS, SNS, Step Functions, ECS, API Gateway or an API destination, with an IAM role and optional dead-letter queue. | S3 notifications, CloudTrail events, AWS Config, EventBridge Schemas, Step Functions, clients. |
| **EventBridge Schemas** | A registry and schema; discoverable schemas come from an event bus. | EventBridge producers and consumers. |
| **Inspector2** | Account/region enablement, IAM service role; scans ECR images and EC2 instances. | ECR, EC2, EventBridge findings. |
| **Kinesis** | A stream with shards and retention, optional KMS key. | Lambda, Firehose, Managed Service for Apache Flink, EMR, client producers. |
| **KMS** | A key, key policy, aliases and grants; service key policies must allow the calling service principal. | Every encrypted service: S3, EBS, RDS, DynamoDB, SNS, SQS, CloudWatch Logs, Secrets Manager, EFS, MSK, OpenSearch, ECR, CloudTrail, Backup, Firehose. |
| **Managed Service for Apache Flink** | An application with JAR or SQL, IAM role, source (Kinesis or MSK), destination (S3 or another sink), optional VPC and CloudWatch Logs. | S3, OpenSearch, DynamoDB, clients reading results. |
| **MSK** | A cluster in a VPC with subnets and security groups, IAM authentication, optional KMS and broker configuration. | Firehose, Glue, Flink, Lambda, EMR, Kafka clients. |
| **Resource Groups** | Tag queries against the Resource Groups Tagging API; no resource has to exist before the group. | Tag-based automation, AWS Config, Backup selections. |
| **SageMaker Feature Store** | A feature group with IAM role, S3 offline store, optional KMS and online store. | Training and inference jobs, offline queries in S3. |
| **SES** | A verified identity or domain (Route 53 DNS records for domain verification and DKIM), configuration sets, templates; optional inbound receipt rules to S3, Lambda or SNS. | Applications sending email, SNS event destinations, incoming mail handlers. |
| **SES v2** | Same as SES: verified identity, configuration set, optional event destination (SNS, EventBridge, S3) and DKIM records in Route 53. | Applications, event consumers, SNS. |
| **SSM Parameter Store** | Nothing to create a parameter; optional KMS key for `SecureString`. | EC2, ECS, Lambda, CloudFormation parameters, Step Functions, CodeBuild. |
| **Step Functions** | A state machine with IAM role and a definition that references Lambda, ECS, DynamoDB, SQS, SNS, EventBridge, Batch, Glue, Athena or API Gateway; optional CloudWatch Logs. | EventBridge, EventBridge Scheduler, API Gateway, Lambda invocations. |
| **Transcribe** | A transcription job referencing an S3 input bucket and IAM role, optional KMS key and output bucket; optional custom vocabulary or language model. | S3, consumers reading transcripts. |
| **Translate** | IAM permissions; optional custom terminology. | Application clients. |
| **WAF v2** | A web ACL with rules, IP sets or regex sets; associated with CloudFront, ALB, API Gateway or AppSync; optional logging to S3, CloudWatch Logs or Firehose, optional KMS. | CloudFront, ALB, API Gateway, AppSync. |

### CloudFormation

The CloudFormation entries are template features and stack operations rather than
separate resources; they all work on stacks and the resources in them.

| Feature | Needs to exist first | Is referenced by |
| --- | --- | --- |
| **Templates** | A template document (JSON or YAML) on S3 or inline, parameters and capabilities. | Every stack operation; all service resources in the template. |
| **Stack Operations** | A template, an optional IAM stack role, parameters and tags. Creates, updates and deletes stacks (and the resources in dependency order). | Every service resource, Exports, StackSets. |
| **Change Sets** | An existing stack and a proposed template/parameters. | Stack updates. |
| **Drift Detection** | An existing stack with resources; compares live resource state to the template. | Stack operations and compliance reporting. |
| **Rollback** | An in-progress or failed stack operation. | Stack state. |
| **Stack Deletion** | A stack; deletion is blocked while dependants remain, and removes resources in reverse dependency order. | Resources created by the stack. |
| **Stack Tags** | A stack; tags propagate to supported resources. | Resources created by the stack, Resource Groups, cost allocation. |
| **StackSets** | A stack set with template, administrator role, execution role and target accounts/OUs (Organizations). | Stacks in target accounts and regions. |
| **Exports** | A stack with outputs. | Other stacks importing values with `Fn::ImportValue`. |
| **Parameters** | A template and supplied values; `AWS::SSM::Parameter::Value` types read SSM Parameter Store. | Template resources and Conditions. |
| **Conditions** | Parameters, mappings and pseudo-parameters. | Resources and outputs in the same template. |
| **Intrinsic Functions** | Template resources, parameters and stack outputs (`Ref`, `GetAtt`, `Sub`, `Join`, `If`, `ImportValue`). | Every template expression. |
| **Pseudo-Parameters** | The stack's account, region, stack name, partition and URL. | Templates and policies. |
| **Rules** | Template parameter values. | Template validation before stack operations. |
| **Transforms** | A template; macros such as `AWS::Serverless` expand it. | Processed templates and nested stacks. |
| **Template Formats** | Template JSON or YAML; optional SAM/CDK transforms. | Templates and stack operations. |
| **Async Status** | An asynchronous stack or change-set operation. | Clients polling operation status. |
| **Client Request Tokens** | Any stack API call; the token makes retries idempotent. | Stack operations. |
| **Quotas** | The account and region. | Stack operations and service limits. |

## Rules the map implies

1. **A reference must resolve.** Creating a resource that names a missing subnet,
   security group, role, key, topic or bucket is refused by the API, or leaves a
   resource that cannot operate. The console reads dependants before deleting a
   VPC or its resources and names the blocker in the refusal.
2. **Deletion runs in reverse.** Deleting a VPC needs its subnets, route tables,
   gateways, security groups and interfaces gone first; deleting an AMI needs no
   instances launched from it; deleting a key pair leaves instances that already
   used it alone.
3. **Service roles span services.** Lambda, ECS, EMR, Glue, Firehose, CloudTrail,
   Config, Auto Scaling and Step Functions all need an IAM role whose trust
   policy names the service, and they need permission on each resource they call.
4. **Key policies are part of the reference.** An encrypted resource works only
   when the KMS key policy also allows the service or account that uses it.
5. **The network is a prerequisite, not an add-on.** EC2, RDS, ElastiCache,
   DocumentDB, OpenSearch, MSK, EFS, EKS, ALB and Lambda-in-VPC all resolve
   through a VPC subnet and security group.
