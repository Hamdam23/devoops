---
title: State
minutes: 12
summary: The file that connects your code to real things, and why a team must share it.
quiz:
  - q: What happens if you lose the state file?
    options:
      - The infrastructure still exists, but Terraform does not know it any more and wants to create everything again
      - All servers are deleted
      - Nothing, it is only a cache
      - The code stops being valid
    why: The state is the only link between "aws_db_instance.orders" in the code and the real database with its ID. You would have to import each resource again.
  - q: Why does the state need a lock?
    options:
      - So that two people cannot apply at the same time
      - So that nobody can read it
      - To make it smaller
      - To stop changes on weekends
    why: Two runs at once would both read the old state, and one would overwrite the result of the other.
  - q: Why is the state file a secret?
    options:
      - It can hold passwords and keys in plain text
      - It contains your source code
      - It shows the price of the infrastructure
      - It is encrypted with your password
    why: Terraform stores all attributes of a resource, also the sensitive ones. "sensitive = true" hides them only on the screen. Restrict who can read the bucket.
---

You run `terraform apply` and a database appears. How does Terraform know tomorrow that this database belongs to that line of code? It writes it down, in the **state**.

## What is in it

The state is a JSON file, `terraform.tfstate`. For each resource in the code it holds the real ID and all attributes. A plan compares three things:

```text
   code  (what you want)
     │
     ▼
   state (what Terraform created last time)  ◀── refresh ──  real world (what is there now)
     │
     ▼
   plan  (what has to change)
```

You never edit this file by hand. There are commands for looking at it:

```bash
terraform state list                       # everything that Terraform manages
terraform state show aws_instance.api      # all attributes of one resource
terraform output -raw public_ip            # one output, good for scripts
```

## Sharing it

On your laptop, the state is a local file. In a team that does not work: your colleague has no state and would create everything a second time. So the state goes into shared storage, a **backend**:

```hcl
terraform {
  backend "s3" {
    bucket       = "acme-terraform-state"
    key          = "orders/staging.tfstate"
    region       = "eu-central-1"
    use_lockfile = true
  }
}
```

`use_lockfile` creates a small lock file in the bucket while somebody applies. (Older examples use a DynamoDB table for this. That is not necessary any more since Terraform 1.10.)

Create the bucket once by hand, and turn on **versioning**, so that you can go back to an older state. Block public access and let only the people and pipelines read it that need to.

After you add the backend, `terraform init -migrate-state` moves your local state there.

## Changing code without destroying things

You rename a resource in the code:

```hcl
resource "aws_instance" "server" { ... }   # before: "api"
```

For Terraform, `api` is gone and `server` is new. The plan says: destroy one, create one. Tell it that this is the same thing:

```hcl
moved {
  from = aws_instance.api
  to   = aws_instance.server
}
```

Now the plan shows no destruction.

## Bringing existing things into Terraform

Somebody created a bucket by hand, and you want it in the code. Write the resource, and add:

```hcl
import {
  to = aws_s3_bucket.invoices
  id = "acme-invoices"
}
```

`terraform plan` shows what would differ. Change the code until the plan has no changes, then apply.

## Smaller states

Do not put everything into one state. If network, databases and ten services share one, each small change is a risk for all, and each plan takes minutes. Split by how often things change and by who owns them, for example `network`, `database`, `orders-api`, and each of them per environment.

> **Watch out.** If a run is killed, the lock can stay. `terraform force-unlock ID` removes it. First make sure that really nobody is applying, because the message tells you who took the lock and when.

## Try it

1. In the local example, open `terraform.tfstate` in an editor and search for your database password. That is why it does not belong in Git.
2. Rename `docker_network.orders` to `docker_network.main` in the code, everywhere, and run `plan`. Add a `moved` block and run it again.
