---
title: Your first GitHub Actions workflow
minutes: 15
summary: Compile and test every pull request, with caching, a time limit and few permissions.
quiz:
  - q: Two jobs in a workflow need the same file. The first creates it. Why can the second not find it?
    options:
      - Each job runs on its own fresh machine
      - Files are deleted after each step
      - Jobs always run in the wrong order
      - The file name is case-sensitive
    why: Steps share a machine, jobs do not. Pass files with artifacts and small values with outputs. By default jobs also run in parallel unless you add needs.
  - q: "Why write permissions: contents: read at the top of a workflow?"
    options:
      - If a dependency or action is malicious, its token can do only very little
      - It makes checkout faster
      - GitHub refuses workflows without it
      - It hides the logs
    why: Every step can use the token of the run. Start with read and give more only to the job that needs it.
  - q: Which trigger runs the workflow for each update of a pull request?
    options:
      - pull_request
      - workflow_dispatch
      - schedule
      - release
    why: workflow_dispatch is the manual button, schedule runs at certain times, and release runs when you publish a release.
---

GitHub Actions runs workflows from `.github/workflows/*.yml`. Other systems such as GitLab CI and Jenkins use other words for the same parts, so what you learn here moves with you.

## The words

- A **workflow** is one file. An event starts it.
- A **job** is a group of steps on one machine. Jobs run in parallel unless you connect them with `needs`.
- A **step** is a shell command (`run`) or a ready-made building block (`uses`), which is called an **action**.
- A **runner** is the machine. GitHub gives you a new one for each job.

## A real workflow

```yaml
name: orders-api

on:
  pull_request:
  push:
    branches: [main]

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.ref != 'refs/heads/main' }}

permissions:
  contents: read

jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-java@v6
        with:
          distribution: temurin
          java-version: "25"
          cache: maven
      - run: ./mvnw -B verify
```

Line by line, where it is not obvious:

- `on`: run for every pull request, and again on `main` after the merge. The second run matters, because two green pull requests can break each other.
- `concurrency`: when you push again, the old run is cancelled. On `main` we let every run finish.
- `permissions`: the token of this run can only read the code.
- `timeout-minutes`: the default is six hours. A test that hangs should not cost you that.
- `cache: maven`: keeps `~/.m2` between runs, based on the content of `pom.xml`.
- `-B` is Maven's batch mode, which means no progress bars in the log.

## A database for tests

If your tests use Testcontainers, you need nothing: Docker is installed on the runner. Otherwise start a **service container**:

```yaml
    services:
      postgres:
        image: postgres:18-alpine
        env:
          POSTGRES_PASSWORD: test
        ports: ["5432:5432"]
        options: >-
          --health-cmd pg_isready --health-interval 5s --health-retries 10
```

## When it is red

1. Open the failed step and read from the *first* error, not from the last line.
2. Can you repeat it on your machine with the same command, `./mvnw -B verify`? Good pipelines use commands that also work locally.
3. If it fails only there, look for the difference: time zone, language settings, file names with different upper and lower case, order of tests, less CPU.

Keep the reports of failed tests, so that you can look at them later:

```yaml
      - uses: actions/upload-artifact@v7
        if: failure()
        with:
          name: test-reports
          path: target/surefire-reports
```

> **Watch out.** An action is code from a stranger that runs with your token. Tags such as `v7` can be moved to other code, and this has been used in real attacks. For actions outside of `actions/` and other publishers you trust, use the full commit hash: `uses: someone/tool@<40 characters>  # v1.2.3`.

## Try it

1. Create a new repository on GitHub, copy the content of `labs/orders-api` into it and add the workflow as `.github/workflows/orders-api.yml`.
2. Open a pull request that breaks a test. Then protect `main`: *Settings → Rules → Rulesets*, require the check `test`. Try to merge.
3. Look at the time of the first and the second run. What did the cache save?
