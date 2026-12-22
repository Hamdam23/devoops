---
title: Terraform in a team
minutes: 10
summary: Plan in the pull request, apply after the merge, and nobody clicks in the console.
quiz:
  - q: Why should the pipeline show the plan in the pull request?
    options:
      - The reviewer sees what will really happen, not only the changed code
      - It is faster than a local plan
      - Terraform needs a pull request to work
      - It saves money
    why: One changed line can replace a database. In the code it looks harmless, in the plan it says "destroy".
  - q: What is the difference between Terraform and Ansible in most teams?
    options:
      - Terraform creates infrastructure, Ansible configures what is inside existing servers
      - Terraform is for AWS, Ansible for Azure
      - Ansible is the newer version of Terraform
      - Terraform is only for networks
    why: The two can overlap, but this split works well. With containers you need less of the second part, because the image already holds the configuration.
  - q: There was an incident and a colleague raised a limit by hand in the console. What now?
    options:
      - Put the change into the code soon, otherwise the next apply removes it
      - Nothing, the problem is solved
      - Run apply at once
      - Delete the state
    why: A manual fix in an emergency is fine. But the code is the truth for Terraform, so the next apply sets the limit back, and the incident returns.
---

Alone on your laptop, `plan` and `apply` are enough. With five people you need an agreement, or you will overwrite each other's work.

## The flow

1. You change the code on a branch and open a pull request.
2. The pipeline runs `fmt`, `validate` and `plan` and shows the plan in the pull request.
3. A colleague reads the *plan*, not only the code.
4. After the merge, the pipeline applies exactly this plan.
5. People have read access to the cloud account. Only the pipeline can write.

```yaml
name: infrastructure
on:
  pull_request:
    paths: ["infrastructure/**"]

permissions:
  contents: read
  id-token: write

jobs:
  plan:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: infrastructure/environments/staging
    steps:
      - uses: actions/checkout@v7
      - uses: hashicorp/setup-terraform@v4
      - uses: aws-actions/configure-aws-credentials@v6
        with:
          role-to-assume: arn:aws:iam::123456789012:role/terraform-plan
          aws-region: eu-central-1
      - run: terraform fmt -check -recursive
      - run: terraform init -input=false
      - run: terraform validate
      - run: terraform plan -input=false -out=tfplan
```

The role for the plan may only read. A second role, which can write, is only for the job on `main`. Use OIDC for both, as in the lesson about [secrets](#cicd-secrets).

`-out=tfplan` saves the plan, and `terraform apply tfplan` does exactly that and nothing else. If the world changed in between, Terraform refuses. Be careful with the file: it can contain secrets, like the state.

## Drift

Run a plan every night and send a message if it is not empty. `terraform plan -detailed-exitcode` returns 2 when there are changes. A difference has one of two reasons: somebody changed something by hand, or the provider has a new default. You want to know about both before the next real change.

## What Terraform is not for

- **Deploying your app every day.** Some teams do it, but the plan for a new image should not also be able to change the network. Let Terraform create the place, and let the pipeline deploy into it.
- **Configuring servers from the inside**: users, packages, files. For that there is **Ansible**. It connects with SSH and brings a server into a described state:

```yaml
- hosts: api
  become: true
  tasks:
    - name: nginx is installed
      ansible.builtin.package:
        name: nginx
        state: present
    - name: our configuration is in place
      ansible.builtin.copy:
        src: orders.conf
        dest: /etc/nginx/conf.d/orders.conf
      notify: reload nginx
  handlers:
    - name: reload nginx
      ansible.builtin.service:
        name: nginx
        state: reloaded
```

You see the same idea again: describe the state, run it as often as you want.

> **Watch out.** Check who may approve changes to the pipeline itself. Whoever can change the workflow file can run anything with the role of the pipeline.

## Try it

1. Take the code in `labs/solutions/terraform/02-aws`, and write a workflow that runs `fmt -check`, `init -backend=false` and `validate` for it. This needs no AWS account.
2. Break the format of one file in a pull request and see whether the pipeline catches it.
