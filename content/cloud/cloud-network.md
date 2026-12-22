---
title: Your network in the cloud
minutes: 13
summary: Public and private subnets, security groups, and why the database has no public address.
quiz:
  - q: What makes a subnet public?
    options:
      - Its route table has a route to an internet gateway
      - Its name contains "public"
      - It has more addresses
      - It is in the first zone
    why: Without that route, no packet can come in from the internet, even if a machine has a public address.
  - q: The security group of the database should allow port 5432 from…
    options:
      - the security group of the API servers
      - 0.0.0.0/0
      - your home IP address
      - the whole VPC range
    why: A group as the source means "every machine with this badge". When a new API server starts, it is allowed at once, and nothing else in the network is.
  - q: Your API server cannot connect to the database. The connection times out. What do you check first?
    options:
      - The security group of the database
      - The database password
      - The SQL query
      - The JVM version
    why: A timeout means that packets disappear, and in AWS security groups drop packets silently. A wrong password would give a clear error at once.
---

When you create a server in the cloud, it lives in a private network that belongs to you. It is called a **VPC**. You decide what can reach what.

## The standard layout

```text
VPC 10.20.0.0/16
┌──────────────────────────────┬──────────────────────────────┐
│ zone A                       │ zone B                       │
│  public subnet 10.20.0.0/24  │  public subnet 10.20.1.0/24  │ ◀─ internet
│   load balancer, API server  │   load balancer              │    gateway
├──────────────────────────────┼──────────────────────────────┤
│  private subnet 10.20.10.0/24│  private subnet 10.20.11.0/24│
│   database                   │   database standby           │
└──────────────────────────────┴──────────────────────────────┘
```

- A **subnet** is a part of the address range in one zone.
- A subnet is **public** if its route table sends unknown addresses to an *internet gateway*. Otherwise it is **private**.
- Things that users talk to are in public subnets. Everything else is private, above all the database.
- In bigger setups the API servers are private too, and only the load balancer is public. Private machines then need a NAT gateway or VPC endpoints to reach the outside, and that costs money. The lab leaves this out.

Choose a range that no other network in your company uses. If two networks have the same addresses, you cannot connect them later, and changing the range means building everything again.

## Security groups

A security group is a firewall around a machine. It has rules for incoming and outgoing traffic. By default nothing may come in and everything may go out.

The strong idea is that a rule can use **another group** as the source:

```hcl
resource "aws_vpc_security_group_ingress_rule" "db_from_api" {
  security_group_id            = aws_security_group.db.id
  referenced_security_group_id = aws_security_group.api.id
  ip_protocol                  = "tcp"
  from_port                    = 5432
  to_port                      = 5432
}
```

"Members of the group *api* may talk to members of the group *db* on port 5432." No IP addresses, so nothing to update when servers change.

Security groups are **stateful**: if a request may come in, the answer may go out. There is a second kind of firewall, the network ACL, which works on whole subnets and is not stateful. Leave it at its default.

## How to debug a connection

Go through it in the direction of the packet:

1. From the API server: `nc -vz db-address 5432`.
2. *Timeout*: security group of the database, then the route tables.
3. *Refused*: wrong port, or the database is not running.
4. *Unknown host*: DNS. Are both in the same VPC?
5. *Connected*, but the app fails: it is not the network. Look at user, password and TLS settings.

If you need a proof, turn on **VPC flow logs**. They show each accepted and rejected connection.

> **Watch out.** Do not open port 22 or 5432 to `0.0.0.0/0`, not even for one afternoon. Scanners find open ports within minutes. Use Session Manager for a shell, and a tunnel for the database.

## Try it

1. Read `labs/solutions/terraform/02-aws/network.tf` and draw the network on paper. Which line makes the public subnets public?
2. In that code, what would you change to put the API server into a private subnet behind a load balancer? Write a list, no code needed.
