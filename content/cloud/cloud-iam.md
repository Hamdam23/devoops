---
title: Who may do what
minutes: 13
summary: IAM roles and policies, and how your app gets rights without any password.
quiz:
  - q: Your service on EC2 needs to read files from S3. How does it get access?
    options:
      - Through a role that is attached to the server
      - Through access keys in application.yaml
      - Through the root user
      - The bucket has to be public
    why: The AWS SDK finds temporary credentials of the role by itself and renews them. No key is stored, so none can leak.
  - q: "A policy allows \"s3:*\" on \"*\". What is wrong?"
    options:
      - The service could also delete every bucket of the account
      - Stars are not allowed in policies
      - S3 needs a password as well
      - Nothing, it is only storage
    why: Give the actions that it needs, such as s3:GetObject, on the one bucket that it needs. If the service is hacked, the damage stays there.
  - q: One policy allows an action, another one denies it. What happens?
    options:
      - It is denied
      - It is allowed
      - The newer policy wins
      - AWS asks the administrator
    why: An explicit Deny always wins. If there is no statement at all, the answer is also no.
---

Every call to AWS, from the web console, from Terraform or from your Java code, is a request that is signed by an identity. IAM decides about each one: allowed or not. If you understand this one lesson, half of the cloud errors make sense.

## Four words

- **User**: a person with a password. Use as few as possible.
- **Role**: an identity without a password. Something *takes* the role for a short time and gets temporary credentials. Servers, containers, pipelines and people use roles.
- **Policy**: a JSON document with permissions, attached to a role or user.
- **Trust policy**: says *who may take* the role.

So a role has two sides: who may use it, and what it may do.

## Reading a policy

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:PutObject"],
      "Resource": "arn:aws:s3:::orders-invoices-prod/*"
    }
  ]
}
```

Read it as a sentence: *allow* reading and writing *objects* in *this bucket*. `Version` is the version of the policy language and always this date.

An **ARN** is the full name of a thing: `arn:aws:service:region:account:resource`. Here is a common trap: `arn:aws:s3:::my-bucket` is the bucket, and `arn:aws:s3:::my-bucket/*` are the files in it. Listing files needs the first one, reading a file needs the second one.

## Rights for your app, without a key

```text
EC2 server ── has ──▶ role "orders-api" ── has ──▶ policy "read one secret"
     ▲
     └─ the AWS SDK in your app asks the server for temporary credentials
```

In Java you write nothing about it:

```java
SecretsManagerClient client = SecretsManagerClient.create();
```

The SDK looks in a fixed order: environment variables, your local AWS profile, the role of the container, the role of the server. So the same code runs on your laptop with your login and in the cloud with the role. In the Terraform code of the labs, `labs/solutions/terraform/02-aws/compute.tf` creates exactly this role: it may read one secret, the password of its own database.

## When you get AccessDenied

```text
User: arn:aws:sts::123456789012:assumed-role/orders-api/i-0abc is not authorized to perform:
s3:GetObject on resource: arn:aws:s3:::orders-invoices-prod/7.pdf because no identity-based
policy allows the s3:GetObject action
```

The message has everything you need:

1. **Who** made the call? Is it the identity that you expected? Check with `aws sts get-caller-identity`. Very often it is another one.
2. **Which action** on **which resource**?
3. **Why**: "no policy allows" means that something is missing. "with an explicit deny" means that something forbids it.

Add this action for this resource, and nothing more.

> **Watch out.** When a permission is missing, it is tempting to add `"Action": "*"` "for a moment". Nobody ever removes it later. Copy the action from the error message instead, it takes ten seconds.

## Rules that work

- No access keys for people if you can use a login that expires.
- One role per service, not one for all.
- Never use the root user for work.
- Look once a year at what is really used. IAM shows "last accessed" for each permission.

## Try it

1. Write a policy that allows a service to read messages from one SQS queue and delete them, nothing else. The actions are `sqs:ReceiveMessage`, `sqs:DeleteMessage` and `sqs:GetQueueAttributes`.
2. Read `labs/solutions/terraform/02-aws/compute.tf` and find the two sides of the role: who may take it, and what it may do.
