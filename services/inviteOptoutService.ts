import { supabase } from '../lib/supabase';

export type InviteOptoutResult = 'received' | 'invalid_email' | 'rate_limited' | 'error';

export async function submitInviteOptout(email: string): Promise<InviteOptoutResult> {
  const normalized = email.trim().toLowerCase();
  if (normalized.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) return 'invalid_email';
  try {
    const { data, error } = await supabase.rpc('invite_optout', { email: normalized });
    if (error || !data) return 'error';
    if (data.ok === true && data.status === 'received') return 'received';
    if (data.status === 'invalid_email' || data.status === 'rate_limited') return data.status;
    return 'error';
  } catch {
    return 'error';
  }
}
