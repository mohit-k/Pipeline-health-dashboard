variable "db_username" {
  description = "Master DB username"
  type        = string
  default     = "postgres"
}

# Generate a random password for the DB if not provided
variable "db_password_override" {
  description = "Optional override for DB password"
  type        = string
  default     = ""
  sensitive   = true
}

resource "random_password" "db" {
  length  = 24
  special = true
}

locals {
  db_password = var.db_password_override != "" ? var.db_password_override : random_password.db.result
}

resource "aws_db_subnet_group" "this" {
  name       = "${var.environment}-rds-subnet-group"
  subnet_ids = [for s in aws_subnet.private : s.id]
  tags = merge(local.common_tags, {
    Name = "${var.environment}-rds-subnet-group"
  })
}

resource "aws_db_parameter_group" "this" {
  name   = "${var.environment}-pg15"
  family = "postgres15"
  tags = merge(local.common_tags, {
    Name = "${var.environment}-pg15"
  })
}

resource "aws_db_instance" "this" {
  identifier              = "${var.environment}-postgres"
  engine                  = "postgres"
  engine_version          = "15"
  instance_class          = "db.t3.small"
  allocated_storage       = 20
  max_allocated_storage   = 20
  storage_encrypted       = true
  db_subnet_group_name    = aws_db_subnet_group.this.name
  vpc_security_group_ids  = [aws_security_group.rds.id]
  username                = var.db_username
  password                = local.db_password
  db_name                 = "dashboard"
  parameter_group_name    = aws_db_parameter_group.this.name
  multi_az                = false
  backup_retention_period = 7
  skip_final_snapshot     = true
  deletion_protection     = false

  tags = merge(local.common_tags, {
    Name = "${var.environment}-postgres"
  })
}

output "database_endpoint" {
  value = aws_db_instance.this.address
}

output "database_port" {
  value = aws_db_instance.this.port
}
