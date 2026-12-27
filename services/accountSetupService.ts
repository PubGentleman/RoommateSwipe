import { supabase } from '../lib/supabase';

export interface HostSetupInput {
  role?: 'renter' | 'host';
  hostType?: 'individual' | 'landlord' | 'company' | 'agent';
  /** Start (or restart inside the 24h grace window) the host-type lock. The server sets the time. */
  lock?: boolean;
  changeRequested?: boolean;
  licenseStatus?: 'pending' | 'manual_review';
}

/**
 * Role, host type and its lock are server-controlled (locked columns on public.users).
 * The RPC validates the change; errors carry a user-facing message.
 */
export async function setMyHostSetup(input: HostSetupInput): Promise<void> {
  const { error } = await supabase.rpc('set_my_host_setup', {
    p_role: input.role ?? null,
    p_host_type: input.hostType ?? null,
    p_lock: input.lock ?? false,
    p_change_requested: input.changeRequested ?? null,
    p_license_status: input.licenseStatus ?? null,
  });
  if (error) throw new Error(error.message);
}

export async function setMyAgentPlan(plan: 'pay_per_use' | 'starter' | 'pro' | 'business'): Promise<void> {
  const { error } = await supabase.rpc('set_my_agent_plan', { p_plan: plan });
  if (error) throw new Error(error.message);
}

export type BirthdayResult = 'ok' | 'under_18' | 'already_set' | 'invalid';

/**
 * Social sign-ups give their birthday here (draft 15_birthday_required_and_age_check.sql). The server checks 18+, sets it only
 * once, and flags an under-18 account instead of saving the date.
 */
export async function submitMyBirthday(birthdayIso: string): Promise<BirthdayResult> {
  const { data, error } = await supabase.rpc('submit_my_birthday', { p_birthday: birthdayIso });
  if (error) throw new Error(error.message);
  return (data as BirthdayResult) ?? 'invalid';
}
