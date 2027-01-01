#!/usr/bin/env bash
# Run inside the postgres:16 image. The encrypted output is a SQL stream.
set -euo pipefail
umask 077
export GNUPGHOME=$(mktemp -d)
target="/snapshots/render-$(date -u +%Y%m%dT%H%M%SZ).sql.gpg"
crypt() {
  gpg --batch --quiet --no-symkey-cache --pinentry-mode loopback --passphrase-file /run/secrets/backup-key "$@"
}
schema() {
  pg_dump --no-owner --no-acl --schema-only --section="$1" --schema=public |
    sed -e '/^CREATE SCHEMA public;$/d' -e '/^COMMENT ON SCHEMA public IS/d'
}
rows() {
  # FORCE RLS also applies to the table owner. Limit export reads to the
  # owner's private transaction. No policy changes are ever committed.
  psql -XqAt -v ON_ERROR_STOP=1 <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL lock_timeout='3s';
SET LOCAL statement_timeout='45s';
SET LOCAL search_path=pg_catalog;
SET LOCAL TIME ZONE 'UTC';
DO $$
DECLARE t record;
BEGIN
 IF EXISTS (SELECT FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind IN ('S','p'))
 THEN RAISE EXCEPTION 'Unsupported sequences or partitions'; END IF;
 FOR t IN SELECT relname,relowner,relrowsecurity FROM pg_class
   WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname
 LOOP
   IF t.relowner <> current_user::regrole THEN RAISE EXCEPTION 'Expected dedicated owner'; END IF;
   IF t.relrowsecurity THEN
     EXECUTE format('CREATE POLICY peopleos_export_read ON public.%I FOR SELECT TO %I USING (true)',t.relname,current_user);
   END IF;
 END LOOP;
END $$;
SELECT format($query$
  SELECT format('INSERT INTO public.%%I SELECT * FROM json_populate_record(NULL::public.%%I, %%L::json);', %L, %L, row_to_json(r)::text)
  FROM public.%I r
$query$,relname,relname,relname)
FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' ORDER BY relname
\gexec
ROLLBACK;
SQL
}
{ schema pre-data; rows; schema post-data; } |
  crypt --symmetric --cipher-algo AES256 --output "$target.tmp"
crypt --decrypt "$target.tmp" >/dev/null
mv "$target.tmp" "$target"
echo "Verified encrypted SQL archive $(basename "$target")"
