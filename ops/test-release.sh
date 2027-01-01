#!/usr/bin/env bash
# Exercise the hosted config with synthetic keys and no published ports.
set -euo pipefail
umask 077
unset RELEASE_ROOT
cd "$(dirname "$0")/.."
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
mkdir -p "$tmp/ops" "$tmp/frontend"
cp compose.yaml "$tmp/"
cp ops/{release.sh,release-config.cjs,compose.hosted.yaml,Caddyfile} "$tmp/ops/"
cd "$tmp"
for env in staging production; do
  dir=".env.$env"
  mkdir "$dir"
  admin=$(openssl rand -hex 32)
  openssl rand -hex 32 > "$dir/backup-key"
  cat > "$dir/config" <<VARS
SITE_HOST=$env.example.test
FRONTEND_ORIGINS=https://$env.example.test
JWT_SECRET=$(openssl rand -hex 32)
MFA_KEY=$(openssl rand -hex 32)
RECORD_KEYS=$(openssl rand -hex 32)
PEOPLEOS_DB_ADMIN_PASSWORD=$admin
PEOPLEOS_MIGRATION_DATABASE_URL=postgresql://peopleos_admin:$admin@db:5432/peopleos
PEOPLEOS_RUNTIME_DATABASE_URL=postgresql://peopleos_runtime:$(openssl rand -hex 32)@db:5432/peopleos
VARS
  ./ops/release.sh "$env" check abc01234
  cp "$dir/config" "$dir/original"
  reject() {
    cp "$dir/original" "$dir/config"
    printf '%s\n' "$@" >> "$dir/config"
    if ./ops/release.sh "$env" check abc01234 >/dev/null 2>&1; then
      echo "Invalid config accepted in $env" >&2
      exit 1
    fi
  }
  reject 'FRONTEND_ORIGINS=http://untrusted.test'
  reject "JWT_SECRET=$(cat "$dir/backup-key")"
  reject 'RECORD_RETENTION_DAYS=-1'
  reject 'RECORD_RETENTION_DAYS=36501'
  reject 'SMTP_URL=smtp://mail.example.org'
  reject 'SMTP_URL=smtps://mail.example.org'
  reject 'PEOPLEOS_AI_ENABLED=true'
  reject 'PEOPLEOS_AI_ENABLED=true' 'OPENAI_API_KEY=fixture' 'OPENAI_MODEL=fixture' 'PEOPLEOS_AI_MONTHLY_LIMIT=0'
  cp "$dir/original" "$dir/config"
  printf '%s\n' 'SMTP_URL=smtps://mail.example.org' 'MAIL_FROM=hr@example.org' >> "$dir/config"
  ./ops/release.sh "$env" check abc01234
done
