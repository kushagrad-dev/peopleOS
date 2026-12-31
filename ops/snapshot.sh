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
  echo "Verified encrypted snapshot $(basename "$target")"
}
case "${1:-schedule}" in
  save) save ;;
  read)
    latest=$(find /snapshots -type f -name 'peopleos-*.dump.gpg' | sort | tail -1)
    test -n "$latest"
    crypt --decrypt "$latest" ;;
  schedule)
    while true; do save; sleep 86400; done ;;
  *) exit 2 ;;
esac
