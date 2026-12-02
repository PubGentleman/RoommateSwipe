/**
 * Staff-only name lookup. Elon's decision (5), Dec 2 2026: no last names from the API for anyone, except staff, who read real names
 * through the gated, audited SECURITY DEFINER function public.admin_user_names (draft 23). Normal users get a permission error from it.
 * After draft 24 (revoke), a column select of full_name is denied for everybody, so every admin screen goes through here.
 */
import { supabase } from '../lib/supabase';

export interface AdminName {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
}

const CHUNK = 200;

/** id -> {full_name, email, avatar_url}. Unknown ids are simply missing. Never throws (a denied call returns {}). */
export async function fetchAdminNames(ids: Array<string | null | undefined>): Promise<Record<string, AdminName>> {
  const unique = [...new Set(ids.filter((x): x is string => typeof x === 'string' && x.length > 0))];
  const out: Record<string, AdminName> = {};
  for (let i = 0; i < unique.length; i += CHUNK) {
    const { data, error } = await supabase.rpc('admin_user_names', { p_ids: unique.slice(i, i + CHUNK) });
    if (error || !Array.isArray(data)) continue;
    for (const r of data as AdminName[]) out[r.id] = r;
  }
  return out;
}
