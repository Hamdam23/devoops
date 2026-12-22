---
title: Logs that you can search
minutes: 11
summary: Print JSON to standard output, give every request an ID, and know what must never be logged.
quiz:
  - q: Why are structured (JSON) logs better in production?
    options:
      - You can filter by fields, such as level or order ID, without fragile text patterns
      - They are smaller
      - They are nicer to read in the terminal
      - Java writes them faster
    why: On your laptop, plain text is nicer. In a log system with twenty services, a field orderId is a query, and free text is a guess.
  - q: Which of these belongs in a log?
    options:
      - The ID of the order and the reason why it failed
      - The complete request with the password
      - The credit card number, for support
      - The session token
    why: Logs are copied, kept and read by many people. Personal data in there is a legal problem, and tokens are a security problem. IDs are enough to find the rest.
  - q: A failed payment is logged with ERROR in the repository, in the service and in the controller. What is the problem?
    options:
      - One problem looks like three, and the log is hard to read
      - None, more is better
      - ERROR must be used only once a day
      - The log becomes faster
    why: Log an exception once, at the place that handles it. Everywhere else, throw it further and add context to the exception.
---

You know how to write logs. In production, other people and machines read them, thousands per second. This changes how you write them.

## To standard output, as JSON

The app prints to standard output. systemd, Docker or Kubernetes collects it, and an agent on the machine sends it to a central place. Your app needs no log files, no rotation and no network connection for it.

Spring Boot can write JSON without any library:

```bash
LOGGING_STRUCTURED_FORMAT_CONSOLE=ecs java -jar orders-api.jar
```

```json
{"@timestamp":"2026-12-20T10:14:07.312Z","log":{"level":"INFO","logger":"dev.devoops.orders.OrderController"},
 "service":{"name":"orders-api"},"message":"order created id=118 item=keyboard quantity=2"}
```

(`ecs` is the Elastic Common Schema. `logstash` and `gelf` exist too.) Set it as an environment variable in production only. On your laptop you keep the normal text.

Add your own fields with the fluent API of SLF4J:

```java
log.atInfo()
   .addKeyValue("orderId", order.id())
   .addKeyValue("quantity", order.quantity())
   .log("order created");
```

## One ID for each request

When 200 users are active, the lines of all requests are mixed. You need to find those that belong together. The best ID is the **trace ID**, because it connects logs with traces. Micrometer Tracing puts it into the logging context by itself, as you will see in the [lesson about traces](#obs-traces).

For your own values use MDC, which adds a field to every line of the current thread:

```java
try (var ignored = MDC.putCloseable("customerId", customerId)) {
    orders.save(order);
}
```

The `try` matters. Threads are used again, and without cleaning up, the next request carries the wrong customer.

## Levels that mean something

| Level | Use it when |
| --- | --- |
| `ERROR` | Somebody has to do something. A request failed because of us |
| `WARN` | Strange, but we could handle it: a retry worked, a fallback was used |
| `INFO` | Important business events: order created, payment received |
| `DEBUG` | Details for development. Off in production |

If a user sends a wrong quantity, that is not an `ERROR`. It is their mistake, and the answer 400 is correct. If your error log is full of such lines, nobody looks into it any more.

You can change a level at runtime, without a restart, through the Actuator endpoint `loggers`. Protect it well.

## Collecting

A common open-source setup: **Grafana Alloy** runs on each node, reads the container logs and sends them to **Loki**, and you search in Grafana:

```text
{namespace="orders", app="orders-api"} | json | log_level="ERROR" |= "payment"
```

(Many tutorials still use Promtail as the agent. It reached its end of life in 2026, and Alloy replaces it.)

> **Watch out.** Never log passwords, tokens, card numbers or complete request bodies. Be careful with `toString()` of a request object, because a new field for a password is then in the log without anybody noticing.

## Try it

1. Start `orders-api` with the JSON format, create a few orders and find them with `jq`: `LOGGING_STRUCTURED_FORMAT_CONSOLE=ecs ./mvnw -q spring-boot:run | jq -R 'fromjson? | .message'`
2. Look at the last ten `ERROR` lines of a real project. For how many of them did somebody have to act?
