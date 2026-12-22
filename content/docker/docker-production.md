---
title: Images for production
minutes: 14
summary: Memory limits and the JVM, running without root, and scanning for known holes.
quiz:
  - q: A container has a memory limit of 512 MB. Why is -Xmx512m a mistake?
    options:
      - The JVM needs memory outside the heap too, so the container goes over the limit and is killed
      - Java does not support this option in containers
      - The heap must be bigger than the limit
      - It slows down the garbage collector
    why: Threads, metaspace, compiled code and network buffers come on top of the heap. Leave 25 to 30% of the limit for them.
  - q: "Your container dies with OOMKilled, and there is no OutOfMemoryError in the log. What does that mean?"
    options:
      - The kernel killed the process because the container reached its limit
      - The heap was full
      - The disk was full
      - The app stopped by itself
    why: With a full heap, the JVM throws OutOfMemoryError and can write a log line. When the kernel kills it from outside, there is no last word.
  - q: A scanner reports 40 vulnerabilities in your image, all from the base image. What helps most?
    options:
      - Rebuild regularly on a fresh, smaller base image
      - Hide the report
      - Rewrite the app in another language
      - Add an antivirus to the container
    why: Base images get fixes all the time, but your image contains the old copy until you build again. A smaller base has fewer packages that can have holes.
---

An image that works is the start. This lesson is about what goes wrong with it after three months in production.

## Memory: the classic Java problem

The container has a limit, and the kernel enforces it. If the process uses more, it is killed at once with exit code 137. Java uses memory in two parts:

```text
┌───────────────── container limit 512 MB ─────────────────┐
│  heap (your objects)                │ metaspace · threads │
│  -XX:MaxRAMPercentage=75 → 384 MB   │ code cache · buffers│
└──────────────────────────────────────────────────────────┘
```

The JVM knows the limit of its container. By default it takes only **25%** of it for the heap, which wastes most of what you pay for. Set a percentage that fits:

```dockerfile
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75"
```

With small limits (under 512 MB) use less, for example 60, because the part outside the heap does not shrink with it. Two failures look similar but are different:

| Symptom | Reason | What to do |
| --- | --- | --- |
| `java.lang.OutOfMemoryError: Java heap space` | The heap is full | Bigger heap, or find the leak |
| Killed, exit code 137, no message | Total memory went over the container limit | Lower the percentage or raise the limit |

See what the JVM decided:

```bash
docker run --rm -m 512m eclipse-temurin:25-jre \
  java -XX:MaxRAMPercentage=75 -XX:+PrintFlagsFinal -version | grep MaxHeapSize
```

## Do not run as root

Root in a container is root with a few walls around it. If somebody finds a hole in those walls, it matters a lot who you are. The Dockerfile from the last lesson has `USER 10001`. Use the number, because Kubernetes can then check that it is not root.

You can close more doors when you start it:

```bash
docker run --read-only --tmpfs /tmp --cap-drop ALL \
  --security-opt no-new-privileges orders-api:local
```

With `--read-only` nobody can write to the file system of the container. Spring Boot needs only `/tmp`.

## Small is safer

| Base image | What is inside |
| --- | --- |
| `eclipse-temurin:25-jdk` | Compiler and tools. Only for building |
| `eclipse-temurin:25-jre` | Runtime on Ubuntu. A good default |
| `eclipse-temurin:25-jre-alpine` | Smaller, uses musl instead of glibc. Test native libraries |
| Distroless Java images | No shell, no package manager. Smallest attack surface, harder to debug |

## Scan and rebuild

A scanner compares the packages in your image with lists of known holes (CVEs):

```bash
docker run --rm -v /var/run/docker.sock:/var/run/docker.sock \
  aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed orders-api:local
```

`--ignore-unfixed` hides problems that nobody can fix yet, so that the list is something you can act on. Most fixes are simple: build again with a fresh base image. A pipeline that rebuilds once a week keeps you up to date without any work.

## Logs and health

Print logs to standard output and never write them into the container. Docker keeps them as JSON files on the host, **without a size limit** by default. On a server, set one in `/etc/docker/daemon.json`:

```json
{ "log-driver": "json-file", "log-opts": { "max-size": "50m", "max-file": "3" } }
```

> **Watch out.** This setting applies only to containers that you create after the change and a restart of the Docker daemon.

## Try it

1. Start the image with `-m 200m`, create a few orders and watch `docker stats`. Then try `-m 100m`. How does it die, and what is the exit code?
2. Run `docker run --rm --entrypoint id orders-api:local`. Which user is it?
3. Scan the image with Trivy, once built on `25-jdk` and once on `25-jre`. Compare the numbers.
