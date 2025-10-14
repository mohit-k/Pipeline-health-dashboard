data "aws_ami" "al2023" {
  most_recent = true
  owners      = ["137112412989"] # Amazon
  filter {
    name   = "name"
    values = ["al2023-ami-*-x86_64"]
  }
}

# Security group already created: aws_security_group.ec2_web

resource "aws_instance" "app" {
  ami                    = data.aws_ami.al2023.id
  instance_type          = "t3.medium"
  subnet_id              = values(aws_subnet.public)[0].id
  associate_public_ip_address = true
  iam_instance_profile   = aws_iam_instance_profile.ec2_instance_profile.name
  vpc_security_group_ids = [aws_security_group.ec2_web.id]

  user_data = <<-EOF
              #!/bin/bash
              set -euo pipefail
              dnf update -y
              dnf install -y docker awscli jq
              systemctl enable docker
              systemctl start docker

              REGION=${AWS_REGION:-${var.aws_region}}
              ENV=${var.environment}

              # ECR login
              aws ecr get-login-password --region $REGION | docker login --username AWS --password-stdin ${aws_ecr_repository.app.repository_url}

              # Fetch secrets
              DB_URL=$(aws secretsmanager get-secret-value --secret-id ${aws_secretsmanager_secret.database_url.name} --query SecretString --output text --region $REGION)
              SESSION_SECRET=$(aws secretsmanager get-secret-value --secret-id ${aws_secretsmanager_secret.session_secret.name} --query SecretString --output text --region $REGION)
              GITHUB_WEBHOOK_SECRET=$(aws secretsmanager get-secret-value --secret-id ${aws_secretsmanager_secret.github_webhook_secret.name} --query SecretString --output text --region $REGION)
              CORS_ORIGIN=$(aws ssm get-parameter --name "/${var.environment}/CORS_ORIGIN" --query Parameter.Value --output text --region $REGION)

              # Pull image (tag expected to be provided via later deployment step; use latest as default)
              IMAGE=${aws_ecr_repository.app.repository_url}:latest
              docker pull $IMAGE || true

              # Run container
              docker rm -f assignment2 || true
              docker run -d --name assignment2 \
                -p 80:3000 \
                -e NODE_ENV=production \
                -e DATABASE_URL="$DB_URL" \
                -e SESSION_SECRET="$SESSION_SECRET" \
                -e GITHUB_WEBHOOK_SECRET="$GITHUB_WEBHOOK_SECRET" \
                -e CORS_ORIGIN="$CORS_ORIGIN" \
                $IMAGE
              EOF

  tags = merge(local.common_tags, {
    Name = "${var.environment}-app-ec2"
  })
}

output "ec2_public_ip" {
  value = aws_instance.app.public_ip
}

output "ec2_public_dns" {
  value = aws_instance.app.public_dns
}
