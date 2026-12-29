#!/bin/sh
cd "$(dirname "$0")" || exit 1
echo "KHP PORTAL - local sample"
echo "When ready, open the printed address in your browser. Press Ctrl+C to stop."
if ! command -v node >/dev/null 2>&1; then
  echo "Install Node.js 24, then run node portal/preview.mjs from the extracted KHP-PORTAL folder."
  exit 1
fi
exec node portal/preview.mjs
