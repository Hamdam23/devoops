---
title: Pods and Deployments
minutes: 15
summary: Run orders-api with two replicas, release a new version and go back.
quiz:
  - q: Why do you nearly never create a pod directly?
    options:
      - Nothing brings it back when its node dies
      - Pods cannot run Java
      - It is more expensive
      - A pod has no logs
    why: A bare pod has no controller that watches over it. A Deployment creates pods for you and replaces them.
  - q: With maxUnavailable 0 and maxSurge 1, how does an update of 2 replicas work?
    options:
      - One new pod starts, and only when it is ready an old one stops
      - Both old pods stop, then two new ones start
      - One old pod stops first, then a new one starts
      - Four pods run during the whole update
    why: Never fewer than two ready pods, at most one extra. This needs free space in the cluster for one more pod.
  - q: Which object fits a database that you run in the cluster yourself?
    options:
      - StatefulSet
      - Deployment
      - Job
      - ConfigMap
    why: Its pods have fixed names and each keeps its own disk. Before you do it, ask if a managed database would not be the better idea.
---

## Pod

A pod is the smallest thing that Kubernetes runs: one or more containers that share a network address and live on the same node. Usually it is one container. A second one makes sense only if it helps the first, for example a proxy (a *sidecar*).

Pods are disposable. They get a random name and a new IP address each time. Never remember an address of a pod.

## Deployment

A Deployment says: I want this many pods of this kind. Here is a small version. The full one is `labs/solutions/k8s/deployment.yaml`.

```yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: orders-api
spec:
  replicas: 2
  selector:
    matchLabels:
      app: orders-api
  strategy:
    rollingUpdate:
      maxUnavailable: 0
      maxSurge: 1
  template:                     # from here on: the pod
    metadata:
      labels:
        app: orders-api         # must match the selector above
    spec:
      containers:
        - name: api
          image: orders-api:local
          ports:
            - name: http
              containerPort: 8080
```

Between a Deployment and its pods is a **ReplicaSet**, one for each version. When you change the pod template, the Deployment creates a new ReplicaSet and moves the pods over step by step. The old ReplicaSet stays with zero pods. That is what makes a rollback fast.

## Run it

```bash
cd labs/orders-api
docker build -f ../solutions/docker/Dockerfile -t orders-api:local .
kind load docker-image orders-api:local --name lab
kubectl apply -k ../solutions/k8s
kubectl -n orders get pods --watch
```

`kind load` copies the image from your Docker into the cluster, because the cluster cannot see your local images. `-k` applies the whole directory with Kustomize.

To type less, set the namespace once:

```bash
kubectl config set-context --current --namespace orders
```

## Release and go back

```bash
kubectl set image deployment/orders-api api=orders-api:v2   # quick test only
kubectl rollout status deployment/orders-api                # wait, exit code 1 if it fails
kubectl rollout history deployment/orders-api
kubectl rollout undo deployment/orders-api                  # back to the version before
kubectl rollout restart deployment/orders-api               # new pods, same version
```

If the new pods never become ready, the rollout stops there, and the old ones serve your users as if nothing happened. This works only because of the readiness probe, which you will see in the [lesson about health](#k8s-health).

In daily work, do not use `set image`. Change the YAML in Git and apply it. Otherwise the cluster and Git disagree, and the next `apply` brings back the old image.

## Other workloads

| Type | For |
| --- | --- |
| Deployment | Services without own state. 95% of what you do |
| StatefulSet | Databases, Kafka: fixed names, own disks |
| DaemonSet | One pod on each node, for example a log collector |
| Job | Runs once until it succeeds, for example a migration |
| CronJob | A Job with a schedule |

> **Watch out.** A `@Scheduled` method in your app runs in *every* replica. With three pods, your nightly mail goes out three times. Use a CronJob, or a lock in the database.

## Try it

1. Deploy the lab and watch the pods until all are ready.
2. Tag your image as `orders-api:v2`, load it with `kind load`, and roll it out while you watch `kubectl get pods --watch` in a second terminal.
3. Solve the drill [Rollout is stuck](#drill-bad-rollout).
