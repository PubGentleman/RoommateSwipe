import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/**
 * Feature flag for the Nonbinary self-gender option and "Nonbinary people" preference chip.
 * Server-controlled via public.get_public_feature_flags() -> key 'gender_nonbinary_enabled'.
 * Shipping ON per Errol Brown's approval (Dec 29, 2026, 12:50 PM ET); if the server flag is flipped to false,
 * both the Nonbinary self-gender option and the "Nonbinary people" chip are hidden immediately.
 */
export const DEFAULT_GENDER_NONBINARY_ENABLED = true;

let cachedFlag: boolean | null = null;
let inflight: Promise<boolean> | null = null;

function asBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return null;
}

export async function fetchGenderNonbinaryEnabled(): Promise<boolean> {
  if (cachedFlag !== null) return cachedFlag;
  if (!inflight) {
    inflight = (async () => {
      try {
        const { data, error } = await (supabase as any).rpc('get_public_feature_flags');
        if (!error && data) {
          const map: Record<string, unknown> = Array.isArray(data)
            ? Object.fromEntries(data.map((r: any) => [String(r.key), r.value]))
            : typeof data === 'object' ? (data as Record<string, unknown>) : {};
          const parsed = asBool(map.gender_nonbinary_enabled);
          if (parsed !== null) {
            cachedFlag = parsed;
            return parsed;
          }
        }
      } catch {
        // Fall through to default
      }
      return DEFAULT_GENDER_NONBINARY_ENABLED;
    })().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

export function resetGenderNonbinaryFlagCache() {
  cachedFlag = null;
  inflight = null;
}

export function useGenderNonbinaryFlag(override?: boolean): boolean {
  const [enabled, setEnabled] = useState<boolean>(override ?? cachedFlag ?? DEFAULT_GENDER_NONBINARY_ENABLED);

  useEffect(() => {
    if (typeof override === 'boolean') {
      setEnabled(override);
      return;
    }
    let cancelled = false;
    fetchGenderNonbinaryEnabled().then((val) => {
      if (!cancelled) setEnabled(val);
    });
    return () => {
      cancelled = true;
    };
  }, [override]);

  return typeof override === 'boolean' ? override : enabled;
}
