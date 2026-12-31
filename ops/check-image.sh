#!/usr/bin/env bash
set -euo pipefail
image=${1:?Local image required}
report=${2:?Report path required}
mkdir -p "$report"
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
docker save -o "$tmp/image.tar" "$image"
docker run --rm -v peopleos-trivy:/root/.cache/ -v "$tmp:/images:ro" \
  aquasec/trivy@sha256:a22415a38938a56c379387a8163fcb0ce38b10ace73e593475d3658d578b2436 \
  image --input /images/image.tar --no-progress --scanners vuln --exit-code 1 \
  --severity CRITICAL,HIGH --ignore-unfixed --format json >"$report/image.json"
