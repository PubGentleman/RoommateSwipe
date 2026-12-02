import * as Sentry from '@sentry/react-native';
import { scrubBreadcrumb, scrubContext, scrubSentryEvent } from './sentryScrub';

const THIRD_PARTY_HOSTS = [
  'overpass-api.de',
  'overpass.kumi.systems',
  'maps.googleapis.com',
  'api.walkscore.com',
  'data.cityofnewyork.us',
];

function safeSerialize(value: unknown): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  try {
    const seen = new WeakSet();
    return JSON.stringify(value, (_key, val) => {
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) return '[Circular]';
        seen.add(val);
      }
      if (typeof val === 'function') return '[Function]';
      return val;
    });
  } catch {
    try {
      return Object.prototype.toString.call(value);
    } catch {
      return 'UnserializableError';
    }
  }
}

function isIgnorableError(message: string, url?: string): boolean {
  if (!message) return false;
  const m = message.toLowerCase();
  if (m.includes('aborted') || m.includes('aborterror')) return true;
  if (m.includes('the request timed out')) return true;
  if (m.includes('network request failed')) return true;
  if (m.includes('the operation couldn’t be completed') || m.includes("the operation couldn't be completed")) return true;
  if (url && THIRD_PARTY_HOSTS.some((host) => url.includes(host))) return true;
  return false;
}

/**
 * Privacy-relevant Sentry options (QA High): no screenshots or view hierarchy
 * (chat, photos and profile PII were leaving the device on errors), no default
 * PII, and sampled tracing/profiling instead of 100% / 50%.
 */
export const SENTRY_PRIVACY_OPTIONS = {
  attachScreenshot: false,
  attachViewHierarchy: false,
  sendDefaultPii: false,
  tracesSampleRate: 0.1,
  profilesSampleRate: 0.05,
} as const;

export function initSentry() {
  Sentry.init({
    dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
    enabled: !__DEV__,
    ...SENTRY_PRIVACY_OPTIONS,
    debug: false,
    enableAppHangTracking: true,
    appHangTimeoutInterval: 2,
    enableAutoPerformanceTracing: true,
    enableUserInteractionTracing: true,
    enableCaptureFailedRequests: false,
    enableNdk: true,
    ignoreErrors: [
      'AbortError',
      'The request timed out',
      'Network request failed',
      'Aborted',
      'cancelled',
      'Non-Error exception captured',
      'Non-Error promise rejection captured',
    ],
    beforeBreadcrumb(breadcrumb) {
      return scrubBreadcrumb(breadcrumb);
    },
    beforeSend(rawEvent, hint) {
      // Gender and roommate-gender-preference values never go to Sentry (see lib/sentryScrub.ts).
      const event = scrubSentryEvent(rawEvent);
      if (event.user) {
        delete event.user.email;
        delete event.user.ip_address;
      }

      const exception = event.exception?.values?.[0];
      const messageStr =
        exception?.value ||
        (typeof event.message === 'string' ? event.message : (event.message as any)?.formatted) ||
        '';
      const requestUrl = event.request?.url;

      if (isIgnorableError(messageStr, requestUrl)) {
        return null;
      }

      const originalException = hint?.originalException as any;
      const originalUrl =
        originalException?.config?.url ||
        originalException?.request?.url ||
        originalException?.url;
      if (originalUrl && THIRD_PARTY_HOSTS.some((host) => String(originalUrl).includes(host))) {
        return null;
      }

      if (messageStr === '[object Object]') {
        return null;
      }

      return event;
    },
  });
}

export function setSentryUser(userId: string) {
  Sentry.setUser({ id: userId });
}

export function clearSentryUser() {
  Sentry.setUser(null);
}

export function captureError(error: unknown, rawContext?: Record<string, unknown>) {
  const context = scrubContext(rawContext);
  if (error instanceof Error) {
    Sentry.captureException(error, { extra: context });
    return;
  }
  if (error && typeof error === 'object') {
    const serialized = safeSerialize(error);
    const wrapped = new Error(serialized.length > 0 && serialized !== '{}' ? serialized : 'Non-Error object captured');
    (wrapped as any).originalValue = error;
    Sentry.captureException(wrapped, { extra: { ...context, original: serialized } });
    return;
  }
  Sentry.captureMessage(safeSerialize(error), { extra: context });
}


