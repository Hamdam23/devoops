---
title: Services and the way in
minutes: 14
summary: A stable name for changing pods, and how traffic from the internet reaches them.
quiz:
  - q: A Service has no endpoints. What is the most likely reason?
    options:
      - Its selector does not match the labels of the pods, or no pod is ready
      - The cluster has no internet connection
      - The Service needs more memory
      - DNS is turned off
    why: "Compare the output of kubectl describe service with kubectl get pods --show-labels. A pod that is not ready also leaves the list."
  - q: Which address does the API use for the Service "postgres" in the same namespace?
    options:
      - postgres
      - localhost
      - The IP address of the pod
      - postgres.com
    why: Inside a namespace the name is enough. From another namespace, use postgres.orders.
  - q: You start a new cluster in 2026 and need HTTP routing from outside. What do you choose?
    options:
      - A controller that supports the Gateway API
      - The ingress-nginx controller, because most tutorials use it
      - A NodePort for each service
      - kubectl port-forward
    why: The community project ingress-nginx was retired in March 2026 and gets no security fixes any more. The Gateway API is the successor of Ingress and has several well-kept implementations.
---

Pods come and go, and each new one has a new address. Something in front of them has to stay the same.

## Service

```yaml
apiVersion: v1
kind: Service
metadata:
  name: orders-api
spec:
  selector:
    app: orders-api       # all ready pods with this label
  ports:
    - name: http
      port: 80            # port of the Service
      targetPort: http    # port of the container, here by its name
```

The Service gets a fixed address and a DNS name. Behind it, Kubernetes keeps a list of all pods that match the selector **and are ready**. This list is called EndpointSlice.

```bash
kubectl get endpointslices -l kubernetes.io/service-name=orders-api
```

If a Service does not work, look at this list first. An empty list means a wrong selector or pods that are not ready. If the list is fine, the problem is somewhere else.

The names:

- `orders-api` works inside the same namespace.
- `orders-api.orders` works from other namespaces.
- `orders-api.orders.svc.cluster.local` is the full name.

## Types

| Type | Reachable from | Use |
| --- | --- | --- |
| `ClusterIP` (default) | Inside the cluster | Nearly always |
| `NodePort` | A high port on each node | Tests, own load balancer |
| `LoadBalancer` | Outside, through a load balancer of the cloud | The entry of the cluster |

A `LoadBalancer` for every service is expensive, because each one is billed. So you use one entry and route from there by host and path.

## From the outside: Gateway API

For many years this was done with an object called **Ingress**, usually together with the controller *ingress-nginx*. You will still find both in most companies and tutorials. But ingress-nginx was retired in March 2026, and new development goes into the **Gateway API**. It splits the job between two roles:

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: Gateway               # the platform team: which ports, which certificates
metadata:
  name: public
spec:
  gatewayClassName: eg
  listeners:
    - name: http
      protocol: HTTP
      port: 80
---
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute             # you: which requests go to which service
metadata:
  name: orders-api
spec:
  parentRefs:
    - name: public
  hostnames: ["orders.example.com"]
  rules:
    - matches:
        - path: { type: PathPrefix, value: /api }
      backendRefs:
        - name: orders-api
          port: 80
```

These objects do nothing by themselves. A controller has to be installed that reads them, for example Envoy Gateway, Istio, Cilium or the one of your cloud. `gatewayClassName` chooses it.

## For debugging: port-forward

```bash
kubectl port-forward service/orders-api 8080:80
```

Now `localhost:8080` leads to one pod of the Service. It goes through the API server and is meant for people, not for users.

## Who may talk to whom

By default every pod can reach every other pod, also in other namespaces. A **NetworkPolicy** limits that, for example "only orders-api may connect to postgres". It works only if the network plugin of the cluster supports it.

> **Watch out.** For a moment during a deploy, a pod can get requests although it is already stopping, because the news travels slowly through the cluster. The `preStop` sleep of 5 seconds in the lab's deployment covers this gap.

## Try it

1. Use port-forward and create an order. Then start a pod inside the cluster and call the service by name: `kubectl run tmp --rm -it --image=alpine --restart=Never -- wget -qO- http://orders-api/api/version`. Repeat it a few times and look at `host`.
2. Solve the drill [Service without endpoints](#drill-no-endpoints).
