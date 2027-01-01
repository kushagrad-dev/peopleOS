#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
out=${1:-coverage/release}
mkdir -p "$out"
npm sbom --sbom-format=cyclonedx --package-lock-only > "$out/api.cdx.json"
npm sbom --prefix frontend --sbom-format=cyclonedx --package-lock-only > "$out/web.cdx.json"
range=HEAD
if tag=$(git describe --tags --abbrev=0 HEAD^ 2>/dev/null); then range="$tag..HEAD"; fi
{
  printf '# PeopleOS %s\n\n' "$(git rev-parse --short=12 HEAD)"
  git log --no-merges --format='- %s (%h)' "$range"
  printf '\n## Included migrations\n\n'
  find prisma/migrations -name migration.sql | sort | sed 's/^/- /'
} > "$out/RELEASE.md"
(cd "$out" && shasum -a 256 api.cdx.json web.cdx.json RELEASE.md > SHA256SUMS)
