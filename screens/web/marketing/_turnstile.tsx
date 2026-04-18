import React, { useEffect, useRef, useState } from 'react';
import { Platform, View, Text } from 'react-native';
import { M } from './_shell';

const TURNSTILE_SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const TURNSTILE_SCRIPT_ID = 'cf-turnstile-script';

type TurnstileApi = {
  render: (
    container: HTMLElement | string,
    options: {
      sitekey: string;
      callback?: (token: string) => void;
      'error-callback'?: () => void;
      'expired-callback'?: () => void;
      theme?: 'light' | 'dark' | 'auto';
      appearance?: 'always' | 'execute' | 'interaction-only';
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
    __TURNSTILE_SITE_KEY?: string;
  }
}

export function resetTurnstile() {
  if (typeof window === 'undefined' || !window.turnstile) return;
  try {
    window.turnstile.reset();
  } catch (err) {
    console.warn('Turnstile reset failed:', err);
  }
}

export function getTurnstileSiteKey(): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_TURNSTILE_SITE_KEY;
  const fromWindow = typeof window !== 'undefined' ? window.__TURNSTILE_SITE_KEY : undefined;
  const key = fromEnv || fromWindow || null;
  return key && typeof key === 'string' && key.trim() ? key.trim() : null;
}

let scriptPromise: Promise<void> | null = null;

function loadTurnstileScript(): Promise<void> {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Turnstile only loads on web'));
  }
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.getElementById(TURNSTILE_SCRIPT_ID) as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Turnstile')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.id = TURNSTILE_SCRIPT_ID;
    script.src = TURNSTILE_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Turnstile'));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export function TurnstileWidget({
  siteKey,
  onToken,
  onExpire,
  onError,
}: {
  siteKey: string;
  onToken: (token: string) => void;
  onExpire?: () => void;
  onError?: () => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let cancelled = false;

    loadTurnstileScript()
      .then(() => {
        if (cancelled || !containerRef.current || !window.turnstile) return;
        try {
          widgetIdRef.current = window.turnstile.render(containerRef.current, {
            sitekey: siteKey,
            callback: (token: string) => {
              if (!cancelled) onToken(token);
            },
            'expired-callback': () => {
              if (!cancelled) onExpire?.();
            },
            'error-callback': () => {
              if (!cancelled) onError?.();
            },
            theme: 'light',
          });
        } catch (err) {
          setLoadError(err instanceof Error ? err.message : 'Failed to render verification');
        }
      })
      .catch((err) => {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : 'Failed to load verification');
      });

    return () => {
      cancelled = true;
      if (widgetIdRef.current && typeof window !== 'undefined' && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch (err) {
          console.warn('Turnstile widget cleanup failed:', err);
        }
      }
      widgetIdRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [siteKey]);

  if (Platform.OS !== 'web') return null;

  return (
    <View>
      <div ref={containerRef} style={{ minHeight: 65 }} />
      {loadError ? (
        <Text style={{ color: '#a32020', fontSize: 12, marginTop: 6 }}>{loadError}</Text>
      ) : null}
    </View>
  );
}

export const HONEYPOT_FIELD = 'company_website';

export function HoneypotField({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  if (Platform.OS !== 'web') return null;
  return (
    <div
      aria-hidden="true"
      style={{ position: 'absolute', left: -10000, width: 1, height: 1, overflow: 'hidden' }}
    >
      <label>
        Leave this field empty
        <input
          type="text"
          name={HONEYPOT_FIELD}
          tabIndex={-1}
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          style={{ width: 1, height: 1, opacity: 0, border: 0, padding: 0 }}
        />
      </label>
    </div>
  );
}
