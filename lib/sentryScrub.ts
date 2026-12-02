/**
 * Keeps gender and roommate-gender-preference values out of Sentry (events, breadcrumbs and the
 * context passed to captureError). Pure and dependency-free so it can be unit tested.
 *
 * What it removes: any object key that looks like a gender field, any URL query parameter that names
 * one, and the "Failing row contains (...)" detail text that Postgres puts in constraint errors
 * (it lists every column value of the row, which can include gender).
 */
const GENDER_KEY = /gender/i;
const REDACTED = '[redacted]';
const FAILING_ROW = /Failing row contains \([^)]*\)/gi;

export function scrubString(value: string): string {
  let out = value.replace(FAILING_ROW, 'Failing row contains ([redacted])');
  // URL query parameters that name a gender field, e.g. ?household_gender_preference=eq.female_only
  out = out.replace(/([?&][^=&\s]*gender[^=&\s]*=)[^&\s"']*/gi, `$1${REDACTED}`);
  // JSON-looking text such as {"gender":"female"} inside a serialized error
  out = out.replace(/("[^"]*gender[^"]*"\s*:\s*)("[^"]*"|null|true|false|-?\d+)/gi, `$1"${REDACTED}"`);
  return out;
}

export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value !== 'object' || depth > 6) return value;
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    out[k] = GENDER_KEY.test(k) ? REDACTED : scrubValue(v, depth + 1);
  }
  return out;
}

export function scrubSentryEvent<T>(event: T): T {
  return scrubValue(event) as T;
}

export function scrubBreadcrumb<T>(crumb: T): T {
  return scrubValue(crumb) as T;
}

export function scrubContext(context?: Record<string, unknown>): Record<string, unknown> | undefined {
  return context ? (scrubValue(context) as Record<string, unknown>) : context;
}
