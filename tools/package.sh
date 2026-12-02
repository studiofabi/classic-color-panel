#!/bin/sh
# Builds dist/<id>_premierepro.ccx (a zip with manifest.json at its root).
#   tools/package.sh          release build (no probe)
#   tools/package.sh dev      dev build (adds the read-only probe; no extra permissions)
set -e
cd "$(dirname "$0")/.."
MODE="${1:-release}"
STAGE="dist/stage-$MODE"
rm -rf "$STAGE" && mkdir -p "$STAGE"
cp -R styles.css src icons "$STAGE/"
if [ "$MODE" = "dev" ]; then
  cp index.html manifest.json "$STAGE/"
else
  rm -f "$STAGE/src/probe.js"
  sed '/src\/probe.js/d' index.html > "$STAGE/index.html"
  cp manifest.json "$STAGE/manifest.json"
fi
ID=$(python3 -c "import json;print(json.load(open('manifest.json'))['id'])")
VER=$(python3 -c "import json;print(json.load(open('manifest.json'))['version'])")
SUFFIX=""; [ "$MODE" = dev ] && SUFFIX="-dev" || true
OUT="dist/${ID}_premierepro${SUFFIX}.ccx"
rm -f "$OUT"
(cd "$STAGE" && zip -qr -X "../../$OUT" . -x "*.DS_Store")
echo "$OUT ($VER, $MODE)"
