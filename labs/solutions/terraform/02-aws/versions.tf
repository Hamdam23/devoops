terraform {
  required_version = ">= 1.10"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # State starts as a local file. When you work in a team, create a bucket and turn this on:
  # backend "s3" {
  #   bucket       = "YOUR-STATE-BUCKET"
  #   key          = "orders/staging.tfstate"
  #   region       = "eu-central-1"
  #   use_lockfile = true
  # }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "orders"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
