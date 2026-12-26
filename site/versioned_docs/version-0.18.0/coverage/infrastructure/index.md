---
title: Infrastructure coverage
---

The services the emulator groups as Infrastructure: compute, databases, networking,
registries and the control planes that manage them.

<!-- coverage-index:begin -->

| Service | GUI | CLI | Operations | Tested | Blocked | Page |
| --- | --- | --- | ---: | ---: | ---: | --- |
| Account | 🟢 Complete | 🟢 Complete | 4 | 4 | 0 | [account-coverage](../../reference/account-coverage.md) |
| Amplify Gen 3 | 🔴 Not started | 🔴 Not started | 83 | 83 | 0 | [amplifygen3-coverage](../../reference/amplifygen3-coverage.md) |
| AppConfig | 🔴 Not started | 🔴 Not started | 33 | 33 | 0 | [appconfig-coverage](../../reference/appconfig-coverage.md) |
| Application Auto Scaling | 🔴 Not started | 🔴 Not started | 6 | 6 | 0 | [application-autoscaling-coverage](../../reference/application-autoscaling-coverage.md) |
| Athena | 🔴 Not started | 🔴 Not started | 32 | 32 | 0 | [athena-coverage](../../reference/athena-coverage.md) |
| Aurora DSQL | 🔴 Not started | 🔴 Not started | 16 | 16 | 0 | [dsql-coverage](../../reference/dsql-coverage.md) |
| AutoScaling | 🔴 Not started | 🔴 Not started | 23 | 23 | 0 | [autoscaling-coverage](../../reference/autoscaling-coverage.md) |
| Batch | 🔴 Not started | 🔴 Not started | 10 | 10 | 0 | [batch-coverage](../../reference/batch-coverage.md) |
| Cloud Map | 🔴 Not started | 🔴 Not started | 29 | 29 | 0 | [cloud-map-coverage](../../reference/cloud-map-coverage.md) |
| CodeBuild | 🔴 Not started | 🔴 Not started | 11 | 11 | 0 | [codebuild-coverage](../../reference/codebuild-coverage.md) |
| CodeDeploy | 🔴 Not started | 🔴 Not started | 5 | 5 | 0 | [codedeploy-coverage](../../reference/codedeploy-coverage.md) |
| Cognito | 🔴 Not started | 🟡 In progress | 104 | 104 | 0 | [cognito-coverage](../../reference/cognito-coverage.md) |
| DocumentDB | 🔴 Not started | 🔴 Not started | 15 | 15 | 0 | [documentdb-coverage](../../reference/documentdb-coverage.md) |
| EBS | 🔴 Not started | 🟢 Complete | 17 | 17 | 0 | [ebs-coverage](../../reference/ebs-coverage.md) |
| EC2 | 🟢 Complete | 🟢 Complete | 180 | 178 | 2 | [ec2-coverage](../../reference/ec2-coverage.md) |
| ECR | 🟢 Complete | 🟢 Complete | 26 | 26 | 0 | [ecr-coverage](../../reference/ecr-coverage.md) |
| ECS | 🔴 Not started | 🔴 Not started | 62 | 62 | 0 | [ecs-coverage](../../reference/ecs-coverage.md) |
| EFS | 🔴 Not started | 🔴 Not started | 28 | 28 | 0 | [efs-coverage](../../reference/efs-coverage.md) |
| EKS | 🔴 Not started | 🔴 Not started | 34 | 34 | 0 | [eks-coverage](../../reference/eks-coverage.md) |
| ElastiCache | 🟢 Complete | 🟢 Complete | 41 | 41 | 0 | [elasticache-coverage](../../reference/elasticache-coverage.md) |
| EMR | 🔴 Not started | 🔴 Not started | 22 | 22 | 0 | [emr-coverage](../../reference/emr-coverage.md) |
| EventBridge Scheduler | 🔴 Not started | 🔴 Not started | 12 | 12 | 0 | [eventbridge-scheduler-coverage](../../reference/eventbridge-scheduler-coverage.md) |
| Firehose | 🔴 Not started | 🔴 Not started | 12 | 12 | 0 | [firehose-coverage](../../reference/firehose-coverage.md) |
| Glue | 🔴 Not started | 🔴 Not started | 89 | 89 | 0 | [glue-coverage](../../reference/glue-coverage.md) |
| IoT Core | 🔴 Not started | 🔴 Not started | 75 | 75 | 0 | [iot-coverage](../../reference/iot-coverage.md) |
| IoT Jobs | 🔴 Not started | 🔴 Not started | 20 | 20 | 0 | [iot-jobs-coverage](../../reference/iot-jobs-coverage.md) |
| IoT Wireless | 🔴 Not started | 🔴 Not started | 1 | 1 | 0 | [iot-wireless-coverage](../../reference/iot-wireless-coverage.md) |
| OpenSearch Serverless | 🔴 Not started | 🔴 Not started | 19 | 19 | 0 | [opensearch-serverless-coverage](../../reference/opensearch-serverless-coverage.md) |
| OpenSearch Service | 🔴 Not started | 🔴 Not started | 13 | 13 | 0 | [opensearch-coverage](../../reference/opensearch-coverage.md) |
| Organizations | 🔴 Not started | 🔴 Not started | 28 | 28 | 0 | [organizations-coverage](../../reference/organizations-coverage.md) |
| RDS | 🔴 Not started | 🔴 Not started | 66 | 66 | 0 | [rds-coverage](../../reference/rds-coverage.md) |
| RDS Data API | 🔴 Not started | 🔴 Not started | 5 | 5 | 0 | [rds-data-api-coverage](../../reference/rds-data-api-coverage.md) |
| Route53 | 🟡 In progress | 🟢 Complete | 19 | 19 | 0 | [route53-coverage](../../reference/route53-coverage.md) |
| S3 Files | 🟢 Complete | 🟢 Complete | 21 | 21 | 0 | [s3-files-coverage](../../reference/s3-files-coverage.md) |
| S3 Tables | 🟢 Complete | 🟢 Complete | 39 | 39 | 0 | [s3tables-coverage](../../reference/s3tables-coverage.md) |
| Signer | 🔴 Not started | 🟢 Complete | 9 | 9 | 0 | [signer-coverage](../../reference/signer-coverage.md) |
| Transfer Family | 🔴 Not started | 🔴 Not started | 12 | 12 | 0 | [transfer-coverage](../../reference/transfer-coverage.md) |
| VPC Lattice | 🔴 Not started | 🔴 Not started | 52 | 52 | 0 | [vpc-lattice-coverage](../../reference/vpc-lattice-coverage.md) |

<!-- coverage-index:end -->
