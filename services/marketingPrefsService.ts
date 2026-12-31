/**
 * CTO-246: per-user marketing preferences and public email unsubscribe.
 */
import { supabase } from '../lib/supabase';
import { fetchAnnouncementSmsEnabled } from './announcementSmsFlag';

export interface MarketingPreferences {
  email_marketing: boolean;
  sms_marketing: boolean;
  unsubscribed_at: string | null;
  sms_consent_at: string | null;
  sms_consent_text_version: string | null;
}

export async function getMyMarketingPreferences(): Promise<MarketingPreferences | null> {
  const { data, error } = await supabase.rpc('get_my_marketing_preferences');
  if (error) return null;
  return data as MarketingPreferences;
}

/** Turning SMS marketing on requires the consent text version the user agreed to. */
export async function setMyMarketingPreferences(patch: {
  emailMarketing?: boolean;
  smsMarketing?: boolean;
  smsConsentSource?: string;
  smsConsentTextVersion?: string;
}): Promise<(MarketingPreferences & { ok: boolean; status: string }) | { ok: false; status: string }> {
  if (patch.smsMarketing === true && !(await fetchAnnouncementSmsEnabled())) return { ok: false, status: 'sms_disabled' };
  const { data, error } = await supabase.rpc('set_my_marketing_preferences', {
    p_email_marketing: patch.emailMarketing ?? null,
    p_sms_marketing: patch.smsMarketing ?? null,
    p_sms_consent_source: patch.smsConsentSource ?? null,
    p_sms_consent_text_version: patch.smsConsentTextVersion ?? null,
  });
  if (error) return { ok: false, status: 'error' };
  return data;
}

export function unsubscribeTokenFromSearch(search: string | null | undefined): string | null {
  if (!search) return null;
  const q = search.startsWith('?') ? search.slice(1) : search;
  const t = new URLSearchParams(q).get('t');
  return t && /^[0-9a-f]{48}$/.test(t) ? t : null;
}

/** Public one-click unsubscribe. The server returns the same response for any token. */
export async function unsubscribeByToken(token: string | null): Promise<{ ok: boolean }> {
  const { error } = await supabase.rpc('unsubscribe_by_token', { token: token ?? '' });
  return { ok: !error };
}

// ---------- CTO-246 step 2 ----------
export interface MarketingPreferencesV2 extends MarketingPreferences {
  sms_phone: string | null;
  push_marketing: boolean;
  push_consent_at: string | null;
}

export async function getMyMarketingPreferencesV2(): Promise<MarketingPreferencesV2 | null> {
  const { data, error } = await supabase.rpc('get_my_marketing_preferences');
  if (error || !data) return null;
  return { sms_phone: null, push_marketing: false, push_consent_at: null, ...data } as MarketingPreferencesV2;
}

export async function setMyMarketingSmsPhone(phone: string): Promise<(MarketingPreferencesV2 & { ok: boolean; status: string }) | { ok: false; status: string }> {
  if (phone.trim() && !(await fetchAnnouncementSmsEnabled())) return { ok: false, status: 'sms_disabled' };
  const { data, error } = await supabase.rpc('set_my_marketing_sms_phone', { p_phone: phone });
  if (error) return { ok: false, status: 'error' };
  return data;
}

export async function setMyMarketingPush(enabled: boolean, source = 'settings'): Promise<(MarketingPreferencesV2 & { ok: boolean; status: string }) | { ok: false; status: string }> {
  const { data, error } = await supabase.rpc('set_my_marketing_push', { p_enabled: enabled, p_source: source });
  if (error) return { ok: false, status: 'error' };
  return data;
}
