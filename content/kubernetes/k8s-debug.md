---
title: Debugging in the cluster
minutes: 13
summary: Four commands in a fixed order, and what each pod status tells you.
quiz:
  - q: A pod is in CrashLoopBackOff, and kubectl logs shows only a few startup lines. What do you try?
    options:
      - kubectl logs --previous
      - kubectl delete namespace
      - Wait for an hour
      - kubectl get services
    why: The current container has just started. The interesting lines are in the run before, and --previous shows them.
  - q: A pod has been Pending for ten minutes. Where is the reason?
    options:
      - In the events of kubectl describe pod
      - In the application log
      - In the Dockerfile
      - In the Service
    why: Pending means that it was not placed on a node yet, so there is no container and no log. The scheduler writes the reason into the events, for example "Insufficient memory".
  - q: "CreateContainerConfigError usually means…"
    options:
      - a ConfigMap or Secret that the pod needs does not exist
      - the image does not exist
      - the app has a bug
      - the node is full
    why: Kubernetes cannot even build the environment of the container. describe shows the missing name.
---

Under stress people try things at random. Do not. Use the same four steps every time, and you find most problems in five minutes.

## The four steps

```bash
kubectl get pods                       # 1. what is the status?
kubectl describe pod POD               # 2. what does Kubernetes say? Read the events at the end
kubectl logs POD --previous            # 3. what did the app say before it died?
kubectl get events --sort-by=.lastTimestamp   # 4. what else happened around that time?
```

`describe` is for problems *around* the container: image, scheduling, probes, volumes. `logs` is for problems *inside* it.

## What the status tells you

| Status | Meaning | Look at |
| --- | --- | --- |
| `Pending` | No node was found | `describe`: not enough CPU or memory, or a volume is missing |
| `ImagePullBackOff`, `ErrImagePull` | The image cannot be loaded | `describe`: wrong tag, private registry without credentials |
| `CreateContainerConfigError` | ConfigMap or Secret is missing | `describe` shows the name |
| `CrashLoopBackOff` | The container starts and ends again and again | `logs --previous` |
| `OOMKilled` | Over the memory limit | Raise the limit or lower the heap |
| `Running`, but `0/1` ready | The readiness probe fails | `describe` for the probe, then `logs` |
| `Terminating` for a long time | The app does not react to SIGTERM | Graceful shutdown, process 1 |

`BackOff` means that Kubernetes waits longer before each new try, up to five minutes. After you fixed something, delete the pod if you do not want to wait.

## Looking inside

```bash
kubectl exec -it POD -- sh             # a shell, if the image has one
kubectl exec POD -- env                # which variables arrived? (secrets too, be careful)
kubectl port-forward POD 8080:8080     # call it directly, without the Service
kubectl top pods                       # CPU and memory now
```

Your production image should have no `curl`, and maybe not even a shell. For this there is a debug container, which joins a running pod:

```bash
kubectl debug -it POD --image=busybox --target=api
```

It shares the network and sees the processes of the container `api`. Your image stays small.

For a Java problem, a thread dump is often the fastest answer: `kubectl exec POD -- kill -3 1` prints it to the log of the pod. The app continues to run.

## When the pod is fine but the request fails

Go from the inside to the outside, and stop at the first thing that does not work:

1. Pod: `kubectl port-forward POD 8080:8080`, then `curl localhost:8080/api/version`.
2. Service: is there an address in `kubectl get endpointslices`?
3. From another pod: `wget -qO- http://orders-api/api/version`.
4. Route: `kubectl describe httproute orders-api`. Is it accepted by the gateway?
5. DNS and certificate from outside: `curl -v https://orders.example.com`.

Step 1 works and step 2 is empty? Selector or readiness. Step 3 works and step 5 does not? Then it is the entry of the cluster, not your app.

> **Watch out.** Do not repair production with `kubectl edit`. If you must, write down what you did and put it into Git at once. Otherwise the next deploy brings the problem back.

## Try it

1. In your lab, break things on purpose and look at the status: a tag that does not exist, a ConfigMap name with a typo, a memory limit of `64Mi`, a readiness path that returns 404.
2. For each, write down which of the four steps showed the reason. After five of them you will not need the table any more.
