---
title: Images and containers
minutes: 13
summary: A container is a normal process with a limited view. An image is the file system it starts from.
quiz:
  - q: What is a container, technically?
    options:
      - A process on the host, isolated by features of the Linux kernel
      - A small virtual machine with its own kernel
      - A zip file with an application
      - A special type of server
    why: Namespaces limit what the process can see, and cgroups limit what it can use. There is no second kernel, which is why containers start in milliseconds.
  - q: You write a file inside a running container and then remove the container. Where is the file?
    options:
      - Gone
      - In the image
      - In your current directory
      - In /var/lib/docker/files
    why: Changes go into a thin writable layer that belongs to this container only. Data that must survive goes into a volume or a database.
  - q: Why is the tag latest a bad choice for deploys?
    options:
      - It can point to another image tomorrow, so you do not know what runs
      - It is slower to download
      - Registries delete it after a week
      - It works only on your laptop
    why: "\"latest\" is only a name that moves. With a tag per commit you can see what runs, and you can go back to the version before."
---

"It works on my machine" happens because your machine has a certain JDK, certain libraries and certain settings. Docker solves it in a simple way: ship the whole file system together with the app.

## Not a virtual machine

A virtual machine has its own kernel. A container does not. It is a normal process on the host, and the Linux kernel does two things to it:

- **Namespaces** limit what it *sees*. It has its own process list, its own network addresses, its own file system.
- **cgroups** limit what it *uses*, for example 512 MB of memory.

You can check this on Linux: start a container, and `ps aux` on the host shows its Java process next to all others.

On macOS and Windows, Docker runs a small Linux VM in the background, and your containers live in there.

## Image and container

An **image** is a read-only file system plus a few settings, such as the command to start. A **container** is a running (or stopped) instance of it. If you like: image is to container as class is to object.

An image is a stack of **layers**. Each layer holds the files that one build step added or changed. Layers are shared: ten services on the same base image store and download that base only once.

## Daily commands

```bash
docker run --rm -p 8080:8080 orders-api:local    # start. --rm removes it after it stops
docker run -d --name api -p 8080:8080 orders-api:local   # -d: in the background, with a name
docker ps                     # running containers
docker ps -a                  # also stopped ones, with their exit code
docker logs -f api            # what the app prints
docker exec -it api sh        # open a shell in a running container
docker inspect api            # everything Docker knows about it
docker stop api               # SIGTERM, then SIGKILL after 10 seconds
docker rm api                 # remove it
docker images                 # images on this machine
docker system df              # how much disk Docker uses
```

`-p 8080:8080` reads *host port* `:` *container port*. The left side is yours to choose.

## When a container stops at once

A container lives exactly as long as its main process. If the app crashes at startup, the container is gone from `docker ps`. Work through these three:

```bash
docker ps -a                        # exit code?
docker logs api                     # what did it say?
docker inspect api --format '{{.State.OOMKilled}} {{.State.Error}}'
```

## Names and tags

```text
ghcr.io/hamdam23/orders-api:3f9c2ab
└registry┘└── repository ──┘└ tag ┘
```

Without a registry Docker uses Docker Hub, and without a tag it uses `latest`. A tag is only a label that somebody can move to another image. What never changes is the **digest**, `sha256:...`, which is computed from the content. For your own images use the commit as the tag and never reuse one.

> **Watch out.** `docker system prune` removes stopped containers, unused networks and build cache. With `--volumes` it also deletes unused volumes, and that is where the data of your databases is.

## Try it

1. Run `docker run --rm -it alpine sh`. Look at `ps aux`, `hostname` and `ls /`. Create a file, leave with `exit`, start again. Is the file there?
2. Run `docker history postgres:18-alpine` and find the biggest layer.
