---
title: Compose
minutes: 11
summary: Describe the app, the database and their network in one file, and start all of it with one command.
quiz:
  - q: "What does depends_on with condition: service_healthy do?"
    options:
      - Starts the API only after the health check of the database has passed
      - Restarts the database when the API fails
      - Starts both at the same time
      - Checks the health of the host
    why: Plain depends_on waits only until the container has started, and Postgres needs a few more seconds before it accepts connections.
  - q: What is the host name of the database for the api service in Compose?
    options:
      - The service name, for example db
      - localhost
      - The image name, postgres
      - The name of the volume
    why: Compose creates a network for the project and registers each service under its name.
  - q: Which command also deletes the database data?
    options:
      - docker compose down -v
      - docker compose down
      - docker compose stop
      - docker compose restart
    why: down removes containers and the network but keeps named volumes. Only -v removes the volumes too.
---

In the last lesson you typed two long `docker run` commands and a network. Compose puts them into a file, which you commit. A new colleague then runs one command and has the whole system.

## The file

This is the core of `labs/solutions/docker/compose.yaml`:

```yaml
services:
  db:
    image: postgres:18-alpine
    environment:
      POSTGRES_DB: orders
      POSTGRES_USER: orders
      POSTGRES_PASSWORD: ${DB_PASSWORD:?copy .env.example to .env first}
    volumes:
      - db-data:/var/lib/postgresql
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U orders -d orders"]
      interval: 5s
      retries: 10

  api:
    build: .
    environment:
      DB_URL: jdbc:postgresql://db:5432/orders
      DB_PASSWORD: ${DB_PASSWORD}
    ports:
      - "127.0.0.1:8080:8080"
    depends_on:
      db:
        condition: service_healthy

volumes:
  db-data:
```

Older examples begin with `version: "3"`. Compose ignores that line today, so leave it out.

What Compose does for you:

- It creates a network, and `db` and `api` are host names in it.
- It reads the file `.env` next to the compose file and fills in `${DB_PASSWORD}`. The form `${VAR:?message}` stops with your message when the variable is missing.
- `condition: service_healthy` waits for the health check. Without it, the API starts before the database is ready and crashes.

Commit a file `.env.example` with dummy values, and put `.env` into `.gitignore`.

## Daily commands

```bash
docker compose up -d --build     # build, create, start in the background
docker compose ps                # what runs
docker compose logs -f api       # logs of one service
docker compose exec db psql -U orders   # a shell or tool in a running service
docker compose up -d             # after a change: recreates only what changed
docker compose down              # stop and remove, keep the volumes
docker compose down -v           # and delete the data
docker compose config            # show the file with all variables filled in
```

`docker compose config` is the first thing to try when a variable does not arrive.

> **Watch out.** `docker compose restart` does not read your changes in the file. It restarts the same container with the old settings. Use `docker compose up -d`.

## Can I use it in production?

For one server: yes, and for a small product that is often the right choice. Add `restart: unless-stopped`, memory limits and a reverse proxy.

Compose has limits, though. It works on one machine, so if the machine is down, everything is down. And an update stops the old container before it starts the new one, which means a few seconds of downtime. When those limits hurt, you are ready for Kubernetes, and not earlier.

## Try it

1. Write your own `compose.yaml` for `orders-api`. Then compare it with the solution.
2. Create an order, run `down` and `up -d`. Is the order there? Repeat with `down -v`.
3. Remove the health check and the condition. Start from zero with `down -v` and `up`. Watch the API crash and find the line in its log that tells you why.
