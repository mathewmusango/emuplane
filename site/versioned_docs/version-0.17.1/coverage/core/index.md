---
title: Core coverage
---

The services the emulator groups as Core: storage, messaging, identity, keys and
observability — the ones a stack is built on before anything else is called.

<!-- coverage-index:begin -->

| Service | GUI | CLI | Operations | Tested | Blocked | Page |
| --- | --- | --- | ---: | ---: | ---: | --- |
| ACM | 🟢 Complete | 🟢 Complete | 12 | 12 | 0 | [acm-coverage](../../reference/acm-coverage.md) |
| Amazon Location (trackers) | 🔴 Not started | 🔴 Not started | 9 | 9 | 0 | [location-coverage](../../reference/location-coverage.md) |
| AmazonMQ | 🔴 Not started | 🔴 Not started | 16 | 16 | 0 | [amazonmq-coverage](../../reference/amazonmq-coverage.md) |
| API Gateway v1 | 🟡 In progress | 🟢 Complete | 87 | 87 | 0 | [apigateway-v1-coverage](../../reference/apigateway-v1-coverage.md) |
| API Gateway v2 | 🟡 In progress | 🟢 Complete | 55 | 55 | 0 | [apigateway-v2-coverage](../../reference/apigateway-v2-coverage.md) |
| AWS Budgets | 🔴 Not started | 🔴 Not started | 16 | 16 | 0 | [aws-budgets-coverage](../../reference/aws-budgets-coverage.md) |
| AWS Config | 🔴 Not started | 🔴 Not started | 14 | 14 | 0 | [aws-config-coverage](../../reference/aws-config-coverage.md) |
| Backup | 🔴 Not started | 🔴 Not started | 21 | 21 | 0 | [backup-coverage](../../reference/backup-coverage.md) |
| Bedrock | 🔴 Not started | 🔴 Not started | 66 | 66 | 0 | [bedrock-coverage](../../reference/bedrock-coverage.md) |
| Bedrock Agent | 🔴 Not started | 🔴 Not started | 72 | 72 | 0 | [bedrock-agent-coverage](../../reference/bedrock-agent-coverage.md) |
| Bedrock Agent Runtime | 🔴 Not started | 🔴 Not started | 27 | 27 | 0 | [bedrock-agent-runtime-coverage](../../reference/bedrock-agent-runtime-coverage.md) |
| Bedrock AgentCore | 🔴 Not started | 🔴 Not started | 35 | 35 | 0 | [bedrock-agentcore-coverage](../../reference/bedrock-agentcore-coverage.md) |
| Bedrock Runtime | 🔴 Not started | 🔴 Not started | 8 | 8 | 0 | [bedrock-runtime-coverage](../../reference/bedrock-runtime-coverage.md) |
| Cloud Control API | 🟢 Complete | 🟢 Complete | 8 | 8 | 0 | [cloud-control-coverage](../../reference/cloud-control-coverage.md) |
| CloudFront | 🟡 In progress | 🟢 Complete | 93 | 93 | 0 | [cloudfront-coverage](../../reference/cloudfront-coverage.md) |
| CloudFront KeyValueStore (data plane) | 🔴 Not started | 🔴 Not started | 6 | 6 | 0 | [cloudfront-kvs-coverage](../../reference/cloudfront-kvs-coverage.md) |
| CloudTrail | 🔴 Not started | 🟢 Complete | 15 | 15 | 0 | [cloudtrail-coverage](../../reference/cloudtrail-coverage.md) |
| CloudWatch Logs | 🟡 In progress | 🟢 Complete | 51 | 51 | 0 | [logs-coverage](../../reference/logs-coverage.md) |
| CloudWatch Metrics | 🟢 Complete | 🟢 Complete | 20 | 20 | 0 | [cloudwatch-metrics-coverage](../../reference/cloudwatch-metrics-coverage.md) |
| Cost & Usage Reports | 🔴 Not started | 🔴 Not started | 7 | 7 | 0 | [cost-usage-reports-coverage](../../reference/cost-usage-reports-coverage.md) |
| DynamoDB | 🟢 Complete | 🟢 Complete | 27 | 27 | 0 | [dynamodb-coverage](../../reference/dynamodb-coverage.md) |
| DynamoDB Streams | 🟢 Complete | 🟢 Complete | 4 | 4 | 0 | [dynamodb-streams-coverage](../../reference/dynamodb-streams-coverage.md) |
| ECS Container Credentials | 🔴 Not started | 🔴 Not started | 1 | 1 | 0 | [ecs-container-credentials-coverage](../../reference/ecs-container-credentials-coverage.md) |
| ECS Task Metadata V4 | 🔴 Not started | 🔴 Not started | 4 | 4 | 0 | [ecs-task-metadata-coverage](../../reference/ecs-task-metadata-coverage.md) |
| ELBv2 / ALB | 🔴 Not started | 🔴 Not started | 32 | 32 | 0 | [alb-coverage](../../reference/alb-coverage.md) |
| IAM | 🟢 Complete | 🟢 Complete | 98 | 98 | 0 | [iam-coverage](../../reference/iam-coverage.md) |
| Inspector2 | 🔴 Not started | 🔴 Not started | 14 | 14 | 0 | [inspector2-coverage](../../reference/inspector2-coverage.md) |
| KMS | 🔴 Not started | 🟢 Complete | 41 | 41 | 0 | [kms-coverage](../../reference/kms-coverage.md) |
| Lambda | 🟢 Complete | 🟢 Complete | 57 | 57 | 0 | [lambda-coverage](../../reference/lambda-coverage.md) |
| Lambda Web Functions | 🔴 Not started | 🔴 Not started | 20 | 20 | 0 | [lambda-web-coverage](../../reference/lambda-web-coverage.md) |
| Managed Service for Apache Flink | 🔴 Not started | 🔴 Not started | 15 | 15 | 0 | [flink-coverage](../../reference/flink-coverage.md) |
| MSK | 🔴 Not started | 🔴 Not started | 17 | 17 | 0 | [msk-coverage](../../reference/msk-coverage.md) |
| Resource Groups | 🔴 Not started | 🔴 Not started | 19 | 19 | 0 | [resource-groups-coverage](../../reference/resource-groups-coverage.md) |
| S3 | 🟡 In progress | 🟢 Complete | 88 | 88 | 0 | [s3-coverage](../../reference/s3-coverage.md) |
| SecretsManager | 🔴 Not started | 🟢 Complete | 22 | 22 | 0 | [secretsmanager-coverage](../../reference/secretsmanager-coverage.md) |
| SES | 🔴 Not started | 🔴 Not started | 39 | 39 | 0 | [ses-coverage](../../reference/ses-coverage.md) |
| SES v2 | 🔴 Not started | 🔴 Not started | 46 | 46 | 0 | [sesv2-coverage](../../reference/sesv2-coverage.md) |
| SNS | 🔴 Not started | 🟢 Complete | 28 | 28 | 0 | [sns-coverage](../../reference/sns-coverage.md) |
| SQS | 🔴 Not started | 🟢 Complete | 21 | 21 | 0 | [sqs-coverage](../../reference/sqs-coverage.md) |
| Step Functions | 🔴 Not started | 🟢 Complete | 24 | 24 | 0 | [stepfunctions-coverage](../../reference/stepfunctions-coverage.md) |
| STS | 🟢 Complete | 🟢 Complete | 5 | 5 | 0 | [sts-coverage](../../reference/sts-coverage.md) |
| Transcribe | 🔴 Not started | 🔴 Not started | 4 | 4 | 0 | [transcribe-coverage](../../reference/transcribe-coverage.md) |
| Translate | 🔴 Not started | 🔴 Not started | 4 | 4 | 0 | [translate-coverage](../../reference/translate-coverage.md) |
| WAF (Classic + Regional) | 🔴 Not started | 🔴 Not started | 20 | 20 | 0 | [waf-classic-coverage](../../reference/waf-classic-coverage.md) |
| WAF v2 | 🔴 Not started | 🔴 Not started | 29 | 29 | 0 | [wafv2-coverage](../../reference/wafv2-coverage.md) |

<!-- coverage-index:end -->
