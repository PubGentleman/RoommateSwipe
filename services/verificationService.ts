/**
 * Client calls for the phone check and the ID / ID + selfie check. Nothing here stores a phone number or a code:
 * they go straight to the Edge Functions, which hash and discard them. Never log arguments or results from this file.
 */
import { supabase } from '../lib/supabase';
import { PHONE_CONSENT_VERSION, SELFIE_CONSENT_VERSION, type VerificationConsentKind } from '../constants/verificationConsent';

export type PhoneCallResult = { ok: boolean; reason?: string };
const NETWORK_FAIL: PhoneCallResult = { ok: false, reason: 'server_error' };

async function callPhone(fn: 'phone-verify-start' | 'phone-verify-check', body: Record<string, string>): Promise<PhoneCallResult> {
  try {
    const { data, error } = await supabase.functions.invoke(fn, { body });
    // functions.invoke surfaces non-2xx as `error`; our reason lives in the response body when the SDK gives it back.
    const payload: any = data ?? (error as any)?.context?.body ?? null;
    if (payload && typeof payload.ok === 'boolean') return { ok: payload.ok, reason: payload.reason };
    return error ? NETWORK_FAIL : { ok: false, reason: 'server_error' };
  } catch {
    return NETWORK_FAIL;
  }
}

export const recordConsent = async (kind: VerificationConsentKind): Promise<boolean> => {
  const version = kind === 'phone_sms' ? PHONE_CONSENT_VERSION : SELFIE_CONSENT_VERSION;
  const { error } = await supabase.rpc('record_my_verification_consent', { p_kind: kind, p_version: version });
  return !error;
};
export const startPhoneCheck = (phone: string) => callPhone('phone-verify-start', { phone });
export const confirmPhoneCode = (phone: string, code: string) => callPhone('phone-verify-check', { phone, code });

export const getMyPhoneCheck = async (): Promise<{ verified: boolean; last4: string | null }> => {
  const { data } = await supabase.rpc('get_my_phone_verification');
  const d: any = data;
  return { verified: d?.verified === true, last4: typeof d?.last4 === 'string' ? d.last4 : null };
};
export const removeMyPhoneCheck = async (): Promise<boolean> => {
  const { error } = await supabase.rpc('remove_my_phone_verification');
  return !error;
};

export type IdentityStart = { ok: boolean; reason?: string; url?: string | null };
/** withSelfie=false: ID document only (no biometrics). withSelfie=true: ID + selfie match (needs the biometric consent, recorded first by the caller). */
export const startIdentityCheck = async (withSelfie: boolean): Promise<IdentityStart> => {
  try {
    const { data, error } = await supabase.functions.invoke('create-verification-session', { body: { withSelfie } });
    const payload: any = data ?? (error as any)?.context?.body ?? null;
    if (payload?.ok === true) return { ok: true, url: payload.url ?? null };
    return { ok: false, reason: payload?.reason ?? 'server_error' };
  } catch {
    return { ok: false, reason: 'server_error' };
  }
};
export const getMyIdentityCheck = async (): Promise<{ status: string; selfieRequired?: boolean; selfieMatched?: boolean }> => {
  const { data } = await supabase.rpc('get_my_identity_check');
  const d: any = data;
  return { status: typeof d?.status === 'string' ? d.status : 'none', selfieRequired: d?.selfieRequired, selfieMatched: d?.selfieMatched };
};
