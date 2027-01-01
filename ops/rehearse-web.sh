#!/usr/bin/env bash
# Compare startup and rollback in disposable web containers without any published ports.
set -euo pipefail
old=$(docker inspect --format '{{.Image}}' peopleos-release-web-1)
candidate=$(docker image inspect --format '{{.Id}}' peopleos-release-web)
if [[ "$old" == "$candidate" ]]; then echo 'Build the candidate before upgrading the running release.' >&2; exit 2; fi
cid=''
cleanup(){ if [[ -n "$cid" ]]; then docker rm -f "$cid" >/dev/null; fi; }
assets=$(mktemp -d)
trap 'cleanup; rm -rf "$assets"' EXIT
# Docker may retire the old image tag while its container still serves the prior bundle.
docker cp peopleos-release-web-1:/usr/share/nginx/html/. "$assets/"
chmod 755 "$assets"
for image in "$old" "$candidate" "$old"; do
  args=(--rm -d --network none --add-host api:127.0.0.1)
  if [[ "$image" == "$old" ]]; then
    args+=(-v "$assets:/usr/share/nginx/html:ro")
  fi
  cid=$(docker run "${args[@]}" "$candidate")
  for attempt in {1..15}; do
    if docker exec "$cid" wget -qO /dev/null http://127.0.0.1/; then break; fi
    sleep 1
  done
  digest=$(docker exec "$cid" wget -qO - http://127.0.0.1/ | shasum -a 256)
  if [[ "$image" == "$old" ]]; then
    [[ "$digest" == "${baseline:-$digest}" ]]
    baseline=$digest
  else
    [[ "$digest" != "$baseline" ]]
  fi
  cleanup
  cid=''
done
echo "Restored prior frontend digest in isolation"
