// delete-account (verify_jwt = true)
// Schedules deletion of, or restores, ONLY the caller's own account (the user id always comes from the JWT).
//   { action: 'delete' }  -> users.is_deleted = true, deleted_at = now; profile hidden from search;
//                            host listings deactivated. The user then has 30 days to sign in and restore.
//   { action: 'recover' } -> clears the flag within the 30-day window and un-hides the profile.
// Refuses to delete while a paid Stripe subscription is still set to renew, so nobody keeps being billed
// for an account they believe is gone.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const RECOVERY_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
const HIDE_REASON = 'account_deleted';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const auth = req.headers.get('Authorization') ?? '';
    const token = auth.replace(/^Bearer\s+/i, '');
    if (!token) return json({ error: 'Missing authorization' }, 401);
    const { data: { user }, error: authErr } = await admin.auth.getUser(token);
    if (authErr || !user) return json({ error: 'Unauthorized' }, 401);
    const uid = user.id;

    let body: any = {};
    try { body = await req.json(); } catch { /* empty body */ }
    const action = body?.action === 'recover' ? 'recover' : body?.action === 'delete' ? 'delete' : null;
    if (!action) return json({ error: "action must be 'delete' or 'recover'" }, 400);

    const { data: row, error: rowErr } = await admin.from('users').select('id, is_deleted, deleted_at').eq('id', uid).maybeSingle();
    if (rowErr) return json({ error: `Could not read account: ${rowErr.message}` }, 500);
    if (!row) return json({ error: 'Account not found' }, 404);

    if (action === 'delete') {
      const { data: sub } = await admin
        .from('subscriptions')
        .select('plan, status, stripe_subscription_id, cancel_at_period_end, current_period_end')
        .eq('user_id', uid)
        .maybeSingle();
      if (
        sub?.stripe_subscription_id &&
        ['active', 'trialing', 'past_due'].includes(String(sub.status)) &&
        !sub.cancel_at_period_end
      ) {
        return json({
          error: 'You have an active paid subscription. Cancel it first in Settings, then delete your account.',
          code: 'active_subscription',
        }, 409);
      }

      const now = new Date().toISOString();
      const { error: uErr } = await admin.from('users').update({ is_deleted: true, deleted_at: now }).eq('id', uid);
      if (uErr) return json({ error: `Could not delete account: ${uErr.message}` }, 500);

      // Hide from the deck / search.
      const { error: pErr } = await admin
        .from('profiles')
        .update({ search_paused: true, search_paused_at: now, search_paused_reason: HIDE_REASON })
        .eq('user_id', uid);
      // Stop showing the user's own listings.
      const { error: lErr } = await admin.from('listings').update({ is_active: false, is_paused: true }).eq('host_id', uid);
      if (pErr || lErr) {
        // Roll the flag back so the user is never left half-deleted while being told it failed.
        await admin.from('users').update({ is_deleted: false, deleted_at: null }).eq('id', uid);
        return json({ error: `Could not finish deleting account: ${(pErr || lErr)!.message}` }, 500);
      }
      // CTO-69 (Legal, Dec 11 2026): under-13 accounts are purged immediately, with no 30-day grace. Only when the purge is
      // armed (app_config.account_purge_enabled = true, set by migration 20261229250000 which is NOT APPLIED yet); otherwise
      // the account stays soft-deleted like any other. A purge failure never fails the deletion request itself.
      let purgedNow = false;
      try {
        const { data: flagRow } = await admin.from('app_config').select('value').eq('key', 'account_purge_enabled').maybeSingle();
        if (flagRow?.value === true) {
          const { data: u13 } = await admin.from('users').select('under_13').eq('id', uid).maybeSingle();
          if ((u13 as { under_13?: boolean } | null)?.under_13 === true) {
            const { data: pr } = await admin.rpc('purge_account', { p_user_id: uid });
            purgedNow = (pr as { purged?: boolean } | null)?.purged === true;
            if (purgedNow) {
              for (const bucket of ['profile-photos', 'license-documents', 'avatars', 'profile-images', 'documents', 'data-exports', 'chat-attachments']) {
                try {
                  const { data: objs } = await admin.storage.from(bucket).list(uid, { limit: 1000 });
                  const paths = (objs ?? []).filter((o: { id?: string | null }) => !!o.id).map((o: { name: string }) => `${uid}/${o.name}`);
                  if (paths.length) await admin.storage.from(bucket).remove(paths);
                } catch { /* best effort; the daily purge dry run lists leftovers */ }
              }
            }
          }
        }
      } catch (e) {
        console.error('under-13 immediate purge skipped:', (e as Error)?.message ?? e);
      }
      return json({ success: true, action, deletedAt: now, purgedNow, recoverUntil: purgedNow ? null : new Date(Date.parse(now) + RECOVERY_WINDOW_MS).toISOString() });
    }

    // recover
    if (!row.is_deleted) return json({ success: true, action, alreadyActive: true });
    if (row.deleted_at && Date.now() - Date.parse(row.deleted_at) >= RECOVERY_WINDOW_MS) {
      return json({ error: 'The 30-day recovery window has passed.', code: 'window_expired' }, 410);
    }
    const { error: rErr } = await admin.from('users').update({ is_deleted: false, deleted_at: null }).eq('id', uid);
    if (rErr) return json({ error: `Could not restore account: ${rErr.message}` }, 500);
    await admin
      .from('profiles')
      .update({ search_paused: false, search_paused_at: null, search_paused_reason: null })
      .eq('user_id', uid)
      .eq('search_paused_reason', HIDE_REASON);
    return json({ success: true, action });
  } catch (err: any) {
    console.error('delete-account error:', err);
    return json({ error: err?.message || 'Failed' }, 500);
  }
});
