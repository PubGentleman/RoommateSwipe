#!/usr/bin/env bash
# Build the Rhome web preview. Usage: scripts/build-web.sh   (env: EXPO_PUBLIC_* from the caller)
set -euo pipefail
cd "$(dirname "$0")/.."
npx expo export --clear --platform web --output-dir dist
node scripts/postexport-fix-assets.js dist
node scripts/apply-site-config.js dist
