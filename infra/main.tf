terraform {
  backend "s3" {}
}

locals {
  common_tags = merge({
    "Project"     = "assignment-2",
    "Environment" = var.environment,
  }, var.tags)
}
