// Pure helpers for the minimum-app-version gate and the app-version tag on API requests. No imports: unit-testable.

/** "1.2.3" -> [1,2,3]. Anything non-numeric after a dot or dash (build suffixes) is ignored; missing parts are 0. Returns null for junk. */
export function parseVersion(v: unknown): number[] | null {
  if (typeof v !== 'string') return null;
  const m = v.trim().match(/^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:\.(\d+))?/);
  if (!m) return null;
  return [1, 2, 3, 4].map((i) => (m[i] ? parseInt(m[i], 10) : 0));
}

/** -1 / 0 / 1, or null when either side is not a version. */
export function compareVersions(a: unknown, b: unknown): -1 | 0 | 1 | null {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (let i = 0; i < 4; i++) {
    if (pa[i] < pb[i]) return -1;
    if (pa[i] > pb[i]) return 1;
  }
  return 0;
}

/** True only when both are valid versions and `current` is older than `min`. Unknown or missing = never blocks (fail open). */
export function isBelowMinVersion(current: unknown, min: unknown): boolean {
  return compareVersions(current, min) === -1;
}

/**
 * Value of the X-Client-Info header sent with every API request, e.g. "rhome-app/ios/1.0.3 supabase-js".
 * It lets the API logs be split by app version while the gate is in "watch" mode (see plan-last-name-privacy.md, API-log watch plan).
 */
export function buildClientInfo(platform: string, version: string | null | undefined): string {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, '').slice(0, 24) || 'unknown';
  return `rhome-app/${safe(platform)}/${safe(version || 'unknown')} supabase-js`;
}
