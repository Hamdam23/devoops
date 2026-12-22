---
title: Reverse proxies and load balancers
minutes: 14
summary: Put nginx in front of your service and learn to read 502, 503 and 504.
quiz:
  - q: nginx returns 502 Bad Gateway. What does it mean?
    options:
      - nginx could not get a valid answer from the app behind it
      - The user sent a wrong request
      - The app answered with an exception
      - The certificate is wrong
    why: 502 comes from the proxy itself. The app is not running, listens on another port or closed the connection. When the app throws an exception, it answers with its own 500.
  - q: And 504 Gateway Timeout?
    options:
      - The app accepted the request but did not answer in time
      - The app is not running
      - DNS does not work
      - Too many users have an account
    why: The connection worked, the answer was too slow. Look for slow queries, waiting for a connection pool, or a call to another service without a timeout.
  - q: Why should a load balancer check /actuator/health/readiness and not only the port?
    options:
      - An open port does not mean that the app can do its work
      - Port checks cost more
      - The health check also makes the app faster
      - Load balancers cannot check ports
    why: The port can be open while the app is still warming up, or has lost its database. Readiness says "I can serve requests now".
---

Your users never talk to your Spring Boot process directly. There is always something in front of it: nginx, a cloud load balancer, a Kubernetes gateway. They all do the same job, so learn it once with nginx.

## What it does for you

- **TLS** in one place instead of in each app.
- **Routing**: `/api` goes to one service, `/admin` to another one.
- **Load balancing** over several copies.
- **Protection**: limits on request size and speed, and slow clients do not block your threads.

## A complete configuration

This is the core of `labs/solutions/nginx/orders.conf`:

```nginx
upstream orders_api {
    server 127.0.0.1:8080;
    keepalive 16;
}

server {
    listen 80;
    server_name orders.example.com;

    location / {
        proxy_pass http://orders_api;
        proxy_http_version 1.1;
        proxy_set_header Connection "";
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_connect_timeout 2s;
        proxy_read_timeout 30s;
    }

    location /actuator/ {
        return 404;
    }
}
```

Two parts are easy to forget. Without the `X-Forwarded-*` headers, your logs show the address of nginx for every user. And without the block for `/actuator/`, you publish your metrics and health details to the internet.

Always test before you load a new configuration. A reload with a broken file keeps the old one, but a *restart* with a broken file takes you offline:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## Several copies

```nginx
upstream orders_api {
    least_conn;
    server 10.20.1.11:8080 max_fails=3 fail_timeout=10s;
    server 10.20.1.12:8080 max_fails=3 fail_timeout=10s;
}
```

By default, requests go around in turn (round robin). `least_conn` prefers the copy with the fewest open connections, which is better when some requests take much longer than others.

This works only if your app is **stateless**. If a login session lives in the memory of copy 1, the user is logged out when copy 2 answers. Put sessions into a shared store such as Redis, or use tokens. The same is true for uploaded files on the local disk and for scheduled jobs, which now run once *per copy*.

## Reading the 5xx family

| Status | Who says it | Meaning | First check |
| --- | --- | --- | --- |
| 500 | Your app | An exception | Application log |
| 502 | The proxy | No valid answer from the app | Is it running? Right port? |
| 503 | The proxy, or your app | Nobody is available | Are all copies unhealthy? |
| 504 | The proxy | The app was too slow | Slow queries, full pools |

nginx writes the exact reason to its error log:

```bash
sudo tail /var/log/nginx/error.log
```

```text
connect() failed (111: Connection refused) while connecting to upstream,
upstream: "http://127.0.0.1:8081/api/orders"
```

Read the upstream address in that line. Here nginx tries port 8081, and the app listens on 8080.

> **Watch out.** Timeouts must get shorter from the outside to the inside. If nginx gives up after 30 seconds and your app works on for 60, your app does work that nobody waits for, and the user has already pressed "retry".

## Try it

1. Solve the drill [502 Bad Gateway](#drill-bad-gateway).
2. Run nginx in front of your local service. On Linux:

```bash
docker run --rm --network host \
  -v "$PWD/labs/solutions/nginx/orders.conf:/etc/nginx/conf.d/orders.conf:ro" nginx:stable-alpine
```

Then compare `curl -H 'Host: orders.example.com' localhost/api/version` with `localhost/actuator/health`. (On macOS and Windows, use Compose instead, because host networking works differently there.)
