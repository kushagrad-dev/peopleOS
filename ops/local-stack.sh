#!/bin/sh
# Local-only release on a dedicated Compose project and database volume.
set -eu
cd "$(dirname "$0")/.."
umask 077
dir=.env.local-stack
mkdir -p "$dir"
if [ ! -f "$dir/config" ]; then
  if docker volume inspect peopleos-release_database >/dev/null 2>&1; then
    echo "Existing database detected. Restore .env.local-stack/config first." >&2
    exit 1
  fi
  admin=$(openssl rand -hex 32)
  runtime=$(openssl rand -hex 32)
  cat > "$dir/config" <<VARS
PEOPLEOS_DB_ADMIN_PASSWORD=$admin
PEOPLEOS_MIGRATION_DATABASE_URL=postgresql://peopleos_admin:$admin@db:5432/peopleos
PEOPLEOS_RUNTIME_DATABASE_URL=postgresql://peopleos_runtime:$runtime@db:5432/peopleos
JWT_SECRET=$(openssl rand -hex 32)
MFA_KEY=$(openssl rand -hex 32)
FRONTEND_ORIGINS=https://localhost:8443
VARS
fi
if ! grep -q '^RECORD_KEYS=' "$dir/config"; then
  printf '\nRECORD_KEYS=%s\n' "$(openssl rand -hex 32)" >> "$dir/config"
fi
if ! grep -q '^GRAFANA_ADMIN_PASSWORD=' "$dir/config"; then
  printf '\nGRAFANA_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> "$dir/config"
fi
unset GRAFANA_ADMIN_PASSWORD
unset RECORD_KEYS RECORD_RETENTION_DAYS CLAMD_HOST
# Never let a development or hosted connection string override this stack.
unset STRIPE_SECRET_KEY STRIPE_WEBHOOK_SECRET STRIPE_RETURN_ORIGIN STRIPE_GROWTH_PRICE STRIPE_SCALE_PRICE STRIPE_TRIAL_DAYS OPENAI_API_KEY OPENAI_MODEL PEOPLEOS_AI_ENABLED SMTP_URL MAIL_FROM PEOPLEOS_DB_ADMIN_PASSWORD PEOPLEOS_MIGRATION_DATABASE_URL PEOPLEOS_RUNTIME_DATABASE_URL JWT_SECRET MFA_KEY FRONTEND_ORIGINS
export SNAPSHOT_VERSION=$(openssl dgst -sha256 ops/snapshot.sh | awk '{print $NF}')
stack() {
  docker compose --env-file "$dir/config" -p peopleos-release -f compose.yaml -f ops/compose.local.yaml "$@"
}
mkdir -p "$dir/snapshots"
if [ ! -s "$dir/backup-key" ]; then
  if [ -n "$(ls -A "$dir/snapshots")" ]; then
    echo 'Restore the missing backup key first.' >&2
    exit 1
  fi
  openssl rand -hex 32 > "$dir/backup-key"
fi
case "${1:-up}" in
  backup) stack run --rm --no-deps -T backup save; exit ;;
  down|ps|stop|start) stack "$1"; exit ;;
  up) ;;
  *) echo 'Expected up, down, ps, stop or start' >&2; exit 2 ;;
esac
if ! openssl x509 -in "$dir/local.crt" -checkend 86400 -noout >/dev/null 2>&1 || [ ! -s "$dir/local.key" ]; then
  cat > "$dir/cert.conf" <<'CERT'
[req]
prompt=no
distinguished_name=owner
x509_extensions=local
[owner]
CN=localhost
[local]
subjectAltName=DNS:localhost,IP:127.0.0.1
basicConstraints=critical,CA:FALSE
extendedKeyUsage=serverAuth
CERT
  openssl req -x509 -newkey rsa:2048 -nodes -days 90 -config "$dir/cert.conf" -keyout "$dir/local.key" -out "$dir/local.crt"
fi
sed 's/listen 80;/listen 443 ssl; ssl_certificate \/etc\/nginx\/local.crt; ssl_certificate_key \/etc\/nginx\/local.key;/' frontend/nginx.conf > "$dir/nginx.conf"
stack up -d --wait db
stack --profile ops build migrate api web
if stack exec -T db psql -U peopleos_admin -d peopleos -Atc "SELECT to_regclass('public._prisma_migrations') IS NOT NULL" | grep -qx t; then
  stack run --rm --no-deps -T backup save
fi
stack --profile ops run --rm migrate
runtime=$(sed -n 's|^PEOPLEOS_RUNTIME_DATABASE_URL=postgresql://peopleos_runtime:\([0-9a-f]*\)@db:5432/peopleos$|\1|p' "$dir/config")
[ "${#runtime}" = 64 ] || exit 1
{
  echo 'BEGIN;'
  echo "SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='peopleos_runtime') AS create_role \gset"
  printf '%s\n' '\if :create_role'
  grep '^CREATE ROLE' ops/create-runtime-role.sql
  printf '%s\n' '\endif'
  grep -v '^CREATE ROLE' ops/create-runtime-role.sql
  printf "\nALTER ROLE peopleos_runtime PASSWORD '%s';\nCOMMIT;\n" "$runtime"
} | stack exec -T db psql -X -v ON_ERROR_STOP=1 -U peopleos_admin -d peopleos
stack up -d --wait --wait-timeout 240 api web backup scanner prometheus grafana
stack exec -T backup bash /snapshot.sh save
if [ ! -e "$dir/audit.json" ] && [ ! -e "$dir/audit-initialized" ]; then
  node ops/audit-check.cjs --initialize
  touch "$dir/audit-initialized"
else
  node ops/audit-check.cjs
fi
curl --silent --show-error --fail --retry 8 --retry-connrefused --cacert "$dir/local.crt" https://localhost:8443/api/health/database
printf '\nPeopleOS is running at https://localhost:8443\n'
