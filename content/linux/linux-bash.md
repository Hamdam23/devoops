---
title: Bash scripts that fail safely
minutes: 13
summary: Four habits that separate a deploy script from an accident.
quiz:
  - q: "What does set -e do?"
    options:
      - The script stops at the first command that fails
      - The script prints every command
      - Errors are hidden
      - The script runs as root
    why: Without it, bash continues after an error. A failed cd followed by rm then runs in the wrong directory. Printing commands is set -x.
  - q: 'Why write rm -rf "$DIR/build" with quotes?'
    options:
      - Without quotes, a space in DIR splits it into two separate paths
      - Quotes make rm ask before it deletes
      - Quotes are needed for every command with a slash
      - It is only a matter of style
    why: "If DIR is \"/my files\", rm without quotes gets /my and files/build. Quote every variable, always."
  - q: A script begins with set -u and uses $VERSION, which is not set. What happens?
    options:
      - The script stops with an "unbound variable" error
      - VERSION is empty and the script goes on
      - Bash asks for a value
      - VERSION becomes 0
    why: This is what you want. An empty variable in a path or an image name is much more dangerous than a script that stops.
---

You will write small scripts all the time: in pipelines, in Dockerfiles, on servers. Bash is good for running other programs one after the other. Its defaults are bad for anything important, so learn the safe pattern once and always use it.

## The first two lines

```bash
#!/usr/bin/env bash
set -euo pipefail
```

- The first line says which program runs the script.
- `-e`: stop when a command fails.
- `-u`: stop when a variable is not set.
- `-o pipefail`: a pipe fails if *any* part of it fails, not only the last one.

Here is why. This script has a typo in the path, and without `-e` it does something terrible:

```bash
cd /opt/orders-apii   # fails, but bash goes on
rm -rf ./*            # deletes the directory you were in before
```

## Variables and arguments

```bash
image="${1:?usage: deploy.sh IMAGE}"   # first argument, or stop with this message
port="${HOST_PORT:-8080}"              # environment variable, or a default
echo "deploying ${image} on port ${port}"
```

No spaces around `=`. And quote every variable: `"$image"`, not `$image`. Without quotes, bash splits the value at spaces and replaces `*` with file names.

## Conditions, loops, functions

```bash
if [[ -f .env ]]; then
  echo "found .env"
fi

for service in orders payments users; do
  systemctl is-active --quiet "$service" || echo "$service is down"
done

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }
log "started"
```

`&&` runs the next command if the first one worked, `||` runs it if the first one failed. `$(...)` puts the output of a command into a string. `$?` is the exit code of the last command.

## Waiting for a service

This is the most useful loop in DevOps. Never use a fixed `sleep 30` and hope:

```bash
deadline=$((SECONDS + 60))
until curl --fail --silent --max-time 2 localhost:8080/actuator/health/readiness > /dev/null; do
  if ((SECONDS >= deadline)); then
    echo "not healthy after 60 seconds" >&2
    exit 1
  fi
  sleep 2
done
```

`--fail` matters: without it `curl` returns success also for a 500 answer.

## Clean up, whatever happens

```bash
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
```

`trap ... EXIT` runs when the script ends, also when it ends with an error.

## Make it safe to run twice

A good script can run again after it stopped halfway. Use `mkdir -p` instead of `mkdir`, `docker rm -f name || true` before `docker run`, and check before you create. This property is called **idempotence**, and you will meet it again in Terraform and Kubernetes.

> **Watch out.** When a script needs arrays of objects, JSON building or more than about 100 lines, use Python or Java. Bash stops being the simple option at that point.

## Try it

1. Install [ShellCheck](https://www.shellcheck.net/) and run it on a script you wrote in the past. It finds missing quotes and many other mistakes.
2. Read `labs/solutions/server/deploy.sh`. It deploys an image, waits for the health check and goes back to the old version if the check fails. Find the line that makes sure a wrong tag causes no downtime.
3. Write `check.sh`: it takes a URL and a number of seconds, and exits with 0 when the URL answers in time, otherwise with 1.
