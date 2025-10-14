# Terraform IaC Tasks for AWS Deployment (EC2-based)

Status: Planning only. Do not implement until approved.

## Parameters (Confirmed)
- Cloud: AWS
- Region: us-east-1
- VPC CIDR: 10.0.0.0/16
- Subnets: Public and Private (across at least two AZs)
- Compute: EC2 t3.medium
- Database: RDS PostgreSQL db.t3.small (engine Postgres 15)
- DB Storage: 20 GB initial (enable storage autoscaling later if needed)
- Access: SSM Session Manager only (no SSH keys)
- TLS/Domain: HTTP via public IP initially (no ALB/ACM/Route53 yet)
- Environments: dev and stage (multi-env)
- CI/CD: GitHub OIDC for ECR pushes and optional Terraform plan/apply

## Scope
- Containerized Node.js API with static UI, using PostgreSQL and GitHub webhook.
- EC2-based compute (not ECS) per requirement; Docker installed via user data.
- Managed DB: Amazon RDS for PostgreSQL.

## High-Level Architecture
- VPC 10.0.0.0/16 with public/private subnets across 2+ AZs (standard CIDR splits).
- Internet Gateway; NAT Gateway optional. If required for private egress, use a single shared NAT to reduce cost.
- EC2 instance in public subnet with Docker; pulls app image from ECR and runs container.
- Security groups: allow HTTP (80) to EC2 from 0.0.0.0/0; restrict RDS (5432) to EC2 SG only.
- Secrets in AWS Secrets Manager / SSM Parameter Store.
- CloudWatch for logs/metrics/alarms.
- Deferred: ALB + ACM + Route53 for HTTPS and domain (future phase).

---

## Task List

- [ ] Confirm deployment parameters (AWS us-east-1, 10.0.0.0/16, public/private)
  - Acceptance:
    - Parameters recorded in `TASK_PROGRESS.md` and referenced in variables.

- [ ] Initialize Terraform repo structure and remote state (S3+DynamoDB)
  - Deliverables:
    - `infra/` structure with providers, versions, backend state (S3 bucket with versioning, DynamoDB lock table).
    - `README` with init/apply instructions.

- [ ] Create VPC 10.0.0.0/16 with 2+ AZ public/private subnets
  - Deliverables:
    - Standard subnet CIDR allocation across AZs (public/private).

- [ ] Add IGW, optional NAT GW (shared), route tables, and associations
  - Deliverables:
    - Public subnets have direct internet access via IGW.
    - If private subnets need egress, single shared NAT GW to reduce cost.

- [ ] Provision security groups for EC2 and RDS
  - Deliverables:
    - EC2 SG: inbound 80 from 0.0.0.0/0, SSH disabled (SSM only), egress as needed.
    - RDS SG: inbound 5432 from EC2 SG only.

- [ ] Create IAM roles: EC2 instance profile (SSM, ECR, CloudWatch), CI OIDC
  - Deliverables:
    - Instance profile with permissions for SSM (no SSH needed), ECR pull, CloudWatch logs.
    - GitHub OIDC role to push to ECR and optionally run Terraform.

- [ ] Create ECR repository for app image
  - Deliverables:
    - ECR repo with lifecycle policy, image scanning, encryption; output repository URL.

- [ ] Provision RDS PostgreSQL in private subnets
  - Deliverables:
    - Engine: Postgres 15, class: db.t3.small, storage: 20 GB initial.
    - DB subnet group, parameter group, backup window, maintenance window, deletion protection toggle.

- [ ] Store secrets in Secrets Manager/SSM (DB URL, session, webhooks)
  - Deliverables:
    - Secure storage for `DATABASE_URL`, `SESSION_SECRET`, `GITHUB_WEBHOOK_SECRET`, `CORS_ORIGIN`, optional `SLACK_WEBHOOK_URL`, SMTP values.
    - IAM policy for EC2 instance role to read required parameters.

- [ ] Create EC2 instance (t3.medium) in public subnet with Docker user-data
  - Deliverables:
    - AMI (Amazon Linux 2/2023), instance type t3.medium, keyless access via SSM, user-data installs Docker and runs container.

- [ ] Deploy container on EC2 from ECR; expose on HTTP (port 80)
  - Deliverables:
    - Systemd or user-data script to `docker run` app with correct env wiring from SSM/Secrets.
    - Security group configured for public HTTP access.

- [ ] Configure CloudWatch logs/alarms for EC2, RDS, status checks
  - Deliverables:
    - Log group with retention; alarms on CPU, status checks, RDS CPU/storage, and reachability.

- [ ] Define variables, outputs, and env workspaces
  - Deliverables:
    - `variables.tf`, `outputs.tf`; workspaces or per-env folders for dev and stage.

- [ ] Author Deployment Guide and Prompt Logs
  - Deliverables:
    - `deployment.md` with how to apply Terraform & deploy app.
    - `prompts.md` with representative AI prompts/examples.

---

## Environment Variables Mapping

From current app configuration:
- `DATABASE_URL` (Secret)
- `SESSION_SECRET` (Secret)
- `SEED_ADMIN_USERNAME`, `SEED_ADMIN_PASSWORD` (Non-prod only)
- `CORS_ORIGIN` (Parameter)
- `GITHUB_WEBHOOK_SECRET` (Secret)
- `SLACK_WEBHOOK_URL` (Secret/Parameter; optional)
- `SMTP_HOST`, `SMTP_PORT` (Parameter; optional)
- `PORT` (default 3000)

## Non-Goals (initial phase)
- No Kubernetes (EKS) or ECS; EC2 only per requirement.
- No ALB/ACM/Route53 initially; consider in a future phase for HTTPS and domain.

## Open Questions
- None pending. Ready to implement upon approval.
