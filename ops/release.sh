#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export RELEASE_ENV=${1:-}
case "$RELEASE_ENV" in staging|production) ;; *) echo 'Choose staging or production' >&2; exit 2;; esac
export RELEASE_DIR="${RELEASE_ROOT:-$PWD}/.env.$RELEASE_ENV"
export RELEASE_TAG=${3:-$(git rev-parse --short=12 HEAD)}
[[ "$RELEASE_TAG" =~ ^[0-9a-f]{7,40}$ ]] || exit 2
# Environment-specific files are the sole source of hosted secrets.
stack() {
  env -i SNAPSHOT_VERSION="$RELEASE_TAG" HOME="$HOME" PATH="$PATH" RELEASE_DIR="$RELEASE_DIR" RELEASE_ENV="$RELEASE_ENV" RELEASE_TAG="$RELEASE_TAG" \
    docker compose -p "peopleos-$RELEASE_ENV" --env-file "$RELEASE_DIR/config" -f compose.yaml -f ops/compose.hosted.yaml --profile ops "$@"
}
config() { stack config --format json | node ops/release-config.cjs "$@"; }
image_ids() {
  for app in api web migrate; do
    docker image inspect --format '{{.Id}}' "peopleos-$RELEASE_ENV-$app:$RELEASE_TAG"
  done
}
config
case "${2:-check}" in
  check) exit 0;;
  build)
    test "$RELEASE_TAG" = "$(git rev-parse --short=12 HEAD)"
    git diff --quiet HEAD
    npm run security:check
    stack build api migrate web
    for service in web api; do
      ./ops/check-image.sh "peopleos-$RELEASE_ENV-$service:$RELEASE_TAG" "$RELEASE_DIR/reports/$RELEASE_TAG/$service"
    done
    image_ids > "$RELEASE_DIR/checked-$RELEASE_TAG"
    exit 0;;
  deploy|rollback) ;;
  *) exit 2;;
esac
image_ids | cmp - "$RELEASE_DIR/checked-$RELEASE_TAG"
test "${APPROVED_RELEASE:-}" = "$RELEASE_ENV-$RELEASE_TAG" || { echo 'Set APPROVED_RELEASE to the reviewed environment-tag pair' >&2; exit 2; }
mkdir -p "$RELEASE_DIR/snapshots"
stack up -d --wait db
if stack exec -T db psql -U peopleos_admin -d peopleos -Atc "SELECT to_regclass('public._prisma_migrations') IS NOT NULL" | grep -qx t; then
  stack run --rm --no-deps -T backup save
fi
if [ "$2" = deploy ]; then
  stack run --pull never --rm migrate
  {
    echo 'BEGIN;'
    echo "SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='peopleos_runtime') AS new_role \gset"
    printf '%s\n' '\if :new_role'
    grep '^CREATE ROLE' ops/create-runtime-role.sql
    printf '%s\n' '\endif'
    grep -v '^CREATE ROLE' ops/create-runtime-role.sql
    config --role
    echo 'COMMIT;'
  } | stack exec -T db psql -X -v ON_ERROR_STOP=1 -U peopleos_admin -d peopleos
else
  # Never reverse migrations or overwrite data during an application rollback.
  test "${SCHEMA_COMPATIBLE:-}" = yes
fi
stack up -d --no-build --wait --wait-timeout 300 scanner api web backup edge
stack exec -T backup bash /snapshot.sh save
host=$(stack config --format json | node -p 'JSON.parse(require("fs").readFileSync(0,"utf8")).services.edge.environment.SITE_HOST')
curl -fsS --retry 12 --retry-all-errors --retry-max-time 120 "https://$host/api/health/database"
printf '%s\n' "$RELEASE_TAG" >>"$RELEASE_DIR/releases"
