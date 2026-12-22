---
title: How to think about a cloud
minutes: 11
summary: Hundreds of services, but you need about eight. What they are, and what they cost you.
quiz:
  - q: Who installs security updates for PostgreSQL when you use RDS?
    options:
      - AWS, in a maintenance window that you choose
      - You, over SSH
      - Nobody, databases need no updates
      - The developers of Spring
    why: That is what "managed" means. You still own the data model, the users, the network rules and the tests of your backups.
  - q: Why place copies of your service in two availability zones?
    options:
      - One zone can fail, and the service keeps running in the other
      - It is cheaper
      - AWS does not allow one zone
      - Users are in two countries
    why: A zone is one or more data centres with their own power and network. Zones of a region are close to each other, so the extra latency is about a millisecond.
  - q: What should you do first in a new AWS account?
    options:
      - Turn on MFA for the root user and set a budget alert
      - Create a Kubernetes cluster
      - Open all ports for testing
      - Create access keys for the root user
    why: The root user can do everything, so protect it and stop using it. And the most common first accident in the cloud is the bill.
---

A cloud provider rents you computers, disks and networks by the hour, and lets you create them with an API. The API is the revolution, not the computers: infrastructure becomes something that you can program.

This course uses AWS for its examples, because it is asked for most often. The ideas are the same in Azure and Google Cloud.

## The eight services you need

| Need | AWS | You know it as |
| --- | --- | --- |
| A server | EC2 | A Linux machine |
| Containers without servers | ECS with Fargate | `docker run`, managed |
| Kubernetes | EKS | The next module |
| A database | RDS | PostgreSQL that somebody else operates |
| Files | S3 | A huge map from key to file |
| Network | VPC | Your private network |
| Who may do what | IAM | Users, roles, permissions |
| Entry for users | Route 53 and a load balancer (ALB) | DNS and nginx |

Everything else can wait until you have the problem that it solves.

## Region and zone

A **region** is a place, such as `eu-central-1` (Frankfurt). Choose one that is close to your users and allowed by the law for your data. An **availability zone** is one or more data centres in that region. Zones fail from time to time and regions very rarely, so run at least two copies in two zones.

## Who is responsible for what

The provider takes care of the building, the hardware and the managed parts of a service. You take care of everything you configure. Nearly all "cloud data leaks" in the news were not break-ins at the provider. They were a storage bucket that somebody made public, or a key in a public repository.

The more managed a service is, the less you do and the less you can change:

```text
EC2                 ECS Fargate          Lambda
you: OS, runtime,   you: image,          you: code
updates, app        app                  
more control  ◀──────────────────────▶  less work
```

For a small team, prefer managed services. Your time is worth more than the price difference. This is most true for databases.

## Money

You pay for what you *reserve*, not for what you use: a server costs the same when nobody sends requests. Typical surprises:

- A database or server that you forgot to delete after a test.
- NAT gateways. They let private machines reach the internet, and cost around 30 dollars a month each before any traffic.
- Traffic that leaves the cloud.
- Logs that nobody deletes.

Free offers for new accounts exist, but the rules change, so read [the current terms](https://aws.amazon.com/free/) before you rely on them.

## First steps in a new account

1. Turn on MFA (a second login factor) for the root user. Then do not use this user any more.
2. Create a user for yourself in IAM Identity Center.
3. Create a **budget** with an e-mail alert at, for example, 10 dollars.
4. Choose one region and stay in it. A forgotten server in another region is hard to see.

> **Watch out.** A budget alert only tells you. It does not stop anything, and cost data arrives some hours late.

## Try it

You can do this module without an account: read the lessons and the Terraform code, and check it with `terraform validate`. If you create an account, do the four steps above before anything else, and use the [AWS calculator](https://calculator.aws/) to estimate one `t4g.small` server and one `db.t4g.micro` database for a month.
