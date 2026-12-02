/**
 * Paused ("restricted") accounts in service-role Edge Functions (Elon's residual 3, Dec 2 2026; local, not deployed).
 *
 * Draft 17 hides a restricted user (users.account_restricted = true, e.g. an under-18) from other signed-in users with RLS, but the
 * service role bypasses RLS, so a function that reads users/profiles with the service key still sees them. Every function that
 * picks, scores, groups, invites, notifies or pushes OTHER people must drop restricted ones with these helpers.
 * Staff are never restricted by this flag, and a restricted user's own data (export, delete, billing) is not touched here.
 */

/** Add to a `users` query: keeps NULL and false, drops true. */
export function excludeRestricted<T extends { not: (col: string, op: string, val: unknown) => T }>(query: T): T {
  return query.not('account_restricted', 'is', true);
}

type Client = { from: (t: string) => any };

/** Which of these user ids are restricted (one chunked read of public.users). Unknown ids are treated as not restricted. */
export async function restrictedIdSet(supabase: Client, ids: Array<string | null | undefined>): Promise<Set<string>> {
  const unique = [...new Set(ids.filter((x): x is string => typeof x === 'string' && x.length > 0))];
  const out = new Set<string>();
  for (let i = 0; i < unique.length; i += 200) {
    const { data } = await supabase.from('users').select('id').in('id', unique.slice(i, i + 200)).eq('account_restricted', true);
    for (const r of (data ?? []) as Array<{ id: string }>) out.add(r.id);
  }
  return out;
}

export async function isRestrictedUser(supabase: Client, id: string | null | undefined): Promise<boolean> {
  if (!id) return false;
  return (await restrictedIdSet(supabase, [id])).has(id);
}

/** Drop rows whose user id is in the restricted set. */
export function dropRestricted<T>(rows: T[] | null | undefined, restricted: Set<string>, idOf: (row: T) => string | null | undefined): T[] {
  return (rows ?? []).filter((r) => {
    const id = idOf(r);
    return !id || !restricted.has(id);
  });
}

/** True when the caller or the target of a one-to-one request (AI chat, explain, insight) is paused. */
export async function eitherRestricted(supabase: Client, callerId: string | null | undefined, targetId: string | null | undefined): Promise<boolean> {
  const set = await restrictedIdSet(supabase, [callerId, targetId]);
  return set.size > 0;
}
