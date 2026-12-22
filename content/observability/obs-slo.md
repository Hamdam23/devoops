---
title: Targets and alerts
minutes: 13
summary: Decide how good is good enough, and wake people only when users are hurt.
quiz:
  - q: Your target is 99.9% successful requests in 30 days. The service has 10 million requests a month. How many may fail?
    options:
      - 10,000
      - 1,000
      - 100,000
      - "0"
    why: 0.1% of 10 million. This is your error budget. As long as there is something left, you can take risks, such as deploying more often.
  - q: Which alert should wake somebody at night?
    options:
      - 5% of all orders have failed for the last five minutes
      - CPU of one node is at 85%
      - A pod was restarted once
      - The disk will be full in three weeks
    why: Users are hurt, and it needs a person now. High CPU can be completely fine. A disk that fills up slowly is a ticket for the working day.
  - q: An alert fired 30 times this month, and nobody ever had to do something. What do you do with it?
    options:
      - Delete or change it
      - Leave it, you never know
      - Send it to more people
      - Mute it on the weekend
    why: Every useless alert teaches people to ignore alerts, and then they also ignore the real one.
---

"The service must always work" is not a goal, because it cannot be reached and does not help with decisions. This lesson turns it into a number.

## SLI, SLO and error budget

- **SLI**, the indicator: what you measure. "The share of requests to `/api/orders` that are answered without a 5xx and in less than 500 ms."
- **SLO**, the objective: your target. "99.9% over 30 days."
- **Error budget**: what is left over, here 0.1%.

| Target | Downtime allowed in 30 days |
| --- | --- |
| 99% | 7 hours 12 minutes |
| 99.9% | 43 minutes |
| 99.99% | 4 minutes 19 seconds |

Every additional nine costs far more than the one before. With 99.99% nobody can be woken, log in and fix something in time, so everything has to be automatic. Most internal services are fine with 99.5%.

The budget makes decisions easier. Is there budget left? Then deploy, experiment, take the risk. Is it used up? Then the team works on stability until it recovers. It is agreed before, so there is no discussion in the bad moment.

An **SLA** is something else: a contract with customers, with money behind it. Your SLO should be stricter than your SLA.

## Good alerts

Ask three questions for each alert:

1. Are **users** affected now, or soon?
2. Must a **person** do something?
3. Must it be **now**?

Three times yes: call somebody. Otherwise it is a ticket or a line on a dashboard. So alert on *symptoms* (errors, latency) and not on *causes* (CPU, a pod restart). There are a thousand causes, but only a few symptoms.

From `labs/solutions/monitoring/alerts.yml`:

```yaml
- alert: OrdersHighErrorRate
  expr: |
    sum(rate(http_server_requests_seconds_count{job="orders-api", status=~"5.."}[5m]))
      /
    sum(rate(http_server_requests_seconds_count{job="orders-api"}[5m]))
      > 0.05
  for: 2m
  labels:
    severity: page
  annotations:
    summary: "More than 5% of requests to orders-api fail"
```

`for: 2m` means that the condition has to hold for two minutes, so a short peak wakes nobody. In a real setup you add a link to a **runbook**: what does this alert mean, what do I check first, how do I go back?

Prometheus evaluates the rule. A second program, **Alertmanager**, groups alerts, mutes them during maintenance and sends them to Slack or to a phone.

## Alert on the budget

The rule above has a weakness: 4% errors for a whole day never fire it, but they use up your monthly budget many times over. Mature teams alert on the **burn rate**: how fast is the budget being used? If at this speed the month's budget is gone in two days, wake somebody. If it is gone in ten days, open a ticket. Start with the simple rule, and change when you know your numbers.

## Not only from the inside

If your cluster is offline, the Prometheus inside it cannot tell you. Have at least one check from outside, a small service that calls your public address every minute. It also finds problems with DNS and certificates.

> **Watch out.** An alert that comes when the data is *missing* is as important as the others. If the app sends no metrics at all, `errors / requests` has no result and stays silent. For this reason the lab has the rule `OrdersDown`, which looks at `up == 0`.

## Try it

1. With the monitoring stack running and the profile `chaos` active, call `/chaos/error` in a loop. Watch *Alerts* in Prometheus go from *Inactive* to *Pending* to *Firing*. How long does it take?
2. Write an SLO for a service that you work on. Which number would make your users unhappy?
3. Look at the last ten alerts of your team and ask the three questions.
