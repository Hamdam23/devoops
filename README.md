# devoops

Learn DevOps from scratch as a backend engineer. You take one Spring Boot service from your laptop to production, step by step, and repair broken servers on the way.

**Open the site: https://hamdam23.github.io/devoops/**

- **48 lessons** in 10 modules: Linux, networking, Docker, CI/CD, cloud, Terraform, Kubernetes, observability and running production. Each one ends with a task and a short quiz.
- **10 drills.** A server is broken, and you get a simulated terminal to find out why: full disk, 502 from nginx, OOMKilled pods and more. They run in the browser and need no installation.
- **Review.** Quiz questions come back after 1, 3, 7, 16 and 35 days, so that you remember them.
- **A real project.** `labs/orders-api` is the service that all lessons use, and `labs/solutions` has a working solution for every step.

Your progress is stored in your browser. There is no account and no server.

## Start

You need Node.js 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

Then open http://localhost:5173.

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the site and reloads it when you change a lesson |
| `npm run check` | Checks the types and runs all tests |
| `npm run build` | Writes the finished site to `dist/` |

With Docker instead of Node.js:

```bash
docker build -t devoops . && docker run --rm -p 8080:8080 devoops
```

Then open http://localhost:8080.

## Publish it

`dist/` contains only static files, so any web server can host it. For GitHub Pages:

1. Make the repository public under *Settings → General → Danger Zone*. For a private repository, GitHub Pages needs a paid plan.
2. Open *Settings → Pages* and choose *GitHub Actions* as the source.
3. Open *Actions → Pages* and select *Run workflow*. After that, every push to `main` updates the site.

## What is where

| Path | Content |
| --- | --- |
| `content/course.yaml` | Order of the modules, lessons and drills |
| `content/<module>/<lesson>.md` | One lesson: text and quiz |
| `src/sim/` | The simulated server: shell, Linux tools, Docker, kubectl |
| `src/sim/drills.ts` | The ten drills |
| `src/data/reference.ts` | Commands and words on the reference page |
| `labs/orders-api/` | The Spring Boot service, without any DevOps files |
| `labs/solutions/` | Dockerfile, Compose, nginx, systemd, GitHub Actions, Terraform, Kubernetes, monitoring |

### Add a lesson

Create `content/<module>/<id>.md` and add the id to `content/course.yaml`:

```markdown
---
title: Files and permissions
minutes: 14
summary: One sentence for the lists.
quiz:
  - q: A question?
    options:
      - The first option is always the correct one. The site shuffles them
      - A wrong one
      - Another wrong one
    why: Why the first one is correct.
---

The text. Link to other lessons with [DNS](#net-dns) and to drills with [Disk full](#drill-disk-full).

## Try it
```

A lesson needs at least three questions and a section "Try it". The tests check this, and also every link.

### Add a drill

Add an object to `src/sim/drills.ts`. It describes the server at the start, the goals, the hints and a solution. The tests run the solution in the simulated terminal and check that it reaches all goals, and that no goal is reached at the start.

## About the labs

The solutions were run for real with Docker, kind, Prometheus, Grafana and a local Terraform provider. The exception is `labs/solutions/terraform/02-aws`: it passes `terraform validate`, but it was not applied to a real AWS account. It creates resources that cost money, roughly 30 to 40 dollars a month if you leave them running, so run `terraform destroy` when you are done.
