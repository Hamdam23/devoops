---
title: Set up your lab
minutes: 20
summary: Install the tools and start orders-api, the Spring Boot service you will take to production.
quiz:
  - q: Why does the course use one small service for everything?
    options:
      - You see how each tool builds on the previous one, instead of learning ten separate demos
      - Spring Boot is the only framework that works with Docker
      - Kubernetes can run only one service at a time
      - It makes the quizzes shorter
    why: The hard part of DevOps is how the pieces connect. With one service you feel that connection. The same steps work for Go, Python or Node.
  - q: orders-api starts and stops at once with "Connection to localhost:5432 refused". What is wrong?
    options:
      - Nothing listens on port 5432, so the database is not running or uses another port
      - The database password is wrong
      - The orders table does not exist
      - Port 8080 is already used
    why: Refused means that nobody answered on that port. With a wrong password the database answers and says so. Error messages are precise, so read them word by word.
  - q: "`docker run` says \"permission denied\" on your Linux laptop. What is the usual reason?"
    options:
      - Your user is not in the docker group
      - The image does not exist
      - Docker needs a paid account on Linux
      - The container has no access to the internet
    why: The docker command talks to the Docker service through a socket file that only root and the docker group may use. Add your user to the group, then log out and in again.
---

You learn this by doing it, so you need a place where you can break things. Everything up to the Cloud module runs on your own machine and costs nothing.

## What to install

- **A Linux shell.** On Linux you have one. On macOS the terminal is close enough, with small differences that I point out. On Windows install [WSL 2](https://learn.microsoft.com/windows/wsl/install) with Ubuntu and do everything inside it.
- **Git** and an editor.
- **JDK 21 or newer.** The project targets Java 21.
- **Docker.** [Docker Desktop](https://docs.docker.com/get-started/get-docker/) on macOS and Windows, Docker Engine on Linux.
- Later: **kubectl**, **kind** and **Terraform**. The lessons tell you when.

Check that the basics answer:

```bash
git --version
java -version
docker run --rm hello-world
```

If the last command says `permission denied` on Linux, your user is not in the `docker` group:

```bash
sudo usermod -aG docker "$USER"
```

Log out and in again after that. Be aware that membership in this group is as powerful as root on that machine.

## Get the code

```bash
git clone https://github.com/Hamdam23/devoops.git
cd devoops/labs/orders-api
```

The folder `labs/orders-api` holds the service with no DevOps files at all: no Dockerfile, no pipeline. You add those during the course. When you are stuck, compare with `labs/solutions`. Try first, because the solution teaches little if you have not met the problem.

## Start it

The service needs PostgreSQL. You will understand this command fully in the Docker module; for now it is a database that you can throw away:

```bash
docker run --name orders-db -d -p 5432:5432 \
  -e POSTGRES_DB=orders -e POSTGRES_USER=orders -e POSTGRES_PASSWORD=orders \
  postgres:18-alpine
```

Then start the app:

```bash
./mvnw spring-boot:run
```

In a second terminal, create an order and read it back:

```bash
curl -i -X POST localhost:8080/api/orders \
  -H 'Content-Type: application/json' \
  -d '{"customer":"amina","item":"keyboard","quantity":2}'
```

```bash
curl localhost:8080/api/orders
```

## Get to know the service

| Endpoint | What it is for |
| --- | --- |
| `/api/orders` | The business API: create, list, read |
| `/api/version` | Which version and which host answered. Useful when many copies run |
| `/actuator/health` | Is the app healthy? Load balancers and Kubernetes ask this |
| `/actuator/prometheus` | Metrics, in the format that Prometheus reads |

## Try it

1. Stop the database with `docker stop orders-db` and call `/actuator/health/readiness` and `/actuator/health/liveness`. One changes and the other does not. Write down why you think that is useful.
2. Start the database again with `docker start orders-db`. Does the app recover without a restart?
3. Start the app a second time in another terminal. Read the error. You will fix the same one on a server in the [port conflict drill](#drill-port-conflict).

When you are finished for the day, `docker rm -f orders-db` removes the database and its data.
