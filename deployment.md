# Deployment Guide

This guide describes deploying the Assignment-2 app to AWS in dev and stage using Terraform and GitHub Actions.

## Prerequisites
- AWS account with admin access to set up remote state once
- S3 bucket for Terraform state (versioning enabled)
- DynamoDB table for state locking (partition key `LockID` as string)
- GitHub OIDC IAM role created by Terraform or manually (see infra/iam.tf); capture its ARN per environment
- GitHub repo secrets configured:
  - `AWS_ROLE_TO_ASSUME_DEV` – IAM role ARN for dev
  - `AWS_ROLE_TO_ASSUME_STAGE` – IAM role ARN for stage
  - Optional: `AWS_REGION` (defaults to us-east-1)

## Terraform Remote State (One-time)
Create an S3 bucket and DynamoDB table (names referenced in `infra/envs/*/backend.hcl`). Update the placeholders:
- `infra/envs/dev/backend.hcl`
- `infra/envs/stage/backend.hcl`

Example values:
- Bucket: `your-tf-state-bucket`
- Table: `your-tf-locks`

## Provision Infra
Run for each environment.

Dev:
```bash
cd infra
terraform init -backend-config=envs/dev/backend.hcl
terraform workspace new dev || true
terraform workspace select dev
terraform apply -var-file=envs/dev/terraform.tfvars
```

Stage:
```bash
cd infra
terraform init -backend-config=envs/stage/backend.hcl
terraform workspace new stage || true
terraform workspace select stage
terraform apply -var-file=envs/stage/terraform.tfvars
```

Outputs include:
- `ecr_repository_url`
- `ec2_public_ip` and `ec2_public_dns`
- `database_endpoint` and `database_port`

## Build and Push Image
Use the GitHub Action `Build and Push ECR` and choose the environment (dev or stage). It will:
- Assume the environment role via OIDC
- Log in to ECR
- Build the Docker image
- Push tags: `latest` and the commit SHA

The EC2 user-data pulls `:latest` by default.

## Accessing the App
- Use the `ec2_public_ip` or `ec2_public_dns` output
- Port 80 is open; the app listens on 3000 inside the container and is mapped to 80 externally

## Updating Configuration
- Secrets (DATABASE_URL, SESSION_SECRET, GITHUB_WEBHOOK_SECRET) are stored in Secrets Manager
- CORS_ORIGIN is in SSM Parameter Store under `/${env}/CORS_ORIGIN`
- Update values and then restart the container on EC2 (via SSM) or re-run the user-data flow

## Rollback
- Re-run the image push with the previous known-good image SHA tagged as `latest`
- Or connect via SSM Session Manager and `docker run` the previous SHA manually

## Troubleshooting
- Check EC2 system logs and Docker logs via SSM or CloudWatch (if agent configured)
- Verify security groups (HTTP 80 allowed to EC2; RDS 5432 allowed from EC2 SG)
- Confirm Secrets Manager/SSM values and IAM permissions on the instance profile
