---
title: DNS
minutes: 11
summary: How a name becomes an address, and why your change is visible to some people only.
quiz:
  - q: You will move a domain to a new server tomorrow. What should you do today?
    options:
      - Lower the TTL of the record
      - Delete the record
      - Raise the TTL of the record
      - Restart the DNS server
    why: Resolvers keep the old answer for as long as the TTL says. With 60 seconds instead of a day, nearly everybody sees the change within a minute.
  - q: Which record points api.example.com to another name instead of an IP address?
    options:
      - CNAME
      - A
      - MX
      - TXT
    why: A holds an IPv4 address and AAAA an IPv6 address. CNAME says "ask for this other name instead", which is useful for load balancers whose addresses change.
  - q: dig shows the new address, but your Java app still connects to the old one. What is likely?
    options:
      - The app holds the old answer or an open connection
      - dig is wrong
      - The app does not use DNS
      - The TTL is negative
    why: The JVM caches lookups for a short time, and a connection pool keeps connections open for much longer. An open connection never asks DNS again.
---

DNS turns `api.example.com` into `203.0.113.10`. It is a huge distributed cache, and most DNS problems are cache problems.

## What happens in a lookup

1. Your app asks the operating system. It looks into `/etc/hosts` first and then asks the **resolver** from `/etc/resolv.conf`.
2. If the resolver does not have the answer in its cache, it asks the root servers, then the servers for `.com`, then the servers for `example.com`.
3. The answer comes back with a **TTL**, a number of seconds for which everybody may keep it.

## The records you need

| Type | Holds | Example |
| --- | --- | --- |
| `A` / `AAAA` | IPv4 / IPv6 address | `api → 203.0.113.10` |
| `CNAME` | Another name | `shop → lb-123.eu-central-1.elb.amazonaws.com` |
| `TXT` | Free text | Proof that you own the domain, mail rules |
| `NS` | Which servers answer for this domain | Set at your domain registrar |

A `CNAME` cannot stand at the top of a domain (`example.com` itself). Many providers offer an `ALIAS` record for that case.

## Asking questions

```bash
dig +short api.example.com             # only the answer
dig api.example.com                    # with TTL and which server answered
dig @1.1.1.1 api.example.com           # ask another resolver
dig +trace api.example.com             # follow the path from the root
getent hosts api.example.com           # what your programs see, including /etc/hosts
```

If `dig` is right and `getent` is wrong, look into `/etc/hosts`. Somebody "fixed" something there two years ago.

## Changing a record without trouble

People say that DNS changes need time to "propagate". Nothing is pushed anywhere. Old answers just stay in caches until their TTL ends. So plan it:

1. A day before: lower the TTL to 60 seconds. (Wait at least as long as the old TTL.)
2. Change the address. Keep the old server running.
3. Watch the old server's access log until no requests arrive.
4. Turn the old server off and raise the TTL again.

## Names inside your platform

You will soon use private DNS every day:

- In Docker Compose the service name is the host name: `jdbc:postgresql://db:5432/orders`.
- In Kubernetes a Service gets a name such as `orders-api.orders.svc.cluster.local`, and inside the same namespace `orders-api` is enough.

So when something says `UnknownHostException: db`, ask: *who* is asking, and in which network is it?

> **Watch out.** Clients keep connections open, so they do not ask DNS again after a change. For a database failover, set a maximum lifetime on the pool. HikariCP's `maxLifetime` is 30 minutes by default.

## Try it

1. Run `dig example.com` two times and compare the TTL. It counts down: you are reading a cache.
2. Add `127.0.0.1 orders.local` to `/etc/hosts` and open `http://orders.local:8080/api/version`. Remove the line afterwards, so that it does not surprise you in two years.
