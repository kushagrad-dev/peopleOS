#!/usr/bin/env bash
# Runs in the local Postgres image. The passphrase lives outside the backup directory.
set -euo pipefail
umask 077
export GNUPGHOME=/tmp/peopleos-gnupg
mkdir -p "$GNUPGHOME"
crypt() {
  gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file /run/secrets/backup-key "$@"
}
save() {
  local target
  target="/snapshots/peopleos-$(date -u +%Y%m%dT%H%M%S)-$$.dump.gpg"
  pg_dump -Fc --no-owner --no-acl | crypt --symmetric --cipher-algo AES256 --output "$target.tmp"
  crypt --decrypt "$target.tmp" | pg_restore --list >/dev/null
  mv "$target.tmp" "$target"
  find /snapshots -type f -name 'peopleos-*.dump.gpg' -mtime +13 -delete
  if [ -d /jobs ]; then touch /jobs/backup-ok; fi
  echo "Verified encrypted snapshot $(basename "$target")"
}
case "${1:-schedule}" in
  save) save ;;
  read)
    latest=$(find /snapshots -type f -name 'peopleos-*.dump.gpg' | sort | tail -1)
    test -n "$latest"
    crypt --decrypt "$latest" ;;
  schedule)
    # Share only workspace IDs with opted-in jobs. The API keeps its restricted role.
    next=0
    while true; do
      if psql -XAt -v ON_ERROR_STOP=1 -c 'SELECT "tenantId" FROM "User" WHERE "emailNotices" UNION SELECT "tenantId" FROM "Employee" WHERE "monthlyCredit" > 0 UNION SELECT "tenantId" FROM "LeaveNotification" WHERE "mailDue" IS NOT NULL AND "mailAttempts" < 5' >/jobs/workspaces.tmp; then
        chmod 444 /jobs/workspaces.tmp
        mv /jobs/workspaces.tmp /jobs/workspaces
        if psql -XAt -v ON_ERROR_STOP=1 -c 'SELECT pg_database_size(current_database())' >/jobs/database-bytes.tmp; then
          chmod 444 /jobs/database-bytes.tmp
          mv /jobs/database-bytes.tmp /jobs/database-bytes
        fi
      else
        echo 'Job index refresh failed' >&2
      fi
      if (( $(date +%s) >= next )); then
        save
        next=$(( $(date +%s) + 86400 ))
      fi
      sleep 900
    done ;;
  *) exit 2 ;;
esac
