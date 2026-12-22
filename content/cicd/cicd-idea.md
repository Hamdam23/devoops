---
title: What a pipeline is for
minutes: 9
summary: CI tells you within minutes that a change is broken. CD makes a release boring.
quiz:
  - q: Continuous delivery and continuous deployment differ in one point. Which one?
    options:
      - With delivery, a person decides when to release. With deployment, every green change goes out by itself
      - Delivery is for backends, deployment for frontends
      - Delivery has no tests
      - Deployment needs Kubernetes
    why: In both cases each change is built, tested and ready for production. The only difference is whether a person presses the button at the end.
  - q: The pipeline takes 45 minutes. Why is that a problem, and not only annoying?
    options:
      - People collect more changes per push, so each change gets bigger and riskier
      - The build server becomes hot
      - Git loses commits after 30 minutes
      - Tests become wrong when they run for so long
    why: Slow feedback changes behaviour. Aim for about ten minutes. Run steps in parallel, cache dependencies and move slow tests to a later stage.
  - q: One test fails about once in twenty runs. What is the best reaction?
    options:
      - Fix it or remove it now
      - Run the pipeline again until it is green
      - Ignore it, 95% is good enough
      - Turn off the pipeline
    why: As soon as people learn that red can mean nothing, they also press "run again" on a real bug. A test that nobody trusts is worse than no test.
---

A pipeline is a script that runs on a clean machine after each push. That is the whole idea. The value comes from two rules: it runs *every* time, and nobody can go around it.

## CI: is this change good?

**Continuous integration** means that everybody merges small changes into `main` often, at least every day or two, and that each change is checked automatically before and after.

For a Spring Boot service the checks are roughly these, from fast to slow:

1. Does it compile?
2. Unit tests.
3. Integration tests, for example against a real PostgreSQL with Testcontainers.
4. Static checks: formatting, known holes in dependencies, secrets in the code.
5. Can we build the image?

Put the fast ones first. When the code does not compile, nobody wants to wait for a security scan to learn about it.

The machine is new for each run. This finds a whole class of errors: the file you forgot to commit, the library that is only on your laptop, the test that needs yesterday's data.

## CD: get it to users

**Continuous delivery** means that `main` is always ready to be released, and a release is one click. **Continuous deployment** removes the click.

You need trust for the second one: good tests, health checks and a fast way back. Start with delivery and automatic deploys to staging. When the click has been "yes" fifty times in a row, you will want to remove it.

## Branches

The common way today is **trunk-based development**: one long-living branch, `main`, and feature branches that live for a day or two. Long-living branches such as `develop` and `release` hide problems until the big merge.

"But my feature is not finished after two days!" Merge it anyway, turned off:

```java
if (features.isEnabled("new-pricing")) {
    return newPricing.calculate(order);
}
return pricing.calculate(order);
```

This is a **feature flag**. It separates *deploying* code from *releasing* a feature. If the feature causes trouble, you turn it off in seconds, without a new deploy. Remember to delete old flags.

## What makes a pipeline good

- **Fast.** About ten minutes from push to result.
- **Reliable.** Red means that something is broken. Always.
- **The only way.** Nobody deploys from a laptop. Otherwise you never know what is running.
- **In the repository.** The pipeline is a file next to the code. It is reviewed like code, and an old commit has the pipeline that fits to it.

> **Watch out.** Protect `main` in the settings of your repository: no direct push, the checks must be green. Without this rule the pipeline is only a suggestion.

## Try it

1. Look at the pipeline of a project you know. How long does it take? Which step is the slowest?
2. List what is still done by hand between "merged" and "users have it". Each item on that list can be forgotten on a Friday evening.
