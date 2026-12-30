#!/bin/sh
set -eu
umask 077
while true; do
  archive="/backups/peopleos-$(date -u +%Y%m%dT%H%M%SZ).dump"
  pg_dump --format=custom --no-owner --no-acl -f "$archive.partial"
  pg_restore --list "$archive.partial" >/dev/null
  mv "$archive.partial" "$archive"
  find /backups -name 'peopleos-*.dump' -mtime +6 -delete
  echo "Backup complete: $archive"
  [ "${ONCE:-}" != 1 ] || exit 0
  sleep 86400
done
