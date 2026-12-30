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

# Cloudflare Pages Functions live in ./functions at the repo root. wrangler pages deploy dist
# picks them up from the working directory, so always deploy from the repo root (never copy
# functions/ into dist/). The /_expo/static/* guard needs public/_routes.json in the output.
if [ ! -f 'functions/_expo/static/[[path]].js' ]; then
  echo "ERROR: functions/_expo/static/[[path]].js is missing; the /_expo/static 404 guard would not deploy." >&2
  exit 1
fi

# CTO-221: Mapbox public token for map tiles. Read from the environment only (never committed).
# Dec 30 2026: a missing token now fails the build (see the required public settings check below).
if [ -z "${EXPO_PUBLIC_MAPBOX_TOKEN:-}" ]; then
  echo "ERROR: EXPO_PUBLIC_MAPBOX_TOKEN is unset; refusing to build web without the Mapbox tiles." >&2
  exit 1
else
  case "$EXPO_PUBLIC_MAPBOX_TOKEN" in
    pk.*) echo "build-web: Mapbox public token present (maps use Mapbox tiles with OpenStreetMap fallback)." ;;
    *) echo "ERROR: EXPO_PUBLIC_MAPBOX_TOKEN must be a public pk.* token." >&2; exit 1 ;;
  esac
fi

npx expo export --clear --platform web --output-dir dist
node scripts/postexport-fix-assets.js dist
node scripts/apply-site-config.js dist
if [ ! -f dist/_routes.json ] || ! grep -q '/_expo/static/' dist/_routes.json; then
  echo "ERROR: dist/_routes.json is missing or does not route /_expo/static/* to Pages Functions." >&2
  exit 1
fi
if [ -d dist/functions ]; then
  echo "ERROR: dist/functions exists; Pages Functions must stay at the repo root, not inside dist/." >&2
  exit 1
fi
echo "build-web: functions/_expo/static guard present; dist/_routes.json routes /_expo/static/*"

# Dec 30 2026: fail when any required public setting (names in scripts/required-web-public-settings.txt)
# is missing from the build environment or from the built bundle. Prints names only, never values.
node scripts/check-web-public-settings.mjs dist
