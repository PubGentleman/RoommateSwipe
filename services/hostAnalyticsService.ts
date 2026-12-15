import { supabase } from '../lib/supabase';
import type { HostAnalyticsPayload } from '../utils/hostAnalyticsTiers';

/** Tier-gated analytics for the signed-in host. The server clamps the window to the plan (draft 183). */
export async function loadHostAnalytics(days: number): Promise<HostAnalyticsPayload> {
  const { data, error } = await supabase.rpc('get_host_analytics', { p_days: days });
  if (error) throw error;
  return data as HostAnalyticsPayload;
}
