---
title: Infrastructure as code
minutes: 15
summary: Describe what should exist, read the plan, apply it. First on your own Docker, for free.
quiz:
  - q: "The plan shows \"-/+\" next to your database. What does it mean?"
    options:
      - Terraform will delete it and create a new one
      - Terraform will add a second one
      - Only a label changes
      - The database is healthy
    why: Some settings cannot be changed on an existing resource, so Terraform replaces it. For a database that means losing the data. Read every plan for this sign.
  - q: You run terraform apply two times without changing anything. What happens the second time?
    options:
      - Nothing, reality already matches the code
      - Everything is created again
      - You get an error
      - The resources are updated with a new date
    why: You describe the goal and not the steps. Terraform compares and does only what is missing.
  - q: Somebody changes a setting by hand in the web console. What does the next plan show?
    options:
      - The difference, with a proposal to set it back to the code
      - Nothing
      - An error, and Terraform stops working
      - It copies the change into your code
    why: Terraform reads the real state first. This difference is called drift. Either you apply and undo the manual change, or you put it into the code.
---

You can create a server by clicking in a web console. But who remembers three months later what was clicked? And who can build the same thing again for staging? With infrastructure as code, servers and networks are text files. They are reviewed, they have a history, and you can run them again.

## The idea: describe the goal

A script says *how*: create a network, then a server. If it stops halfway, you clean up by hand. Terraform code says *what* should exist. Terraform compares that with what is there and works out the steps by itself.

[Terraform](https://developer.hashicorp.com/terraform) is the most common tool. [OpenTofu](https://opentofu.org/) is an open-source fork with nearly the same commands and files, so everything here works with both.

## Start without a cloud

Terraform talks to a system through a **provider**. There is one for Docker, so you can learn on your own machine. Look at `labs/solutions/terraform/01-local/main.tf`:

```hcl
terraform {
  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.0"
    }
  }
}

variable "db_password" {
  type      = string
  sensitive = true
}

resource "docker_network" "orders" {
  name = "orders-tf"
}

resource "docker_container" "db" {
  name  = "orders-tf-db"
  image = docker_image.postgres.image_id
  env   = ["POSTGRES_PASSWORD=${var.db_password}"]

  networks_advanced {
    name = docker_network.orders.name
  }
}
```

(Shortened. The full file has the image, the volume and the port too.)

- A `resource` has a type (`docker_network`) and a name that you use inside the code (`orders`).
- `docker_network.orders.name` refers to another resource. From these references Terraform knows the order: first the network, then the container.
- `~> 4.0` allows 4.1 and 4.7, but not 5.0.

## The four commands

```bash
cd labs/solutions/terraform/01-local
export TF_VAR_db_password=orders

terraform init      # download the providers
terraform plan      # show what would change
terraform apply     # show it again, ask, do it
terraform destroy   # delete everything that this code created
```

**Read the plan.** It is the most important habit in this module:

```text
  + create          ~ change in place          - destroy          -/+ replace

Plan: 1 to add, 0 to change, 1 to destroy.
```

If you only wanted to change a label and the plan says "1 to destroy", stop.

Also useful: `terraform fmt` formats the code, `terraform validate` checks it without talking to any cloud.

> **Watch out.** `terraform destroy` deletes real things, including databases. In a real project, protect them with `lifecycle { prevent_destroy = true }` and with the deletion protection of the cloud itself.

## Files

Terraform reads all `.tf` files of a directory as if they were one. The names are only for people. A common split is `versions.tf`, `variables.tf`, `network.tf`, `database.tf`, `outputs.tf`.

Commit the file `.terraform.lock.hcl`, which records the exact provider versions. Do not commit the directory `.terraform/`, the state files or `*.tfvars` files with secrets.

## Try it

1. Run the local example and connect to the database on port 5433.
2. Run `terraform plan` again. It should say "no changes".
3. Create drift: `docker rm -f orders-tf-db`, then `terraform plan`. What does Terraform want to do?
4. Change `db_port` to 5434 with `terraform plan -var db_port=5434`. Is the container changed or replaced? Which line of the plan says why?
