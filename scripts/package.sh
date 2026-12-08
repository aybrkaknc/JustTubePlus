#!/usr/bin/env bash
# Builds the store zips into dist/: one for Chrome and one for Firefox.
# They differ only in the manifest's background key: Chrome wants a service
# worker and warns about "scripts"; Firefox wants "scripts".
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
version="$(sed -n 's/.*"version": *"\([^"]*\)".*/\1/p' "$root/extension/manifest.json" | head -n1)"
mkdir -p "$root/dist"

build() {
  local browser="$1" drop="$2"
  local out="$root/dist/justtubeplus-$version-$browser.zip"
  local tmp
  tmp="$(mktemp -d)"
  cp -R "$root/extension/." "$tmp/"
  python3 - "$tmp/manifest.json" "$drop" <<'PY'
import json, sys
path, drop = sys.argv[1], sys.argv[2]
with open(path) as f:
    m = json.load(f)
m["background"].pop(drop, None)
with open(path, "w") as f:
    json.dump(m, f, indent=2, ensure_ascii=False)
    f.write("\n")
PY
  rm -f "$out"
  (cd "$tmp" && zip -qr -X "$out" . -x '*.DS_Store' -x 'icons/icon.svg' -x 'icons/logo.svg')
  rm -rf "$tmp"
  echo "Built $out"
}

build chrome scripts
build firefox service_worker
