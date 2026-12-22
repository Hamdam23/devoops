---
title: Configuration and secrets
minutes: 12
summary: One image, different settings. And why a Secret object is not really secret.
quiz:
  - q: How is the value in a Kubernetes Secret protected in the YAML?
    options:
      - It is only encoded with base64, everybody can read it
      - It is encrypted with the password of the cluster
      - It is hashed
      - It is replaced by stars
    why: "Base64 is a way of writing bytes as text, not encryption: echo b3JkZXJz | base64 -d. So a Secret in Git is a password in Git."
  - q: You changed a ConfigMap. The pods read it as environment variables. What happens in the running pods?
    options:
      - Nothing, until the pods are restarted
      - They see the new value at once
      - They crash
      - Kubernetes restarts them by itself
    why: Environment variables are set when the process starts. Use kubectl rollout restart, or let Kustomize or Helm put a hash into the name or an annotation, so that a change creates new pods.
  - q: Why is a setting called "ENVIRONMENT=prod" with many if-statements in the code a bad idea?
    options:
      - The code now knows about places, and each new environment needs a code change
      - Kubernetes does not allow this name
      - Environment variables are too slow
      - It is not possible in Java
    why: Pass the setting itself, such as MAIL_ENABLED=false. Then a new environment is only a new list of values.
---

The same image runs in staging and in production. The difference comes from outside, through two types of objects.

## ConfigMap

```yaml
apiVersion: v1
kind: ConfigMap
metadata:
  name: orders-api
data:
  DB_URL: jdbc:postgresql://postgres:5432/orders
  DB_USER: orders
```

In the Deployment you take all values as environment variables:

```yaml
          envFrom:
            - configMapRef:
                name: orders-api
```

A ConfigMap can also be mounted as files, which is good for a complete `nginx.conf` or `logback.xml`.

## Secret

```yaml
          env:
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: orders-db
                  key: password
```

A Secret looks like a ConfigMap, and the name promises more than it does. The value is **base64**, not encrypted:

```bash
kubectl get secret orders-db -o jsonpath='{.data.password}' | base64 -d
```

Everybody who may read secrets in the namespace can do this. And everybody who may *create pods* there can read them too, by mounting them. What a Secret gives you is a separate type, so that you can give separate permissions for it, and the option to encrypt it in etcd.

## How secrets get into the cluster

Not through Git as plain text. Common ways:

- **External Secrets Operator** or the **Secrets Store CSI driver**: the real value is in AWS Secrets Manager or Vault, and the cluster fetches it. In Git there is only a reference. This is the usual choice.
- **SOPS** or **Sealed Secrets**: the value is in Git, but encrypted, and only the cluster can decrypt it.
- For a lab: `kubectl create secret generic orders-db --from-literal=password=...`

Even better is no password at all. In EKS a pod can take an IAM role, and RDS accepts a login with IAM.

## Changes and restarts

Environment variables are read at the start, so a new value needs new pods:

```bash
kubectl rollout restart deployment/orders-api
```

It is easy to forget. Kustomize has a nice solution: `configMapGenerator` adds a hash of the content to the name, for example `orders-api-7d9f`. New content gives a new name, the Deployment changes, and the rollout starts by itself. You also get the old configuration back when you roll back.

## Who may do what in the cluster

Kubernetes has its own permission system, called **RBAC**. A *Role* lists what is allowed ("read pods and logs in namespace orders"), and a *RoleBinding* gives it to a person, a group or a *ServiceAccount*, which is the identity of a pod. Test it:

```bash
kubectl auth can-i get secrets
kubectl auth can-i delete deployments --namespace orders
```

> **Watch out.** Never print the whole environment in a log, and check which Actuator endpoints are open. `/actuator/env` hides values by default, but this can be switched off, and then every secret is one request away.

## Try it

1. Read the password of the lab with the command above.
2. Change `DB_USER` in the ConfigMap to a wrong name and apply it. Do the pods notice? Restart the rollout and watch what happens to the old pods. Then repair it.
