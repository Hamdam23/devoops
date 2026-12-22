---
title: Probes, resources and scaling
minutes: 16
summary: The settings that decide if your service survives a bad day.
quiz:
  - q: The database is down for a minute. The liveness probe also checks the database. What happens?
    options:
      - Kubernetes restarts all pods, which helps nobody and makes the recovery slower
      - Kubernetes restarts the database
      - Nothing
      - The pods wait politely
    why: Liveness means "a restart would help me". A restart does not repair a database. When it comes back, all your pods are still starting. Check the database in readiness at most.
  - q: What does a memory request of 384Mi do?
    options:
      - The scheduler places the pod only on a node that has this much free
      - The pod is killed at 384 MB
      - The JVM gets a heap of 384 MB
      - It reserves disk space
    why: The request is for planning, the limit is what the kernel enforces.
  - q: Why does the lab set no CPU limit?
    options:
      - A CPU limit slows the app down even when the node has free CPU, for example during JVM startup
      - Kubernetes has no CPU limits
      - CPU is free
      - The JVM ignores CPU
    why: Too much memory kills, too much CPU only makes things slower. A CPU request already guarantees your share when the node is busy. Some teams still set limits to get the same behaviour everywhere, and that is a valid choice.
---

A Deployment without the settings of this lesson works, until the first bad day: a slow start, a stuck thread pool, a node without memory.

## Three probes, three questions

| Probe | Question | If it fails |
| --- | --- | --- |
| **startup** | Has the app finished starting? | The other probes wait. After too many failures: restart |
| **readiness** | Can it serve requests *now*? | It gets no traffic. **No** restart |
| **liveness** | Is it stuck, so that only a restart helps? | Restart |

```yaml
          startupProbe:
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 3
            failureThreshold: 40        # up to 2 minutes
          livenessProbe:
            httpGet: { path: /actuator/health/liveness, port: http }
            periodSeconds: 10
          readinessProbe:
            httpGet: { path: /actuator/health/readiness, port: http }
            periodSeconds: 5
```

Spring Boot has the right endpoints already. The liveness group checks only the app itself. In `orders-api` the readiness group also checks the database, because this service can do nothing without it. If your service can still do half of its work without a certain dependency, do not put that dependency into readiness. Otherwise one small failure takes everything offline.

Without a startup probe, a slow JVM is killed by its liveness probe before it has started, and then it starts again, and is killed again.

## Requests and limits

```yaml
          resources:
            requests:
              cpu: 250m          # a quarter of a core
              memory: 384Mi
            limits:
              memory: 512Mi
```

- The **request** is what the scheduler plans with. If no node has that much free, the pod stays `Pending`.
- The **limit** is the maximum. Over the memory limit: killed, `OOMKilled`, exit code 137. Over a CPU limit: slowed down.

How do you find good numbers? Start with a guess, run it with realistic load, look at the real use with `kubectl top pods`, and set the memory request a little above the normal use.

Pods without requests are the first to be thrown out when a node has no memory left.

## Scaling

```yaml
kind: HorizontalPodAutoscaler
spec:
  minReplicas: 2
  maxReplicas: 6
  metrics:
    - type: Resource
      resource:
        name: cpu
        target: { type: Utilization, averageUtilization: 70 }
```

If the average CPU use is over 70% of the *request*, pods are added. That is why the request must be realistic. The autoscaler needs the metrics-server in the cluster. Without it you see `<unknown>`, and it does nothing.

Scaling does not help if the bottleneck is somewhere else. Ten pods with ten database connections each need 100 connections, and PostgreSQL allows 100 by default. More pods can take down the database that the first two pods only made slow.

## Surviving maintenance

Nodes are replaced regularly, for example during an upgrade. A **PodDisruptionBudget** says how many pods must stay:

```yaml
kind: PodDisruptionBudget
spec:
  minAvailable: 1
  selector:
    matchLabels: { app: orders-api }
```

Use at least two replicas. With one replica and `minAvailable: 1`, a node can never be emptied, and the platform team will call you.

> **Watch out.** Many probes have a default timeout of one second. Under heavy load, answers get slow, probes fail, pods are restarted, and the remaining ones get even more load. Give liveness more patience than you think it needs.

## Try it

1. In the lab, scale the database to zero: `kubectl scale statefulset postgres --replicas=0`. Watch the `READY` column of the API pods. Are they restarted? Scale it back to one.
2. Solve the drill [Killed again and again](#drill-oom-killed).
