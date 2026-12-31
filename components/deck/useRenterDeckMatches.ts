import { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';

/** Read-only list of existing matches, used to offer messaging and fill the desktop rail. */
export function useRenterDeckMatches(userId: string | null | undefined, refresh = 0) {
  const [matches, setMatches] = useState<Record<string, string>>({});
  useEffect(() => {
    let alive = true;
    if (!userId) { setMatches({}); return; }
    void (async () => {
      try {
        const { data, error } = await supabase.from('matches').select('id, user_id_1, user_id_2')
          .or('user_id_1.eq.' + userId + ',user_id_2.eq.' + userId);
        if (!alive || error || !data) return;
        const out: Record<string, string> = {};
        for (const m of data as any[]) {
          const other = String(m.user_id_1) === String(userId) ? String(m.user_id_2) : String(m.user_id_1);
          out[other] = String(m.id);
        }
        setMatches(out);
      } catch { /* messaging remains available from Messages */ }
    })();
    return () => { alive = false; };
  }, [userId, refresh]);
  return matches;
}
