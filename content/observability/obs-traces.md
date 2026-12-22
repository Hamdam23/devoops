---
title: Traces with OpenTelemetry
minutes: 12
summary: Follow one request through several services and see where the time goes.
quiz:
  - q: How does service B know that its work belongs to the trace that began in service A?
    options:
      - A sends the trace ID in the traceparent header
      - Both read the same log file
      - The clock is the same
      - The load balancer adds up the times
    why: It is a W3C standard, and the HTTP client of Spring adds the header by itself. If one service in the middle drops it, the trace breaks there.
  - q: Why keep only a part of all traces?
    options:
      - A small sample is enough to see patterns, and storing everything is expensive
      - More is technically impossible
      - Traces are wrong when there are too many
      - The law requires it
    why: Metrics already count all requests. From traces you need examples, above all slow and failed ones. Tail sampling decides at the end of a request, so it can keep exactly these.
  - q: You create your RestClient with RestClient.create() and the trace ends there. Why?
    options:
      - Only clients made with the builder from Spring have the tracing built in
      - RestClient cannot be traced
      - The other service is down
      - The timeout is too short
    why: Spring configures the RestClient.Builder bean, with tracing and metrics. Inject the builder. Clients that you create yourself know nothing about it.
---

An order goes through the gateway, `orders-api`, the payment service and a database. It takes 2.4 seconds. Which of them is slow? With metrics and logs you would have to look at each service and compare times. A trace shows it in one picture.

## What a trace looks like

```text
trace 4bf92f3577b34da6a3ce929d0e0e4736                                       2.41 s
├─ gateway      POST /api/orders      ██████████████████████████████████████ 2.41 s
│  └─ orders    POST /api/orders       █████████████████████████████████████ 2.38 s
│     ├─ orders insert into orders     █                                     0.01 s
│     └─ pay    POST /charge            ███████████████████████████████████  2.31 s
│        └─ pay select ... from cards    ██████████████████████████████████  2.28 s
```

Each line is a **span**: one piece of work with a start, an end and attributes. All spans of one request have the same **trace ID**. Here you see at once that a query in the payment service needs 2.28 seconds. It is probably a missing index.

You also see patterns that no log shows well: 50 small queries one after the other (N+1), or three calls that wait for each other although they could run in parallel.

## How it is passed on

The first service creates the ID, and every call takes it along in a header:

```text
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
                └────────── trace ID ──────────┘ └─ parent span ─┘ └ sampled
```

## Turn it on in Spring Boot

Since version 4 there is one starter for it:

```xml
<dependency>
    <groupId>org.springframework.boot</groupId>
    <artifactId>spring-boot-starter-opentelemetry</artifactId>
</dependency>
```

```yaml
management:
  tracing:
    sampling:
      probability: 0.1        # 10% of requests. Use 1.0 while you learn
  opentelemetry:
    tracing:
      export:
        otlp:
          endpoint: http://collector:4318/v1/traces
```

Incoming requests and calls with an injected `RestClient.Builder` are traced from now on, and the trace ID appears in your logs.

There is another way that needs no code at all: the **OpenTelemetry Java agent**. You add `-javaagent:opentelemetry-javaagent.jar`, and it also traces JDBC, Kafka and many libraries. It is good for older apps. Use one of the two ways, not both.

## Where the data goes

Send it to an **OpenTelemetry Collector** and not directly to the storage. The collector batches, filters and forwards. If you change from Jaeger to another product, you change one configuration and none of your services.

For your laptop there is a container with everything in it (collector, Prometheus, Loki, Tempo and Grafana):

```bash
docker run --rm -p 3000:3000 -p 4317:4317 -p 4318:4318 grafana/otel-lgtm
```

> **Watch out.** The context is stored per thread. When you start work in another thread, for example with `@Async` or your own executor, the trace ends there unless the executor passes the context on. Spring can do this with a `ContextPropagatingTaskDecorator`.

## Try it

1. Start the container above, add the starter to `orders-api`, set the sampling to 1.0 and the endpoint to `http://localhost:4318/v1/traces`.
2. Create an order and find the trace in Grafana under *Explore → Tempo*.
3. Take the trace ID from a log line of the app and open exactly this trace.
