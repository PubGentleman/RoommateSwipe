import { supabase } from '../lib/supabase';

export type InviteOptoutResult = 'received' | 'invalid_email' | 'rate_limited' | 'error';
export const INVITE_OPTOUT_TIMEOUT_MS = 10000;

export function isValidOptoutEmail(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return normalized.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized);
}

/** Only the address a visitor explicitly submits on the opt-out page is sent to Rhome. */
export async function submitInviteOptout(email: string): Promise<InviteOptoutResult> {
  if (!isValidOptoutEmail(email)) return 'invalid_email';
  const normalized = email.trim().toLowerCase();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const request = Promise.resolve(supabase.rpc('invite_optout', { email: normalized })).then(
      ({ data, error }: any): InviteOptoutResult => {
        if (error || !data) return 'error';
        if (data.ok === true && data.status === 'received') return 'received';
        if (data.status === 'invalid_email' || data.status === 'rate_limited') return data.status;
        return 'error';
      },
      (): InviteOptoutResult => 'error',
    );
    const timeout = new Promise<InviteOptoutResult>((resolve) => {
      timer = setTimeout(() => resolve('error'), INVITE_OPTOUT_TIMEOUT_MS);
    });
    return await Promise.race([request, timeout]);
  } catch {
    return 'error';
  } finally {
    if (timer) clearTimeout(timer);
  }
}
