---
title: Deploy and roll back
minutes: 14
summary: Rolling, blue-green and canary releases, and what makes a rollback possible.
quiz:
  - q: During a rolling update, the old and the new version run at the same time. What follows from that?
    options:
      - The database and the API must work with both versions
      - Users need to log in two times
      - You need two databases
      - Nothing, users see only the new one
    why: For some minutes, both versions read and write the same tables. A migration that renames a column breaks the old version at once.
  - q: You want to try a risky change on 5% of the traffic first. Which strategy is that?
    options:
      - Canary
      - Rolling update
      - Blue-green
      - Recreate
    why: A canary gets a small share of real traffic while you compare its error rate and latency with the old version. Blue-green switches everybody at once.
  - q: Why is a deploy not finished when the new version has started?
    options:
      - You must check that it serves real requests without more errors than before
      - The old image must be deleted first
      - The pipeline needs time to cool down
      - The certificate has to be renewed
    why: Many problems show only with real traffic. Watch error rate and latency for some minutes, and go back if they get worse.
---

You have an image in a registry. How do you replace the running version without users noticing?

## Strategies

**Recreate.** Stop the old one, start the new one. Simple, with some seconds or minutes of downtime. Fine for internal tools.

**Rolling update.** Replace the copies one after the other. Start a new one, wait until it is ready, stop an old one, repeat. No downtime and hardly any extra cost. This is the default in Kubernetes.

**Blue-green.** Two complete environments. *Blue* serves users, you deploy to *green* and test it, then switch the load balancer. The way back is one switch. It costs double for a while.

**Canary.** The new version gets 5% of the traffic. If its numbers are as good as the old ones, you raise it to 25, 50, 100. You need good metrics and enough traffic to see a difference.

| | Downtime | Way back | Extra cost |
| --- | --- | --- | --- |
| Recreate | Yes | Deploy the old version | None |
| Rolling | No | Roll back, takes minutes | Small |
| Blue-green | No | Switch, takes seconds | Double |
| Canary | No | Send 0% to the new version | Small |

## What your app must do

No strategy helps if the app does not cooperate:

1. **Readiness.** It says "ready" only when it can really serve requests.
2. **Graceful shutdown.** On SIGTERM it finishes what it started.
3. **Compatibility.** The new version works with the old database schema, and the old version works with the new one. The lesson [Database changes without downtime](#prod-migrations) shows how.

## A deploy to one server

You do not need a platform for a good deploy. `labs/solutions/server/deploy.sh` does it with Docker on one machine:

```bash
docker pull "$image"                  # get it first, so that a wrong tag costs no downtime
previous="$(docker inspect --format '{{.Config.Image}}' orders-api)"
docker rm --force orders-api
start "$image"
if healthy; then exit 0; fi
docker logs --tail 20 orders-api      # show why
start "$previous"                     # and go back
exit 1
```

The exit code 1 at the end makes the pipeline red, although users have a working version again. In a workflow, it can look like this:

```yaml
  deploy:
    needs: image
    environment: production
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - name: Deploy
        env:
          SSH_KEY: ${{ secrets.DEPLOY_KEY }}
          KNOWN_HOSTS: ${{ secrets.DEPLOY_KNOWN_HOSTS }}
          IMAGE: ghcr.io/${{ github.repository }}@${{ needs.image.outputs.digest }}
        run: |
          install -m 700 -d ~/.ssh
          printf '%s\n' "$SSH_KEY" > ~/.ssh/id_ed25519
          printf '%s\n' "$KNOWN_HOSTS" > ~/.ssh/known_hosts
          chmod 600 ~/.ssh/id_ed25519
          ssh deploy@orders.example.com "bash -s -- '$IMAGE'" < scripts/deploy.sh
```

`KNOWN_HOSTS` holds the public key of your server (from `ssh-keyscan`, checked once by you). Many examples on the internet turn this check off with `StrictHostKeyChecking=no`. Then the pipeline would send your deploy to anybody who pretends to be the server.

## Going back

A rollback is a normal deploy of an older image. So it needs no special tool, and you should practise it. Go back first and search for the reason after that.

A rollback does **not** undo changes in the database. This is the reason why schema changes and code changes should be separate deploys.

> **Watch out.** "We cannot roll back, we can only fix forward" often means that nobody tried. Test your rollback on a quiet day, not in an incident.

## Try it

1. Run `labs/solutions/server/deploy.sh` with your local image. The settings are explained at the top of the file. Then deploy an image that cannot work, for example `nginx:stable-alpine`, and watch it go back.
2. While the script runs, call `/api/version` in a loop: `while true; do curl -s -m 1 localhost:8080/api/version || echo down; echo; sleep 0.5; done`. How many seconds is it down? Which strategy from above would remove that gap?
