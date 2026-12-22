---
title: Metrics with Prometheus and Grafana
minutes: 17
summary: Collect numbers from orders-api, ask questions in PromQL and build a dashboard.
quiz:
  - q: "Why do you write `rate(http_server_requests_seconds_count[5m])` and not the plain counter?"
    options:
      - A counter only grows, and rate shows how fast it grows per second
      - The counter is secret
      - rate makes it more exact
      - Prometheus cannot show counters
    why: The total since the last start says little. rate also handles restarts correctly, when the counter falls back to zero.
  - q: Why must the user ID never be a label?
    options:
      - Each value creates a new time series, and a million users make a million of them
      - Labels must be numbers
      - Labels are always public
      - Prometheus sorts them wrongly
    why: This is called high cardinality, and it is the most common way to bring down a Prometheus. For details about single users use logs or traces.
  - q: How does Prometheus get the numbers?
    options:
      - It calls /actuator/prometheus of your app every few seconds
      - Your app sends an e-mail
      - It reads the log files
      - It asks the database
    why: Prometheus pulls. This also tells it when an app is down, because then the call fails and the metric "up" becomes 0.
---

## How it works

Your app counts things in memory and shows them as text on `/actuator/prometheus`:

```text
http_server_requests_seconds_count{method="POST",status="201",uri="/api/orders"} 1042
hikaricp_connections_active{pool="HikariPool-1"} 3
```

Prometheus calls this page every 10 or 15 seconds and stores each number with its time. One name with one combination of labels is a **time series**. Grafana asks Prometheus and draws the graph.

For Spring Boot you need two dependencies, the Actuator and `micrometer-registry-prometheus`. `orders-api` has both. You get HTTP requests, JVM memory, garbage collection, the connection pool and more, without writing code.

## Start it

```bash
cd labs/solutions/docker && cp .env.example .env && docker compose up -d --build
cd ../monitoring && docker compose up -d
```

Open Prometheus on `localhost:9090` and look at *Status → Target health*. Grafana is on `localhost:3000`, with the user `admin` and the password `admin`. The dashboard *Orders API* is already there.

Make some traffic:

```bash
while true; do curl -s localhost:8080/api/orders > /dev/null; sleep 0.1; done
```

## Four types

- **Counter**: only goes up. Requests, errors, orders.
- **Gauge**: goes up and down. Active connections, memory.
- **Histogram**: counts how many values fall into which bucket. Needed for percentiles.
- **Summary**: percentiles computed in the app. They cannot be combined over several copies, so prefer histograms.

## PromQL: four queries that you will always need

Requests per second:

```promql
sum(rate(http_server_requests_seconds_count{job="orders-api"}[5m]))
```

Share of errors:

```promql
sum(rate(http_server_requests_seconds_count{job="orders-api", status=~"5.."}[5m]))
  /
sum(rate(http_server_requests_seconds_count{job="orders-api"}[5m]))
```

p95 latency, for each endpoint:

```promql
histogram_quantile(0.95,
  sum by (le, uri) (rate(http_server_requests_seconds_bucket{job="orders-api"}[5m])))
```

Threads that wait for a database connection:

```promql
hikaricp_connections_pending{job="orders-api"}
```

Read them from the inside to the outside: choose the series, make a rate over five minutes, add up, compare. `sum by (uri)` is a `GROUP BY`.

The buckets for the third query exist only because `application.yaml` has `percentiles-histogram` turned on for HTTP requests.

## Your own metrics

```java
private final Counter created;

public OrderMetrics(MeterRegistry registry) {
    this.created = Counter.builder("orders.created")
            .description("Orders that were stored")
            .register(registry);
}
```

In Prometheus this becomes `orders_created_total`. Business numbers are often the best alarm: if the shop normally gets 40 orders a minute and now gets none, something is wrong, even if all servers are green.

> **Watch out.** Each combination of labels is a new time series. Labels must have few possible values: method, status, region. Never user IDs, order IDs or full URLs. Spring uses the pattern `/api/orders/{id}` as the label for exactly this reason.

## Try it

1. Start the stack and the loop, and open the dashboard.
2. Start the app with the profile `chaos` (set `SPRING_PROFILES_ACTIVE: chaos` in the compose file). Call `/chaos/error` and `/chaos/slow?ms=1500` a few times. Which panels react?
3. Write a query that shows which endpoint has the most traffic.
