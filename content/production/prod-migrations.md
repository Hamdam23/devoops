---
title: Database changes without downtime
minutes: 14
summary: Expand, migrate, contract. How to rename a column while users are working.
quiz:
  - q: You rename the column item to product_name in one migration, and deploy with a rolling update. What happens?
    options:
      - The old pods fail, because the column item does not exist any more
      - Nothing, Flyway handles it
      - The new pods wait for the old ones
      - The data is lost
    why: The migration runs when the first new pod starts. The old pods are still serving users with the old SQL.
  - q: Why is CREATE INDEX dangerous on a big, busy table in PostgreSQL?
    options:
      - It blocks all writes until it is finished. CREATE INDEX CONCURRENTLY does not
      - It deletes duplicate rows
      - It makes reads impossible
      - Indexes need a restart
    why: Inserts and updates wait, connections pile up, and the service goes down. CONCURRENTLY takes longer but lets writes through. It cannot run inside a transaction.
  - q: When can you drop the old column?
    options:
      - When no running version reads or writes it any more, and you do not want to roll back to one that does
      - In the same deploy as the new column
      - Directly after the data was copied
      - Never
    why: Give it some days. A dropped column cannot be brought back with a rollback of the image.
---

You can replace code in seconds, and you can go back in seconds. A database keeps its state. So schema changes are the most dangerous part of most deploys, and they need their own method.

## The rule

During a rolling update, the old and the new version run at the same time. So:

> Every schema must work with the version before it and the version after it.

This means that you can add things at any time, but renaming, deleting or making something stricter takes several steps. The method is called **expand and contract**.

## Example: rename item to product_name

**Deploy 1, expand.** Add the new column. The old code does not notice it.

```sql
alter table orders add column product_name text;
```

The new code writes to *both* columns and still reads the old one.

**Between the deploys, migrate.** Copy the old rows, in small portions:

```sql
update orders set product_name = item
where id in (
  select id from orders where product_name is null order by id limit 5000
);
```

Repeat until no row is changed. One update over 50 million rows would hold locks for a long time and fill the disk.

**Deploy 2.** The code reads the new column and still writes both. You can go back to deploy 1 at any time.

**Deploy 3.** The code uses only the new column.

**Deploy 4, contract.** Some days later, when you are sure:

```sql
alter table orders drop column item;
```

Four small deploys instead of one. Each one is boring, and each one can be undone. That is the whole trick.

## Locks

Many `ALTER TABLE` commands need a short exclusive lock on the table. If a long query is running, your command waits, and *all others wait behind it*. A change of one millisecond becomes an outage. So set a limit:

```sql
set lock_timeout = '3s';
alter table orders add column product_name text;
```

If it does not get the lock in three seconds, it fails, and you try again later. Nobody notices.

| Command in PostgreSQL | On a big table |
| --- | --- |
| `add column` (nullable, or with a constant default) | Fast |
| `create index` | Blocks writes. Use `concurrently` |
| `alter column type` | Often rewrites the table. Use expand and contract |
| `set not null` | Reads the whole table. First add a `check ... not valid`, then `validate` it |
| `add foreign key` | Use `not valid` first, then `validate constraint` |

For `create index concurrently` with Flyway, use a separate migration file with only this command, because it cannot run in a transaction. Flyway sees that and turns the transaction off.

## Where do migrations run?

`orders-api` runs Flyway at startup. That is simple, and Flyway takes a lock, so two pods cannot do it at once. There is a limit, though: a long migration blocks the start, and the probes kill the pod in the middle of it. For bigger systems, run migrations as a separate step before the deploy, for example as a Kubernetes Job with its own database user. The app itself then needs no right to change tables.

> **Watch out.** Never change a migration that has already run somewhere. Flyway compares checksums and refuses to start. Write a new one.

## Try it

1. Do the rename above in `orders-api`, in four steps with four versions of the image. During each rollout, send requests in a loop and count the errors. The goal is zero.
2. Then do it the wrong way, with one `rename column`, and compare.
