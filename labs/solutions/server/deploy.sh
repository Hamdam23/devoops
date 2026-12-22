#!/usr/bin/env bash
# Deploy one version of orders-api on a single Docker host, and roll back if it does not get healthy.
#
#   ./deploy.sh ghcr.io/you/orders-api:3f9c2ab
#
# Settings come from the environment:
#   ENV_FILE      file with DB_URL, DB_USER, DB_PASSWORD   (default /etc/orders-api/env)
#   DOCKER_NET    Docker network to join                   (default bridge)
#   HOST_PORT     port on this server                      (default 8080)
#   WAIT_SECONDS  how long to wait for a healthy answer    (default 60)
set -euo pipefail

image="${1:?usage: deploy.sh IMAGE}"
env_file="${ENV_FILE:-/etc/orders-api/env}"
network="${DOCKER_NET:-bridge}"
port="${HOST_PORT:-8080}"
wait_seconds="${WAIT_SECONDS:-60}"
name="orders-api"

log() { printf '%s %s\n' "$(date -u +%FT%TZ)" "$*"; }

start() {
  docker run --detach --name "$name" \
    --env-file "$env_file" \
    --env "APP_VERSION=${1##*:}" \
    --network "$network" \
    --publish "127.0.0.1:${port}:8080" \
    --memory 512m \
    --restart unless-stopped \
    "$1" >/dev/null
}

healthy() {
  local deadline=$((SECONDS + wait_seconds))
  while ((SECONDS < deadline)); do
    if curl --fail --silent --max-time 2 "http://127.0.0.1:${port}/actuator/health/readiness" >/dev/null; then
      return 0
    fi
    sleep 2
  done
  return 1
}

# Pull (or find) the new image before we stop the old one, so a typo in the tag costs no downtime.
docker image inspect "$image" >/dev/null 2>&1 || docker pull --quiet "$image"

previous="$(docker inspect --format '{{.Config.Image}}' "$name" 2>/dev/null || true)"
log "current: ${previous:-none}, new: $image"

docker rm --force "$name" >/dev/null 2>&1 || true
start "$image"

if healthy; then
  log "deployed $image"
  exit 0
fi

log "ERROR: $image is not healthy after ${wait_seconds}s. Last log lines:"
docker logs --tail 20 "$name" >&2 || true
docker rm --force "$name" >/dev/null

if [[ -n "$previous" ]]; then
  log "rolling back to $previous"
  start "$previous"
  if healthy; then
    log "rollback finished"
  else
    log "ERROR: the old version is not healthy either"
  fi
fi
exit 1
