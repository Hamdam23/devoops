# Terraform against your own Docker daemon: free, fast, and safe to destroy.
terraform {
  required_version = ">= 1.10"

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.0"
    }
  }
}

provider "docker" {}

variable "db_password" {
  description = "Password for the local Postgres"
  type        = string
  sensitive   = true
}

variable "db_port" {
  description = "Port on your machine"
  type        = number
  default     = 5433
}

resource "docker_network" "orders" {
  name = "orders-tf"
}

resource "docker_volume" "db" {
  name = "orders-tf-db"
}

resource "docker_image" "postgres" {
  name         = "postgres:18-alpine"
  keep_locally = true
}

resource "docker_container" "db" {
  name  = "orders-tf-db"
  image = docker_image.postgres.image_id

  env = [
    "POSTGRES_DB=orders",
    "POSTGRES_USER=orders",
    "POSTGRES_PASSWORD=${var.db_password}",
  ]

  networks_advanced {
    name = docker_network.orders.name
  }

  ports {
    ip       = "127.0.0.1"
    internal = 5432
    external = var.db_port
  }

  volumes {
    volume_name    = docker_volume.db.name
    container_path = "/var/lib/postgresql"
  }
}

output "jdbc_url" {
  value = "jdbc:postgresql://localhost:${var.db_port}/orders"
}
