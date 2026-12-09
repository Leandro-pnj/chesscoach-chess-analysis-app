#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ios_root="$(cd "$script_dir/.." && pwd)"
web_root="$(cd "$ios_root/.." && pwd)"

cd "$web_root"

if [[ ! -d node_modules ]]; then
  if [[ -f package-lock.json ]]; then
    npm ci
  else
    npm install
  fi
fi

npm run build

destination="$ios_root/ChessCoach/Web"
rm -rf "$destination"
mkdir -p "$destination"
cp -R "$web_root/dist/." "$destination/"

# ONNX Runtime uses explicit `/vision/ort/...` URLs (lib/vision/fenshot.ts).
# Vite also emits an unused 12 MB copy because of ORT's `new URL(..., import.meta.url)`.
find "$destination/assets" -maxdepth 1 -name 'ort-wasm-*.wasm' -delete 2>/dev/null || true

echo "Bundle web copié vers $destination ($(du -sh "$destination" | cut -f1))."
echo "Ouvrez ios/ChessCoach.xcodeproj (ou générez-le avec xcodegen) puis compilez sur un iPhone."
