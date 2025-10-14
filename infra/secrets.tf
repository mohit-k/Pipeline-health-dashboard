# Compose DATABASE_URL from RDS outputs
locals {
  database_url = "postgresql://${var.db_username}:${local.db_password}@${aws_db_instance.this.address}:${aws_db_instance.this.port}/dashboard"
}

resource "random_password" "session" {
  length  = 32
  special = true
}

resource "random_password" "webhook" {
  length  = 32
  special = true
}

# Secrets Manager for sensitive values
resource "aws_secretsmanager_secret" "database_url" {
  name = "${var.environment}/DATABASE_URL"
}

resource "aws_secretsmanager_secret_version" "database_url" {
  secret_id     = aws_secretsmanager_secret.database_url.id
  secret_string = local.database_url
}

resource "aws_secretsmanager_secret" "session_secret" {
  name = "${var.environment}/SESSION_SECRET"
}

resource "aws_secretsmanager_secret_version" "session_secret" {
  secret_id     = aws_secretsmanager_secret.session_secret.id
  secret_string = random_password.session.result
}

resource "aws_secretsmanager_secret" "github_webhook_secret" {
  name = "${var.environment}/GITHUB_WEBHOOK_SECRET"
}

resource "aws_secretsmanager_secret_version" "github_webhook_secret" {
  secret_id     = aws_secretsmanager_secret.github_webhook_secret.id
  secret_string = random_password.webhook.result
}

# SSM Parameters for less sensitive values
resource "aws_ssm_parameter" "cors_origin" {
  name  = "/${var.environment}/CORS_ORIGIN"
  type  = "String"
  value = "*"
}

# Optional Slack/SMTP can be added later

output "secrets_manager_arns" {
  value = {
    DATABASE_URL          = aws_secretsmanager_secret.database_url.arn
    SESSION_SECRET        = aws_secretsmanager_secret.session_secret.arn
    GITHUB_WEBHOOK_SECRET = aws_secretsmanager_secret.github_webhook_secret.arn
  }
}
