---
title: Your final project
minutes: 10
summary: Take a service of your own through the whole path, and prove that it survives.
quiz:
  - q: What should you do first in the final project?
    options:
      - Get the simplest version live, then improve it step by step
      - Build the perfect Kubernetes cluster
      - Write all dashboards
      - Choose the logo
    why: "A working path from commit to user, even an ugly one, shows you what is really missing. It is the first lesson again: small steps, fast feedback."
  - q: How do you know that your setup is good?
    options:
      - You break it on purpose, and it recovers or tells you about it
      - It uses many tools
      - It has worked for one day
      - A tutorial does it in the same way
    why: Anybody can show a green dashboard. What counts is what happens when a pod dies, a deploy is bad or the database is gone.
  - q: In an interview somebody asks why you did not use Kubernetes in your project. What is a good answer?
    options:
      - One service with little traffic does not need it, and I can explain when I would switch
      - Kubernetes is bad
      - I did not know it
      - It is too modern
    why: Employers look for judgement. If you can say what a tool costs and when it pays, you understand it better than somebody who uses it everywhere.
---

You have seen every stop on the way. Now you do it once completely, with a service of your own and without a guide. This project is what you show in an interview.

## The task

Take a backend that you wrote (or `orders-api`, if you have none) and bring it to production, in your own repository.

**Level 1: it runs, and you can repeat it**

- An image with two stages, without root
- Compose for local development, started with one command
- A pipeline that tests each pull request and publishes an image for each merge
- A README with which a stranger can start it in ten minutes

**Level 2: it is live**

- A server or cluster that Terraform created
- HTTPS with a certificate that renews itself
- A deploy from the pipeline, without anybody logging in
- A rollback that you have tried
- No secret in Git, and no long-living key in the pipeline

**Level 3: it survives**

- Metrics, a dashboard with the four golden signals, structured logs
- An SLO and two or three alerts that reach your phone
- A backup that you have restored
- A schema change without downtime
- Two copies that can be replaced without a failed request

Kubernetes is not on the list. Use it if you want to learn it, in kind or in a small managed cluster. A clean setup on one server is better than a cluster that you cannot explain.

## Prove it

Do these five tests, with a loop of requests running in the background. Write down what happened:

1. Kill the app process. How long until it answers again?
2. Deploy an image that crashes at startup. Do users notice?
3. Deploy an image that starts, but returns errors. Who notices, and after how many minutes?
4. Delete the database and restore it. How much data is lost?
5. Give the repository to a friend. Can they start it without asking you?

When a test fails, you have found the next thing to learn. This is more valuable than a perfect result.

## Write about it

Add a file `DECISIONS.md`. For each big choice, write three sentences: what you chose, what the alternative was, and when you would decide differently. Six months later, and in every interview, this file is worth more than the code.

## Look back

Take out your notes from the first lesson: how long does a change of yours take to production, who notices problems, how do you go back? Answer the questions again for your project. Then think about the service at your work, and which *one* change would help most there.

## Where to go next

- *The Site Reliability Workbook* by Google, [free online](https://sre.google/books/), for SLOs, alerts and incidents.
- *Accelerate* by Forsgren, Humble and Kim, for the research behind the first lesson.
- The certifications **CKAD** (Kubernetes for developers) and **Terraform Associate**, if you want a goal with a date. The CKAD exam is done in a real terminal, so your practice helps you there.
- The platform team of your company. Ask if you may watch the next incident or the next upgrade.

You do not need to know all of it. You need to know what you own, how it fails, and how you find out.
