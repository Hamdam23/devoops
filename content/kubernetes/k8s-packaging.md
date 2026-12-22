---
title: Kustomize, Helm and GitOps
minutes: 13
summary: Manage the YAML of several environments, and let the cluster pull its state from Git.
quiz:
  - q: What is the main difference between Kustomize and Helm?
    options:
      - Kustomize changes plain YAML with patches, Helm fills in templates
      - Helm works only in the cloud
      - Kustomize is only for databases
      - Kustomize costs money
    why: With Kustomize, the base is valid YAML that you can apply. Helm is stronger for software that you give to others, because it has versions, parameters and dependencies.
  - q: In GitOps, how does a new version get into the cluster?
    options:
      - The new tag is committed to Git, and a tool in the cluster applies it
      - The pipeline runs kubectl with admin rights
      - A developer runs kubectl apply
      - The cluster always uses latest
    why: The cluster pulls. The pipeline needs no access to the cluster, and the history of Git is the history of your deploys.
  - q: How do you roll back with GitOps?
    options:
      - git revert
      - kubectl rollout undo
      - Delete the cluster
      - It is not possible
    why: The old state comes back as a new commit. If you only use rollout undo, the tool sees a difference to Git and brings the bad version back.
---

You have six YAML files. Now you need them for staging and production, with other replicas, other addresses, other tags. Copies are not an answer, as you know from Terraform.

## Kustomize: a base and changes to it

It is part of `kubectl`:

```text
k8s/
├── base/                 deployment.yaml  service.yaml  kustomization.yaml
└── overlays/
    ├── staging/          kustomization.yaml
    └── production/       kustomization.yaml  replicas.yaml
```

```yaml
# overlays/production/kustomization.yaml
resources:
  - ../../base
namespace: orders
images:
  - name: orders-api
    newName: ghcr.io/you/orders-api
    newTag: 3f9c2ab
patches:
  - path: replicas.yaml
configMapGenerator:
  - name: orders-api
    literals:
      - DB_URL=jdbc:postgresql://orders-prod.internal:5432/orders
```

```bash
kubectl kustomize overlays/production      # show the result
kubectl diff -k overlays/production        # compare it with the cluster
kubectl apply -k overlays/production
```

`kubectl diff` is the `terraform plan` of Kubernetes. Use it.

## Helm: packages with parameters

Helm is the way to install software that others wrote: Prometheus, cert-manager, a gateway. A package is called a **chart**, and an installed one is a **release**.

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack \
  --namespace monitoring --create-namespace --version VERSION --values values.yaml
helm list --all-namespaces
helm rollback monitoring 1
```

Always write the version, and keep `values.yaml` in Git. Before an upgrade, look at what changes with `helm template` and a diff.

You can write a chart for your own services too, with templates such as `{{ .Values.replicas }}`. That pays off if you have twenty services that look the same. For two services, Kustomize is easier to read.

## GitOps: the cluster pulls

Up to now somebody or something runs `kubectl apply` from the outside. In GitOps a tool *inside* the cluster, usually **Argo CD** or **Flux**, watches a Git repository and applies it:

```text
pipeline: test ─▶ image ─▶ commit "tag: 3f9c2ab" ─▶ config repository
                                                         ▲
                                    Argo CD in cluster ──┘ compares every few minutes
```

What you gain:

- Git shows what runs, who changed it and when.
- The pipeline does not need the keys to the cluster.
- Manual changes are found and set back.
- If a cluster is lost, a new one builds itself from the repository.

It is again the same loop: wish, reality, adjust. This time the wish is in Git.

> **Watch out.** Many teams put the configuration into its own repository. If it is in the repository of the app, the pipeline commits to the repository that starts the pipeline, and you can build an endless loop.

## Try it

1. Split `labs/solutions/k8s` into a base and two overlays. Staging gets one replica, production three. Compare them with `kubectl kustomize`.
2. Install Argo CD in your kind cluster with its [getting started guide](https://argo-cd.readthedocs.io/en/stable/getting_started/), and let it watch your own repository. Then delete the Deployment by hand and see who wins.
