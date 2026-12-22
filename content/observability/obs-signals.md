---
title: Logs, metrics and traces
minutes: 10
summary: Three kinds of signals answer three different questions. Learn which to open first.
quiz:
  - q: Users report slow checkouts. Which signal shows which of the five services involved is slow?
    options:
      - A trace
      - A log
      - The CPU graph
      - The certificate
    why: A trace follows one request through all services and shows how long each part took.
  - q: Why not simply write everything to the logs?
    options:
      - Logs are expensive in large amounts, and slow for questions about millions of requests
      - Logs cannot store numbers
      - Logs are forbidden in production
      - Logs are not readable
    why: A metric costs the same for ten requests and for ten million. Use metrics to see that something is wrong, and logs to see the details.
  - q: Which of these belongs to the "golden signals"?
    options:
      - Error rate
      - Number of code lines
      - Number of deploys
      - Uptime of the laptop
    why: Latency, traffic, errors and saturation. If these four are fine, your users are most likely fine.
---

Monitoring tells you *that* something is wrong, with questions that you prepared. Observability means that you can also answer questions that nobody thought of before: "Why are only orders from Tashkent slow since 14:00?"

## Three signals

| Signal | Is | Good for | Cost |
| --- | --- | --- | --- |
| **Metric** | A number over time | "Is something wrong? Since when?" Alerts and dashboards | Small and constant |
| **Trace** | The path of one request through all services, with times | "Where is the time lost?" | Medium, usually only a sample is kept |
| **Log** | A text or JSON line about one event | "What exactly happened?" | Grows with the traffic |

You use them in this order. A **metric** raises the alert: 8% errors on `POST /api/orders`. A **trace** of one failing request shows: the call to the payment service takes 3 seconds and then ends. The **log** of this request says: `connection pool timeout`. This works best when all three share an ID, and you will build that.

## What to measure

You could measure thousands of things. Start with the **four golden signals**:

- **Latency**: how long do requests take? Look at successful and failed ones separately, because errors are often very fast.
- **Traffic**: how many requests per second?
- **Errors**: which share fails?
- **Saturation**: how full is the thing that fills up first? Memory, disk, connection pool, queue.

The first three describe how your users feel. They are also called RED: rate, errors, duration. The fourth one tells you about the problem that comes next.

## Averages lie

99 requests take 20 ms, and one takes 5 seconds. The average is 70 ms, and it looks fine. But one of 100 users waited five seconds. A page with 50 requests hits such a slow one almost every second time.

So use **percentiles**. p95 = 300 ms means that 95% of requests are faster than 300 ms. Look at p50 for the normal case, and at p95 and p99 for the unlucky users.

## The tools

| Job | Open source | As a service |
| --- | --- | --- |
| Metrics | Prometheus | CloudWatch, Datadog |
| Logs | Loki, OpenSearch | CloudWatch Logs, Datadog |
| Traces | Tempo, Jaeger | X-Ray, Honeycomb |
| Dashboards | Grafana | Grafana Cloud |
| Collecting | OpenTelemetry Collector, Grafana Alloy | |

**OpenTelemetry** is the common standard for producing and sending all three. If your app speaks it, you can change the tool behind it without touching the code.

> **Watch out.** Observability can cost more than the service that it observes. Decide how long you keep data (for logs, two weeks are often enough), and take samples of traces.

## Try it

For a service that you know, write down one number for each golden signal: how many requests per second, which p95, which error rate, what fills up first? If you cannot answer, you know what to build in the next lessons.
