---
title: From zero to a running service on AWS
minutes: 15
summary: Which way to run a container fits your team, and what a sensible first setup looks like.
quiz:
  - q: You have one service, two developers and few users. What is the most sensible choice?
    options:
      - One server with Docker, or ECS Fargate, plus RDS
      - A Kubernetes cluster in three regions
      - Your own data centre
      - PostgreSQL in a container on the same server, without backups
    why: Start with the smallest thing that is reliable enough. A cluster needs care every week. The database is the part where it pays to use a managed service from the first day.
  - q: Where does the app on the server get its database password in this setup?
    options:
      - From Secrets Manager, using the role of the server
      - From the Git repository
      - From the Docker image
      - From a sticky note
    why: AWS creates the password and stores it. The role may read this one secret. Nobody has to know the value.
  - q: You finished a test with the AWS setup. What is the last step?
    options:
      - terraform destroy, then a look into the console to check that nothing is left
      - Close the browser
      - Stop the server and keep everything else
      - Delete your local Terraform files
    why: A stopped server still costs money for its disk, and the database runs on. If you delete the local state first, Terraform forgets what it created and you must delete it by hand.
---

Time to put the pieces together. There are several ways to run your image in the cloud, and the right one depends more on your team than on your traffic.

## Choose where to run it

| Option | Good when | The price |
| --- | --- | --- |
| **One EC2 server** with Docker | One or two services, a few seconds of downtime are fine | You update the server yourself |
| **ECS with Fargate** | Several services, no wish to run servers | Specific to AWS |
| **EKS** (Kubernetes) | Many services and teams | A platform that needs care |
| **Lambda** | Rare or very uneven traffic | Cold starts, time limits, other way of writing apps |

A simple path that many companies take: start with one server, move to ECS when you need two copies, and go to Kubernetes when many teams share a platform. Your image stays the same at every step. That is the point of containers.

## The lab setup

The code in `labs/solutions/terraform/02-aws` creates this:

- A VPC with two public and two private subnets
- One small ARM server (`t4g.small`) with Docker and nginx
- PostgreSQL in RDS, private, encrypted, with seven days of backups
- A role for the server that may read exactly one secret

It opens only the ports 80 and 443. There is no SSH. You get a shell with your AWS login:

```bash
aws ssm start-session --target "$(terraform output -raw instance_id)"
```

> **Watch out.** This costs money, roughly 30 to 40 dollars if it runs for a whole month. For a lab of two hours it is cents. The next module explains the commands. Run `terraform destroy` when you are done.

## Start the app on the server

The server is ARM, so your image must be built for `linux/arm64`. Read the password with the role and start the container:

```bash
secret="$(aws secretsmanager get-secret-value \
  --secret-id "$DB_SECRET_ARN" --query SecretString --output text)"

DB_PASSWORD="$(jq -r .password <<< "$secret")" \
DB_URL="jdbc:postgresql://$DB_ADDRESS:5432/orders" \
DB_USER=orders \
docker run -d --name orders-api --restart unless-stopped \
  -e DB_PASSWORD -e DB_URL -e DB_USER \
  -p 127.0.0.1:8080:8080 ghcr.io/you/orders-api:3f9c2ab
```

`-e DB_PASSWORD` without a value takes it from the environment, so it does not appear in the list of processes. Then put `labs/solutions/nginx/orders.conf` in front of it, point your domain to the server and get a certificate with certbot.

In a real product the app reads the secret itself, or the platform does it (ECS and Kubernetes can both do that). RDS can also change the password by itself from time to time, and then a value that you copied once stops working.

## Is it good enough for production?

Ask these questions about every setup:

1. **What happens if this machine dies?** Here: downtime until you create a new one. Terraform makes that minutes, not days.
2. **What happens if the data is gone?** RDS has backups. Have you ever restored one?
3. **Who notices when it is down?** Up to now, nobody. See the Observability module.
4. **Can somebody else run it?** Yes, because it is all in Git.

For a small product, honest answers to these four matter more than any fashionable tool.

## Try it

1. Without an account: read all files in `labs/solutions/terraform/02-aws` and list what each would cost per month.
2. With an account: come back after the Terraform module, create it, deploy your image, call it from your phone and destroy it on the same day.
