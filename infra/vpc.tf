variable "vpc_cidr" {
  description = "VPC CIDR block"
  type        = string
  default     = "10.0.0.0/16"
}

variable "az_count" {
  description = "Number of AZs to use"
  type        = number
  default     = 2
}

data "aws_availability_zones" "available" {
  state = "available"
}

resource "aws_vpc" "main" {
  cidr_block           = var.vpc_cidr
  enable_dns_hostnames = true
  enable_dns_support   = true

  tags = merge(local.common_tags, {
    Name = "${var.environment}-vpc"
  })
}

# Calculate subnet CIDRs
locals {
  # For standard split: allocate /20 blocks for public and private per AZ
  # We'll carve 4 subnets total for az_count=2: public[0,1], private[0,1]
  public_subnet_cidrs = [
    for i in range(var.az_count) : cidrsubnet(var.vpc_cidr, 4, i) # /20s
  ]
  private_subnet_cidrs = [
    for i in range(var.az_count) : cidrsubnet(var.vpc_cidr, 4, i + 8)
  ]
}

resource "aws_subnet" "public" {
  for_each = { for idx, az in slice(data.aws_availability_zones.available.names, 0, var.az_count) : idx => az }

  vpc_id                  = aws_vpc.main.id
  cidr_block              = local.public_subnet_cidrs[tonumber(each.key)]
  availability_zone       = each.value
  map_public_ip_on_launch = true

  tags = merge(local.common_tags, {
    Name = "${var.environment}-public-${each.value}"
    Tier = "public"
  })
}

resource "aws_subnet" "private" {
  for_each = { for idx, az in slice(data.aws_availability_zones.available.names, 0, var.az_count) : idx => az }

  vpc_id            = aws_vpc.main.id
  cidr_block        = local.private_subnet_cidrs[tonumber(each.key)]
  availability_zone = each.value

  tags = merge(local.common_tags, {
    Name = "${var.environment}-private-${each.value}"
    Tier = "private"
  })
}
