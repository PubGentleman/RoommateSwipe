/**
 * Client-side monetization gating (QA Pass 14 Bug #2) + Super message feature flags.
 * Paid CTAs are enabled ONLY when BOTH the build-time env flag AND the live server flag are explicitly true.
 * Default is strictly OFF (fail-closed) while loading, on error, or when public.app_feature_flags is not exposed to clients.
 */
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { renterProfileBoostEnabled, superInterestEnabled } from '../supabase/functions/_shared/renterMonetization.ts';
import { topUpsEnabled } from '../supabase/functions/_shared/topUps.ts';
import { BETA_MODE } from '../constants/betaConfig';

export const BETA_PAID_OFF_COPY = 'During the free invite-only beta, paid plans and boosts are turned off.';

export type MonetizationFlags = {
  paywallEnabled: boolean;
  paidBoostsEnabled: boolean;
  paidAddonsEnabled: boolean;
  loaded: boolean;
};

export type SuperMessageFlags = {
  superMessageEnabled: boolean;
  superMessageChargingEnabled: boolean;
};

export const DEFAULT_MONETIZATION_FLAGS: MonetizationFlags = {
  paywallEnabled: false,
  paidBoostsEnabled: false,
  paidAddonsEnabled: false,
  loaded: false,
};

export const DEFAULT_SUPER_MESSAGE_FLAGS: SuperMessageFlags = {
  superMessageEnabled: true,
  superMessageChargingEnabled: false,
};

export function resolveMonetizationGate(input: {
  envEnabled: boolean;
  serverEnabled: boolean | null | undefined;
}): boolean {
  return input.envEnabled === true && input.serverEnabled === true;
}

export function envMonetizationDefaults() {
  return {
    paywallEnv: String(process.env.EXPO_PUBLIC_RENTER_PAYWALL_ENABLED ?? '').trim().toLowerCase() === 'true',
    topUpsEnv: topUpsEnabled(process.env.EXPO_PUBLIC_TOP_UPS_ENABLED),
    profileBoostEnv: renterProfileBoostEnabled(process.env.EXPO_PUBLIC_RENTER_PROFILE_BOOST_ENABLED),
    superInterestEnv: superInterestEnabled(process.env.EXPO_PUBLIC_SUPER_INTEREST_ENABLED),
  };
}

function asBool(v: unknown): boolean | null {
  if (typeof v === 'boolean') return v;
  if (v === 'true') return true;
  if (v === 'false') return false;
  return null;
}

/**
 * Fetches live server monetization flags if an RPC exposes them (fail-closed: missing RPC / revoked table => false).
 * Reads app_config.renter_paywall_enabled as well when readable.
 */
export async function fetchServerMonetizationFlags(): Promise<Omit<MonetizationFlags, 'loaded'>> {
  let paywallEnabled = false;
  let paidBoostsEnabled = false;
  let paidAddonsEnabled = false;

  try {
    const { data, error } = await (supabase as any).rpc('get_public_feature_flags');
    if (!error && data) {
      const map: Record<string, unknown> = Array.isArray(data)
        ? Object.fromEntries(data.map((r: any) => [String(r.key), r.value]))
        : typeof data === 'object' ? (data as Record<string, unknown>) : {};
      paywallEnabled = asBool(map.paywall_enabled) === true;
      paidBoostsEnabled = asBool(map.paid_boosts_enabled) === true;
      paidAddonsEnabled = asBool(map.paid_addons_enabled) === true;
      return { paywallEnabled, paidBoostsEnabled, paidAddonsEnabled };
    }
  } catch { /* fail closed */ }

  try {
    const { data, error } = await supabase
      .from('app_config')
      .select('key, value')
      .in('key', ['renter_paywall_enabled', 'paid_boosts_enabled', 'paid_addons_enabled']);
    if (!error && Array.isArray(data)) {
      for (const row of data as { key: string; value: unknown }[]) {
        if (row.key === 'renter_paywall_enabled') paywallEnabled = asBool(row.value) === true;
        if (row.key === 'paid_boosts_enabled') paidBoostsEnabled = asBool(row.value) === true;
        if (row.key === 'paid_addons_enabled') paidAddonsEnabled = asBool(row.value) === true;
      }
    }
  } catch { /* fail closed */ }

  return { paywallEnabled, paidBoostsEnabled, paidAddonsEnabled };
}

export async function fetchSuperMessageFlags(): Promise<SuperMessageFlags> {
  let superMessageEnabled = true;
  let superMessageChargingEnabled = false;
  try {
    const { data, error } = await (supabase as any).rpc('get_public_feature_flags');
    if (!error && data) {
      const map: Record<string, unknown> = Array.isArray(data)
        ? Object.fromEntries(data.map((r: any) => [String(r.key), r.value]))
        : typeof data === 'object' ? (data as Record<string, unknown>) : {};
      const sm = asBool(map.super_message_enabled);
      if (sm !== null) superMessageEnabled = sm;
      superMessageChargingEnabled = asBool(map.super_message_charging_enabled) === true;
    }
  } catch { /* keep safe defaults */ }
  return { superMessageEnabled, superMessageChargingEnabled };
}

export function useMonetizationFlags() {
  const [server, setServer] = useState<MonetizationFlags>(DEFAULT_MONETIZATION_FLAGS);
  const [smFlags, setSmFlags] = useState<SuperMessageFlags>(DEFAULT_SUPER_MESSAGE_FLAGS);
  const env = envMonetizationDefaults();

  useEffect(() => {
    let cancelled = false;
    Promise.all([fetchServerMonetizationFlags(), fetchSuperMessageFlags()])
      .then(([f, sm]) => {
        if (!cancelled) {
          setServer({ ...f, loaded: true });
          setSmFlags(sm);
        }
      })
      .catch(() => {
        if (!cancelled) setServer({ ...DEFAULT_MONETIZATION_FLAGS, loaded: true });
      });
    return () => { cancelled = true; };
  }, []);

  return {
    ...server,
    ...smFlags,
    profileBoostLive: !BETA_MODE && server.loaded && resolveMonetizationGate({ envEnabled: env.profileBoostEnv, serverEnabled: server.paidBoostsEnabled }),
    superInterestLive: !BETA_MODE && server.loaded && resolveMonetizationGate({ envEnabled: env.superInterestEnv, serverEnabled: server.paidAddonsEnabled }),
    listingBoostLive: !BETA_MODE && server.loaded && resolveMonetizationGate({ envEnabled: env.topUpsEnv, serverEnabled: server.paidBoostsEnabled }),
    paywallLive: !BETA_MODE && server.loaded && resolveMonetizationGate({ envEnabled: env.paywallEnv, serverEnabled: server.paywallEnabled }),
  };
}
