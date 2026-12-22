---
title: Volumes and networks
minutes: 12
summary: Keep data when containers go away, and let containers find each other by name.
quiz:
  - q: The API container connects to jdbc:postgresql://localhost:5432 and gets "connection refused", although Postgres runs in another container. Why?
    options:
      - localhost inside the API container is the API container itself
      - Postgres does not support containers
      - Port 5432 is not published to the host
      - The JDBC driver is missing
    why: Each container has its own network view. Use the name of the database container on a shared network. Publishing the port to the host does not change what localhost means inside a container.
  - q: Two containers run on the network that you created with docker network create. How does one find the other?
    options:
      - By container name, Docker runs a small DNS server for the network
      - Only by IP address
      - By image name
      - Through a published port on the host
    why: This works on networks that you create, and with Compose. On the old default network, names do not work.
  - q: When do you use a bind mount instead of a named volume?
    options:
      - When you want to use a file or directory from your own machine inside the container
      - When the data must be encrypted
      - For the data directory of a production database
      - When the container has no network
    why: A bind mount shows a host path in the container, which is handy for configuration files. For database files a named volume is safer, because Docker manages the location and the rights.
---

Containers are made to be thrown away. Two questions follow from that: where does the data live, and how do containers find each other when their addresses change all the time?

## Data that survives

Everything a container writes goes into its own thin layer and disappears together with it. To keep data, mount something from outside:

```bash
# Named volume: Docker manages where it is. Use it for databases.
docker run -d --name db -v orders-data:/var/lib/postgresql \
  -e POSTGRES_PASSWORD=secret postgres:18-alpine

# Bind mount: a path of your machine. Use it for configuration.
docker run --rm -v "$PWD/nginx.conf:/etc/nginx/nginx.conf:ro" nginx:stable-alpine
```

`:ro` makes it read-only, a good habit for configuration.

```bash
docker volume ls
docker volume inspect orders-data
docker volume rm orders-data     # this deletes the data
```

> **Watch out.** Check in the documentation of the image which directory holds the data. Postgres changed it: images from version 18 on expect the volume at `/var/lib/postgresql`, older ones at `/var/lib/postgresql/data`. If you mount the wrong path, everything seems to work until you remove the container.

A volume is not a backup. If the disk breaks or somebody drops a table, the volume does not help you.

## Networks

```bash
docker network create orders
docker run -d --name orders-db  --network orders -e POSTGRES_DB=orders \
  -e POSTGRES_USER=orders -e POSTGRES_PASSWORD=orders postgres:18-alpine
docker run -d --name orders-api --network orders -p 8080:8080 \
  -e DB_URL=jdbc:postgresql://orders-db:5432/orders orders-api:local
```

Look at the URL: the host is `orders-db`, the name of the container. Look also at the ports: the database has **no** `-p`. The API reaches it over the shared network, and nobody else needs to.

Draw this picture in your head for every problem:

```text
your machine ──▶ localhost:8080 ──┐ (published with -p)
                                  ▼
             ┌──────── network "orders" ────────┐
             │  orders-api:8080 ──▶ orders-db:5432 │
             └──────────────────────────────────┘
```

**Inside** the network, use the container name and the container port. **From your machine**, use `localhost` and the published port.

To reach a program on your own machine from a container, use the name `host.docker.internal`. It works in Docker Desktop. On Linux add `--add-host=host.docker.internal:host-gateway`.

## A security detail

`-p 8080:8080` opens the port on **all** addresses of the host. On a Linux server Docker writes its own firewall rules, and these come before the rules of `ufw`. Many databases have been stolen this way. When only a local proxy needs the port, bind it to the loopback address:

```bash
docker run -p 127.0.0.1:8080:8080 ...
```

## Debugging

```bash
docker network inspect orders                 # who is connected, which addresses
docker exec orders-db getent hosts orders-api # does the name work from in there
docker port orders-api                        # what is published
docker run --rm -it --network orders alpine sh  # a helper with tools: nc, wget, nslookup
```

The last one is very useful, because your own image has no `curl` and no `nc`, and that is how it should be.

## Try it

1. Run the two containers above. Then start the API with `localhost` in `DB_URL` and read the error. You will see it again.
2. Remove the database container and create it again, first without a volume and then with one. When is your order still there?
3. Solve the drill [Container keeps stopping](#drill-container-crash).
