---
title: What Kubernetes does
minutes: 13
summary: You write down what you want. Controllers work all day to make it true.
quiz:
  - q: You delete a pod that belongs to a Deployment with 3 replicas. What happens?
    options:
      - A new pod is created
      - Two pods stay
      - The Deployment is deleted too
      - Kubernetes asks if you are sure
    why: The wish is "three". A controller sees two and creates one more. To have fewer pods, you change the wish and not the pods.
  - q: Which part stores the wanted state of the cluster?
    options:
      - etcd, reached only through the API server
      - The kubelet on each node
      - Your YAML files on the laptop
      - The scheduler
    why: Everything talks to the API server, and it alone reads and writes etcd. Your files are only what you sent to it.
  - q: Your company has one backend and one developer. Is Kubernetes a good idea?
    options:
      - Usually not, a server or a managed container service is simpler
      - Yes, always
      - Yes, because it is free
      - No, because it does not support Java
    why: Kubernetes solves the problems of many services and many teams. It brings its own work, such as upgrades, networking and permissions. Learn it, but use it when it pays.
---

With Compose you run containers on one machine. What if you need several machines? Then you need something that decides which container runs where, restarts it when a machine dies, and sends traffic to the right places. That is Kubernetes.

## One idea explains nearly everything

Kubernetes has a database of *wishes* and many small programs, called **controllers**, that compare the wish with reality, again and again:

```text
        ┌──────────────────────────────┐
        ▼                              │
  read the wish ──▶ look at reality ──▶ do one step to make them equal
  "3 replicas"      "2 are running"    "create 1 pod"
```

You already know this from Terraform. The difference is that Terraform compares when you run it, and Kubernetes never stops. This is why a crashed pod comes back at three in the morning without you.

It also explains a typical surprise: "I deleted the pod and it is there again!" You changed reality, not the wish.

## The parts

**Control plane**, the brain:

- **API server**: the only door. `kubectl`, the controllers and the nodes all talk to it.
- **etcd**: the database behind it.
- **Scheduler**: chooses a node for each new pod.
- **Controller manager**: runs the loops.

**Nodes**, the machines that do the work:

- **kubelet**: starts the containers that belong on this node, and checks their health.
- **Container runtime**: usually containerd. It runs the same images that you build with Docker.
- **kube-proxy**, or a replacement for it: makes Services reachable.

In a managed cluster (EKS, GKE, AKS) the provider runs the control plane, and you never see it.

## Objects

A wish is an **object**, and you write it as YAML. All objects have the same four parts:

```yaml
apiVersion: apps/v1        # which API
kind: Deployment           # which type
metadata:                  # name, namespace, labels
  name: orders-api
  namespace: orders
spec:                      # the wish
  replicas: 2
```

The cluster adds a fifth part, `status`, which is the reality.

A **namespace** is a folder for objects, for example one per team or product. **Labels** are key-value pairs, and they are how objects find each other. A Service finds its pods through labels, not through names.

## Your own cluster

[kind](https://kind.sigs.k8s.io/) runs a whole cluster inside a Docker container. Install `kind` and [`kubectl`](https://kubernetes.io/docs/tasks/tools/), then:

```bash
kind create cluster --name lab
kubectl get nodes
kubectl get pods --all-namespaces
```

```bash
kubectl explain deployment.spec.strategy   # documentation in the terminal
kubectl api-resources                      # all types
kind delete cluster --name lab             # throw it away
```

> **Watch out.** `kubectl` talks to whatever cluster is the *current context*. Check it before each dangerous command with `kubectl config current-context`. Many people show it in their shell prompt, usually after one bad day.

## Try it

1. Create the cluster and list all pods in the namespace `kube-system`. Match them to the parts above.
2. Run `kubectl create deployment web --image=nginx:stable-alpine --replicas=3`. Delete one pod and look at the list again at once.
3. Clean up with `kubectl delete deployment web`.
