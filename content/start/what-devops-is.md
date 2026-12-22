---
title: What DevOps means for you
minutes: 8
summary: DevOps is owning your code after the merge. This is what that changes in your daily work.
quiz:
  - q: A team deploys once a month, and most deploys break something. What usually helps first?
    options:
      - Deploy smaller changes more often
      - Add a manager who approves each deploy
      - Deploy every two months, so there is more time to test
      - Write a longer deploy document
    why: A small change is easier to test, to understand and to undo. Large, rare deploys collect risk, and approvals do not make the change itself any smaller.
  - q: Which sentence describes DevOps best?
    options:
      - The people who write a service also help to run it, with automation in between
      - A separate team that writes YAML for developers
      - Using Kubernetes and Docker
      - Replacing testers with scripts
    why: DevOps is a way of working. Tools such as Docker support it, but a team can use every tool in this course and still throw code over a wall.
  - q: "What does \"lead time for changes\" measure?"
    options:
      - The time from a commit until it runs in production
      - The time it takes to write a feature
      - How long a build takes
      - The time between two deploys
    why: It measures how fast an idea that is already code reaches users. A slow build is part of it, but so are waiting for review and waiting for a release day.
---

You write a feature, the tests pass, the pull request is merged. For many backend engineers the work ends there, and "somebody" makes it run. DevOps is what happens when you remove that "somebody" and ask: what do I need to know to own this service until users have it, and after?

## The problem it solves

In the older setup, developers and operations were separate teams with opposite goals. Developers were paid to change things. Operations were paid to keep things stable, and change is the main cause of outages. So changes were slowed down, collected into big releases, and the big releases broke. Everybody then agreed that releases are dangerous and made them rarer, which made each one bigger.

DevOps breaks that circle with three habits:

1. **Small changes.** A change of 50 lines is easy to review, and when it fails you know where to look.
2. **Automation.** Build, test and deploy run the same way each time, without a person typing commands from a wiki page.
3. **Feedback.** You measure what the service does in production, and the people who wrote it see those measurements.

## What you will own

Here is the map from things you already do to things you will learn.

| You already know | The next step | Module |
| --- | --- | --- |
| Running the app from the IDE | Running it on a server you cannot see | Linux |
| Calling an API | Why the call times out | Networking |
| `mvn package` | An image that runs the same everywhere | Docker |
| Opening a pull request | A pipeline that tests and ships it | CI/CD |
| `application.yaml` | Servers and networks as code | Cloud, Terraform |
| One instance on your laptop | Many instances that replace each other | Kubernetes |
| `log.info` | Metrics, traces and alerts | Observability |

You do not need to become a system administrator. You need enough depth to run your own service and to have a useful conversation with the platform team.

## How teams measure it

The DORA research programme has studied software teams for more than ten years. Its best-known measures are these four:

- **Lead time for changes**: how long from commit to production.
- **Deployment frequency**: how often you deploy.
- **Change failure rate**: which share of deploys needs a fix or a rollback.
- **Recovery time**: how long until a failed deploy is repaired.

The surprising result is that speed and stability go together. Teams that deploy often also break less, because small changes are the reason for both.

> **Watch out.** These numbers describe a team's system of work. When managers use them to compare people, people start to game them.

## Try it

Pick the last service you worked on and write down honest answers:

1. How long did your last change wait between merge and production? What was it waiting for?
2. If the deploy went wrong, who would notice first: you, a colleague or a customer?
3. How would you go back to the previous version, and how many minutes would that take?

Keep the answers. You will come back to them in the last module.
