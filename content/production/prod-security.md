---
title: Security in the pipeline
minutes: 12
summary: Where attackers come in today, and a short list that closes most doors.
quiz:
  - q: Most of the code that runs in your service was written by…
    options:
      - people you do not know, in libraries and base images
      - your team
      - your cloud provider
      - your security team
    why: A Spring Boot service has around a hundred libraries, a JVM and a Linux distribution under it. This is why updates are the most important security work.
  - q: What does "least privilege" mean for orders-api?
    options:
      - Its database user can read and write its tables, but not delete them or see other databases
      - Only one developer has access
      - It runs with a low priority
      - It uses less memory
    why: Think about the moment after a break-in. The attacker can do what the service can do.
  - q: A bot opens ten pull requests with library updates per week. What is a good way to handle them?
    options:
      - Group them, and merge small updates automatically when the tests are green
      - Close them all
      - Merge them once a year
      - Turn the bot off
    why: Small, regular updates are easy. After a year without them, an urgent fix needs five other upgrades first.
---

You do not have to be a security expert. But as the owner of a service you should know the usual ways in, and close them with little effort.

## The usual ways in

1. **A known hole in a library** that was fixed months ago, but not in your service.
2. **A leaked key** in a repository, a log or an image.
3. **Something open that should be closed**: a database port, an admin page, a storage bucket, `/actuator`.
4. **The supply chain**: a manipulated library, action or base image runs in your pipeline.

Notice what is not on this list: clever attacks on your encryption.

## Updates, without pain

Renovate or Dependabot read your `pom.xml`, Dockerfile, workflows and Terraform files, and open pull requests with updates. For GitHub, `.github/dependabot.yml`:

```yaml
version: 2
updates:
  - package-ecosystem: maven
    directory: /
    schedule: { interval: weekly }
    groups:
      minor:
        update-types: [minor, patch]
  - package-ecosystem: docker
    directory: /
    schedule: { interval: weekly }
  - package-ecosystem: github-actions
    directory: /
    schedule: { interval: weekly }
```

The groups keep the number of pull requests small. Your tests decide if an update is safe. That is one more reason to have good ones. For fresh releases, wait a few days before you take them (Dependabot calls this `cooldown`), because manipulated versions are usually found quickly.

## Checks in the pipeline

| Check | Finds | Tool, for example |
| --- | --- | --- |
| Secrets | Keys in the code | gitleaks, GitHub push protection |
| Dependencies and image | Known holes | Trivy, Grype |
| Code | Injection, unsafe calls | CodeQL, Semgrep |
| Infrastructure | Open ports, public buckets | Trivy, Checkov |

Start by only reporting. Then clean up, and only after that let the pipeline fail for *new, serious, fixable* findings. If you begin with 400 red findings, the team will turn the check off within a week.

## Know what is inside: SBOM and signatures

An **SBOM** is a list of all parts of your software. When the next Log4Shell comes, the question is "where do we use it?", and with SBOMs you can answer it in a minute. `docker buildx build --sbom=true --provenance=true` creates one and also records how the image was built. With **cosign** you can sign images, and the cluster accepts only signed ones.

## The short list for orders-api

- [Image](#docker-production): no root, small base, rebuilt every week.
- Pipeline: `permissions: contents: read`, foreign actions fixed to a commit, [OIDC instead of keys](#cicd-secrets).
- Network: only 80 and 443 are open, the database is private.
- App: `/actuator` is not reachable from outside. The database user of the app is not the owner of the tables.
- People: MFA for all, own accounts, and access that ends when somebody leaves.

> **Watch out.** Security by annoying people does not work. If the official way to get to the logs takes two days, somebody will build a tunnel. Make the safe way the easy way.

## Try it

1. Scan your image with Trivy, as in the lesson about production images. Take the most serious finding that has a fix. Where does it come from, the base image or a library?
2. Add `dependabot.yml` to your repository, and merge its first pull request.
3. Go through the short list with a real service of yours. Which line is the cheapest to fix?
