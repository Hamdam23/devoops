---
title: Write a Dockerfile for Spring Boot
minutes: 17
summary: Build a small image with two stages, and order the steps so that rebuilds take seconds.
quiz:
  - q: Why copy pom.xml and download dependencies before copying src?
    options:
      - The dependency layer stays in the cache when only your code changes
      - Maven cannot read src before the pom
      - The image gets smaller
      - It is required by Docker
    why: Docker reuses a layer when its input did not change. Code changes many times a day and the pom rarely, so put the rarely changing steps first.
  - q: What do you gain from a second FROM in the Dockerfile?
    options:
      - The final image has no compiler, no Maven and no source code
      - The build runs two times for safety
      - The app runs in two containers
      - The image works on ARM and Intel
    why: Only what you COPY --from the build stage reaches the final image. It is smaller, and an attacker finds fewer tools inside.
  - q: "What is wrong with ENTRYPOINT java -jar app.jar (without brackets)?"
    options:
      - A shell becomes process 1, and SIGTERM may never reach the JVM
      - Java cannot find the jar
      - The container cannot open ports
      - Nothing, it is the recommended form
    why: Without brackets Docker starts /bin/sh -c "...". Depending on the shell, the signal stops there. Then Docker waits ten seconds and kills your app in the middle of its requests.
---

A Dockerfile is a recipe: each instruction makes a layer. A working one is easy to write. A good one is small, builds fast and stops cleanly.

## The first attempt

```dockerfile
FROM eclipse-temurin:25-jdk
WORKDIR /app
COPY . .
RUN ./mvnw package
ENTRYPOINT ["java", "-jar", "target/orders-api.jar"]
```

It works, and it has three problems:

1. Any change in any file downloads all dependencies again, because `COPY . .` changed.
2. The image contains the JDK, Maven, your source code and the test classes.
3. The app runs as root.

## Better: order and stages

Read the complete file in `labs/solutions/docker/Dockerfile`. The main ideas:

```dockerfile
FROM eclipse-temurin:25-jdk AS build
WORKDIR /src
COPY .mvn/ .mvn/
COPY mvnw pom.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline
COPY src/ src/
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q package -DskipTests
RUN java -Djarmode=tools -jar target/orders-api.jar extract --layers --destination target/extracted
```

**Order.** Docker checks each step: same instruction, same input files? Then it takes the layer from the cache. From the first difference on, everything runs again. So the steps go from "changes rarely" to "changes often".

**Cache mount.** `--mount=type=cache` keeps `~/.m2` between builds, outside the image. Even when the pom changes, Maven downloads only what is new.

**Tests.** We skip them here, because the pipeline runs them in an earlier step.

```dockerfile
FROM eclipse-temurin:25-jre
RUN useradd --system --uid 10001 --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app
COPY --from=build /src/target/extracted/dependencies/ ./
COPY --from=build /src/target/extracted/spring-boot-loader/ ./
COPY --from=build /src/target/extracted/snapshot-dependencies/ ./
COPY --from=build /src/target/extracted/application/ ./
USER 10001
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "orders-api.jar"]
```

**Second stage.** It starts again from a clean image with only a Java runtime. Everything from the first stage is thrown away, except what we copy.

**Layers of the jar.** The Spring Boot jar holds about 30 MB of libraries and a few KB of your code. Copied as one file, every deploy pushes 30 MB. Split up, the libraries are a layer that never changes, and a deploy uploads only your classes.

**`EXPOSE`** only documents the port. It does not open anything. That is what `-p` is for.

## What must stay out

A `.dockerignore` file next to the Dockerfile works like `.gitignore`:

```text
target/
.git/
.idea/
.env
```

It makes the build faster, and it prevents `.env` from ending up in an image.

> **Watch out.** A secret in any layer stays in the image, even if a later step deletes the file. Everybody who can pull the image can read it with `docker history` or by unpacking the layers. For a build that needs a token, use `RUN --mount=type=secret`.

## Build it

```bash
cd labs/orders-api
docker build -t orders-api:local .
docker images orders-api
```

## Try it

1. Write your own Dockerfile in `labs/orders-api` before you look at the solution. Start with the simple version and note the build time and the image size.
2. Change one line of Java and build again. How long does it take now? Improve the order until it takes seconds.
3. Start the container, then run `docker stop` and measure the time. If it takes ten seconds, your app did not get the signal.
