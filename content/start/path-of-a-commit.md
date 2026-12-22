---
title: The path of a commit
minutes: 10
summary: Follow one change from your laptop to a user, and see why each tool on the way exists.
quiz:
  - q: Why do we build one image and use the same image in staging and in production?
    options:
      - So that production runs exactly the bytes we tested
      - Because building twice costs too much money
      - Because registries allow only one image per commit
      - So that staging and production can share a database
    why: A second build can pick up a newer base image or dependency. Then you tested one thing and shipped another. Only the configuration should differ between environments.
  - q: Where should the database password of production be?
    options:
      - In a secret store, and given to the app when it starts
      - In application-prod.yaml
      - In the image, as an environment variable
      - In the README of a private repository
    why: Code and images are copied to many places and kept for years. A password in them is readable by everybody who can pull, and changing it needs a new build.
  - q: A new version is live, but it returns errors. What is normally the right first action?
    options:
      - Go back to the previous image, then look for the cause
      - Read the code until you find the bug
      - Restart the servers one by one
      - Write a hotfix and deploy it at once
    why: First stop the damage for users. The previous image is still in the registry and is known to work. Finding the bug can wait until nobody is hurt by it.
---

Before we go into details, look at the whole route once. Every later module is a closer look at one of these stops.

```text
 laptop        CI pipeline           registry        cluster or server        users
┌────────┐   ┌───────────────┐     ┌──────────┐     ┌──────────────────┐    ┌───────┐
│ commit │──▶│ build · test  │────▶│ image    │────▶│ new version runs │───▶│ HTTPS │
│ push   │   │ scan · package│     │ :3f9c2ab │     │ next to the old  │    │       │
└────────┘   └───────────────┘     └──────────┘     └────────┬─────────┘    └───────┘
     ▲                                                       │
     └──────────── logs, metrics, traces, alerts ◀───────────┘
```

## Stop by stop

**1. Commit and push.** You push a branch and open a pull request. So far nothing runs anywhere.

**2. Pipeline.** A fresh machine checks out your code, compiles it and runs the tests. Fresh matters: nothing from your laptop can help the build by accident. When the change is merged, the pipeline also produces an **artifact**. For us that is a container image.

**3. Registry.** The image goes to a registry, which is like a Maven repository for images. It gets a tag that points back to the commit, such as `orders-api:3f9c2ab`. Whoever sees that tag in production can find the exact code.

**4. Deploy.** Something tells the platform: run version `3f9c2ab`. The platform starts the new version, waits until it reports that it is ready, sends traffic to it and then stops the old one.

**5. Users.** A request goes through DNS, TLS and a load balancer before it reaches your controller. Each of these can fail in its own way.

**6. Feedback.** The service sends out logs, metrics and traces. If the share of failing requests rises after a deploy, an alert fires and you go back to the previous image.

## Three rules that hold the path together

**Build once, deploy many times.** The image that you tested in staging is the image that goes to production. If you build again, you ship something you did not test.

**Configuration comes from outside.** Staging and production differ only in configuration: URLs, passwords, limits. The app reads them from its environment. In `labs/orders-api/src/main/resources/application.yaml` you can see the pattern:

```yaml
spring:
  datasource:
    url: ${DB_URL:jdbc:postgresql://localhost:5432/orders}
    username: ${DB_USER:orders}
    password: ${DB_PASSWORD:orders}
```

The part after the colon is a default for your laptop. Everywhere else the variable is set.

**Always have a way back.** Going back to the old version must be as easy as going forward. That is why we keep old images, and why database changes need special care (you will see that in the Production module).

## Where things break

When something fails, first ask *at which stop*. That one question saves hours.

| You see | Look at |
| --- | --- |
| Red cross on the pull request | Pipeline logs |
| `ImagePullBackOff` | Registry: does this tag exist, may we read it? |
| Pod restarts again and again | Application logs of the previous run |
| 502 or 504 from the load balancer | Is the app listening, and is it fast enough? |
| Works for you, not for users | DNS, TLS, or an old version still running |

## Try it

Draw this path for a real project of yours. Write the name of the actual tool at every stop, for example GitLab CI or Jenkins. If a stop is "a person does it by hand", mark it. Those marks are your own list of what to automate first.
