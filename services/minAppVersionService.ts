import { supabase } from '../lib/supabase';

/** Minimum allowed native version for a platform ('ios' | 'android'), or null (no minimum set, or the call failed: fail open). Never throws. */
export async function fetchMinAppVersion(platform: string, timeoutMs = 5000): Promise<string | null> {
  if (platform !== 'ios' && platform !== 'android') return null;
  try {
    const call = supabase.rpc('get_min_app_version', { p_platform: platform });
    const res: any = await Promise.race([
      call,
      new Promise((resolve) => setTimeout(() => resolve({ data: null, error: { message: 'timeout' } }), timeoutMs)),
    ]);
    if (res?.error) return null;
    return typeof res?.data === 'string' && res.data ? res.data : null;
  } catch {
    return null;
  }
}
