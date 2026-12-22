---
title: Backups and recovery
minutes: 11
summary: A backup that you have never restored is only a hope.
quiz:
  - q: Somebody runs DELETE without WHERE on production. You have a standby replica in another zone. Does it help?
    options:
      - No, the deletion is copied to the replica at once
      - Yes, the replica still has the data
      - Yes, if you are fast
      - No, replicas have no data
    why: A replica protects you from a broken machine, not from a wrong command. For that you need a backup and point-in-time recovery.
  - q: What does an RPO of 5 minutes mean?
    options:
      - In the worst case you lose the last 5 minutes of data
      - The service is back after 5 minutes
      - A backup takes 5 minutes
      - You make 5 backups per hour
    why: RPO is about data, RTO is about time until the service works again. Both are decisions of the business, and both cost money.
  - q: What is the best proof that your backups work?
    options:
      - You restore one regularly and check the data
      - The backup job is green
      - The file is big
      - The provider promises it
    why: A green job can write an empty file for months. Only a restore shows that the file is complete, that you have the key and that you know how to do it.
---

Everything in this course can be built again from Git: images, servers, clusters. Data cannot. This is the lesson that you hope never to need.

## Two numbers first

- **RPO**, recovery point objective: how much data may we lose? "The last five minutes."
- **RTO**, recovery time objective: how long may the recovery take? "Two hours."

Do not guess them. Ask the people who own the business, and tell them the price. With a daily dump, the RPO is 24 hours. Is that all right for orders? Usually not.

## What protects you from what

| | Broken machine | Wrong DELETE | Hacked account |
| --- | --- | --- | --- |
| Replica in another zone | Yes | No | No |
| Snapshots and point-in-time recovery | Yes | Yes | Only if the attacker cannot delete them |
| Copy in another account | Yes | Yes | Yes |

A replica is for **availability**, a backup is for **recovery**. You need both.

## PostgreSQL

**Logical backup** with `pg_dump`: an export of tables and data. Good for small databases and for moving to a new version.

```bash
pg_dump --format=custom --file=orders.dump "$DATABASE_URL"
pg_restore --clean --if-exists --no-owner --dbname="$TARGET_URL" orders.dump
```

**Physical backup with point-in-time recovery (PITR)**: a copy of the files plus the log of all changes since then (the WAL). You can go to any second: "the state of 14:31:59, just before the DELETE". Tools such as pgBackRest do this, and managed databases have it built in. In the Terraform code of the labs it is one line:

```hcl
backup_retention_period = 7
```

RDS always restores into a **new** instance. So your recovery plan has another step: point the app to the new address. Try this before you need it, because it takes longer than you think.

## Make backups hard to destroy

- At least one copy in another account or at another provider.
- The app and the pipeline must not have the right to delete backups.
- Use a lock that prevents deletion for a certain time (S3 Object Lock, AWS Backup Vault Lock).
- Encrypt them, and keep the key somewhere else than the backup.

## The restore test

Put it into the calendar, once a quarter. Better: let a pipeline do it every week.

1. Create a new database from the latest backup.
2. Run checks: how many orders are there? How old is the newest one?
3. Write down how long it took. That is your real RTO.
4. Delete it.

> **Watch out.** Do not restore into the production database when somebody deleted a few rows. You would also throw away everything that came after. Restore next to it, and copy the missing rows over.

## Try it

1. In the Compose lab, create some orders and make a dump: `docker compose exec -T db pg_dump -U orders --format=custom orders > orders.dump`
2. Delete everything with `docker compose down -v`, start again and restore: `docker compose exec -T db pg_restore -U orders --clean --if-exists -d orders < orders.dump`
3. Are all orders there? How long did it take, including the time to look up the commands? Write the steps down. This is your first runbook.
