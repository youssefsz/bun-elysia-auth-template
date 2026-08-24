#!/usr/bin/env bash
set -euo pipefail

project_name="${COMPOSE_PROJECT_NAME:-mobile-backend-starter}"
max_attempts=60

if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  compose=(docker-compose)
else
  echo "Docker Compose is required." >&2
  exit 1
fi

running() { docker ps --format '{{.Names}}' | grep -Fxq "${project_name}-$1"; }
if running blue; then target=green; current=blue; elif running green; then target=blue; current=green; else target=blue; current=""; fi

"${compose[@]}" build "${target}"
"${compose[@]}" run --rm "${target}" bun run db:migrate
"${compose[@]}" up -d "${target}"

for ((attempt=1; attempt<=max_attempts; attempt++)); do
  health="$(docker inspect --format='{{.State.Health.Status}}' "${project_name}-${target}" 2>/dev/null || true)"
  if [[ "${health}" == healthy ]]; then break; fi
  if [[ "${health}" == unhealthy || "${attempt}" == "${max_attempts}" ]]; then
    docker logs --tail 50 "${project_name}-${target}" || true
    "${compose[@]}" stop "${target}" || true
    exit 1
  fi
  sleep 2
done

if [[ -n "${current}" ]] && running "${current}"; then "${compose[@]}" stop "${current}"; fi
echo "Deployment complete: ${target} is active."
