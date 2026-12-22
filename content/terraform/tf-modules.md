---
title: Variables, modules and environments
minutes: 12
summary: Use the same code for staging and production without copying it.
quiz:
  - q: What is the best way to keep staging and production similar?
    options:
      - One module, called two times with different values
      - Copy the directory and change the copy
      - One environment with two names
      - A script that replaces text in the files
    why: With copies, somebody fixes one and forgets the other. With a module, both use the same code, and the difference is a short list of values.
  - q: count makes three servers. You remove the first one from the list. What is the danger?
    options:
      - All later items move one position, so Terraform may replace them
      - Nothing, only the first is deleted
      - Terraform stops with an error
      - The servers get new passwords
    why: count identifies by position. With for_each each item has its own key, and removing one does not touch the others.
  - q: What is a validation block in a variable good for?
    options:
      - It stops a wrong value before anything is changed
      - It tests the server after it was created
      - It checks the format of the code
      - It encrypts the value
    why: An error message in one second is better than a half-created environment with the name "prodution".
---

Your staging environment works. Now you need production: the same, but bigger, with deletion protection. The wrong answer is copy and paste.

## Variables, locals, outputs

```hcl
variable "environment" {
  type = string

  validation {
    condition     = contains(["staging", "production"], var.environment)
    error_message = "Use staging or production."
  }
}

locals {
  name = "orders-${var.environment}"
}

output "db_address" {
  value = aws_db_instance.orders.address
}
```

Think of a function: variables are the parameters, locals are local variables, and outputs are the return value.

Values come from a file `production.tfvars` with `-var-file`, from environment variables such as `TF_VAR_environment`, or from the command line.

A small condition is often enough for differences between environments:

```hcl
deletion_protection = var.environment == "production"
```

## Modules

A module is a directory with `.tf` files that you call from another place. You already have one: every directory with Terraform code is a module.

```text
infrastructure/
├── modules/
│   └── orders/          variables.tf  network.tf  database.tf  compute.tf  outputs.tf
└── environments/
    ├── staging/         main.tf  (calls the module, small values)
    └── production/      main.tf  (calls the module, big values)
```

```hcl
module "orders" {
  source = "../../modules/orders"

  environment       = "production"
  instance_type     = "t4g.large"
  db_instance_class = "db.m8g.large"
}
```

Each environment has its own directory and its own state. An error in staging cannot touch production, and you see in the path where you are.

Terraform also has *workspaces*, which are several states for one directory. For staging and production they are risky, because the only sign of where you are is a command that you must remember to run.

## Many of the same kind

```hcl
resource "aws_sqs_queue" "queue" {
  for_each = toset(["orders-created", "orders-paid", "orders-shipped"])
  name     = each.value
}
```

Use `for_each` with names rather than `count` with numbers. When you delete the first of three with `count`, the second becomes the first, and Terraform wants to change all of them.

## Modules from other people

The public registry has good modules, for example for a VPC. They save time, but they are big, because they must fit everybody. Always write a fixed version, and read what they create before you use them.

> **Watch out.** Do not write modules too early. A module that wraps one resource and passes on 20 variables only adds a layer. Wait until you need the same thing a second time.

## Try it

1. Make a module out of the local Docker example: move the files to `modules/db`, and call it two times with other names and ports. You will need a variable for the name.
2. Give the port variable a validation that allows only values above 1024. Then try 80.
