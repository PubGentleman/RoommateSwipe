import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

/** Public client flag matching the server's ANNOUNCEMENT_SMS_ENABLED. Off unless explicitly true. */
export const ANNOUNCEMENT_SMS_FLAG = 'announcement_sms_enabled';

export async function fetchAnnouncementSmsEnabled(): Promise<boolean> {
  try {
    const { data, error } = await (supabase as any).rpc('get_public_app_flags');
    if (error || !data || typeof data !== 'object') return false;
    return data[ANNOUNCEMENT_SMS_FLAG] === true;
  } catch {
    return false;
  }
}

export function useAnnouncementSmsEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    let alive = true;
    void fetchAnnouncementSmsEnabled().then((v) => { if (alive) setEnabled(v); });
    return () => { alive = false; };
  }, []);
  return enabled;
}
