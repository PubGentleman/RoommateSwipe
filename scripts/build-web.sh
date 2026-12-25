#!/usr/bin/env bash
# Build the Rhome web preview. Usage: scripts/build-web.sh   (env: EXPO_PUBLIC_* from the caller)
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -L node_modules ]; then
  echo "ERROR: node_modules is a symlink. Use a real node_modules directory so Expo exports clean /assets/_vendor/... URLs." >&2
  exit 1
fi

if [ ! -d node_modules ]; then
  echo "ERROR: node_modules directory is missing. Run npm ci first." >&2
  exit 1
fi

if [ -z "${EXPO_PUBLIC_SUPABASE_URL:-}" ]; then
  echo "ERROR: EXPO_PUBLIC_SUPABASE_URL is required to build Rhome web." >&2
  exit 1
fi

if [ -z "${EXPO_PUBLIC_SUPABASE_ANON_KEY:-}" ]; then
  echo "ERROR: EXPO_PUBLIC_SUPABASE_ANON_KEY is required to build Rhome web." >&2
  exit 1
fi

REQUIRED_EAS_FLAGS=(
  EXPO_PUBLIC_HOST_ROOMMATE_PROFILE_ENABLED
  EXPO_PUBLIC_LIVE_IN_HOST_MATCHING_ENABLED
  EXPO_PUBLIC_MATCHING_GAPS_ENABLED
  EXPO_PUBLIC_HOST_MATCH_ALERTS_ENABLED
  EXPO_PUBLIC_ROOMS_FOR_RENT_ENABLED
  EXPO_PUBLIC_RENTER_PAYWALL_ENABLED
  EXPO_PUBLIC_TOP_UPS_ENABLED
)
for flag in "${REQUIRED_EAS_FLAGS[@]}"; do
  if [ -z "${!flag:-}" ]; then
    echo "WARN: $flag is unset (expected explicit value matching eas.json production env)." >&2
  fi
done

npx expo export --clear --platform web --output-dir dist
node scripts/postexport-fix-assets.js dist
node scripts/apply-site-config.js dist
