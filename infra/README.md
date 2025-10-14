# Infra (Terraform) Setup

Status: Initialized. See environment backend configs. Resources provisioned when you run apply.

## Structure

- `providers.tf` – AWS and random providers
- `versions.tf` – Terraform version constraint
- `variables.tf` – Shared variables (region, environment, tags)
- `main.tf` – Backend declaration and common tags
- `vpc.tf` – VPC and subnets
- `routing.tf` – IGW, optional NAT, route tables
- `security.tf` – Security groups for EC2 and RDS
- `iam.tf` – IAM for EC2 and GitHub OIDC
- `ecr.tf` – ECR repository
- `rds.tf` – RDS PostgreSQL (15)
- `secrets.tf` – Secrets Manager and SSM params
- `ec2.tf` – EC2 instance and user-data
- `envs/dev` & `envs/stage` – backend.hcl and tfvars

## Init and Apply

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

Update backend placeholders (`bucket`, `dynamodb_table`) in `envs/*/backend.hcl` before `init`.
