// purge-deleted-accounts: permanently removes accounts deleted more than 30 days ago (fix list Dec 7 2026, item 6).
// CTO-69 (Dec 29 2026): calls purge_account (migration 20261229250000, NOT APPLIED), which keeps a "Deleted User" shell so the
// other party's chats survive, retains minimal billing/consent records, hashed ban tombstones and the deletion audit, and skips
// legal holds. Under-13 accounts are due immediately. Nothing is purged unless app_config.account_purge_enabled is true AND
// PURGE_ENABLED=true AND the body says {"dryRun": false}. Storage files are removed only after purge_account reports purged.
// Needs migration draft 84 (accounts_due_for_purge, purge_prepare_user). Scheduled daily by draft 84 once the Vault secret exists.
// Auth: service-role key or CRON_SECRET (verifyCronAuth). Body: { dryRun?: boolean, limit?: number }.
// DRY RUN IS THE DEFAULT. A real purge needs { "dryRun": false } AND the function secret PURGE_ENABLED=true, so a stray call
// cannot delete anything. Retention questions (bookings, payments, reports) are for Legal before arming it.
// Per account: 1) delete the person's files (folder = user id, including sub-folders such as thumbnails/)
// 2) purge_prepare_user (clears the remaining NO ACTION references) 3) auth.admin.deleteUser (cascades to public.users and ~56 tables).
// Failures are logged per account and do not stop the run.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyCronAuth, jsonResponse, errorResponse } from '../_shared/pi-utils.ts';

const BUCKETS = ['profile-photos', 'license-documents', 'avatars', 'profile-images', 'documents', 'data-exports', 'report-evidence', 'chat-attachments'];
const MAX_FILES_PER_USER = 5000;

type Admin = ReturnType<typeof createClient>;

/** All file paths under a folder, walking sub-folders (storage list returns folders as entries without an id). */
async function listFiles(admin: Admin, bucket: string, folder: string, depth = 0): Promise<string[]> {
  if (depth > 4) return [];
  const out: string[] = [];
  for (let offset = 0; offset < MAX_FILES_PER_USER; offset += 100) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100, offset });
    if (error || !data || data.length === 0) break;
    for (const o of data) {
      const path = `${folder}/${o.name}`;
      if (o.id) out.push(path);
      else out.push(...(await listFiles(admin, bucket, path, depth + 1)));
    }
    if (data.length < 100) break;
  }
  return out;
}

async function removeFolder(admin: Admin, bucket: string, folder: string): Promise<number> {
  const paths = await listFiles(admin, bucket, folder);
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    const { error } = await admin.storage.from(bucket).remove(chunk);
    if (error) throw new Error(`storage ${bucket}: ${error.message}`);
    removed += chunk.length;
  }
  return removed;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);
  const body = await req.json().catch(() => ({}));
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 50);
  const armed = body.dryRun === false && Deno.env.get('PURGE_ENABLED') === 'true';
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // Dry runs list candidates even while the DB flag is off, and say whether arming would purge them.
  const { data: flagRow } = await admin.from('app_config').select('value').eq('key', 'account_purge_enabled').maybeSingle();
  const dbFlagOn = flagRow?.value === true;
  // CTO-69: while the DB flag is off, return before listing or touching any account, whatever PURGE_ENABLED or dryRun say.
  if (!dbFlagOn) {
    console.log(JSON.stringify({ event: 'purge_run', disabled: true, dbFlagOn }));
    return jsonResponse({ disabled: true, dbFlagOn, dryRun: true, count: 0, results: [] });
  }
  const { data: due, error } = armed
    ? await admin.rpc('accounts_due_for_purge', { p_limit: limit })
    : await admin.rpc('accounts_due_for_purge_preview', { p_limit: limit });
  if (error) return errorResponse(error.message, 500);

  const results: Record<string, unknown>[] = [];
  for (const row of (due ?? []) as { user_id: string; deleted_at: string }[]) {
    const id = row.user_id;
    if (!armed) {
      const r = row as { deleted_at: string; under_13?: boolean; legal_hold?: boolean; paid_plan?: boolean };
      results.push({ user_id: id, deleted_at: r.deleted_at, under_13: !!r.under_13, legal_hold: !!r.legal_hold, paid_plan: !!r.paid_plan,
        action: !dbFlagOn ? 'would not purge (account_purge_enabled is off)' : (r.legal_hold || r.paid_plan) ? 'would skip' : 'would purge (dry run)' });
      continue;
    }
    try {
      const { data: prep, error: prepErr } = await admin.rpc('purge_account', { p_user_id: id });
      if (prepErr) throw new Error(`purge: ${prepErr.message}`);
      const pr = (prep ?? {}) as { purged?: boolean; skipped?: string; already_purged?: boolean };
      if (!pr.purged) { results.push({ user_id: id, purged: false, skipped: pr.skipped ?? (pr.already_purged ? 'already_purged' : 'unknown') }); continue; }
      let files = 0;
      for (const b of BUCKETS) files += await removeFolder(admin, b, id);
      results.push({ user_id: id, purged: true, files });
    } catch (e) {
      console.error('purge failed for', id, e);
      results.push({ user_id: id, purged: false, error: String((e as Error)?.message ?? e) });
    }
  }
  console.log(JSON.stringify({ event: 'purge_run', dryRun: !armed, dbFlagOn, due: results.length }));
  return jsonResponse({ dryRun: !armed, dbFlagOn, count: results.length, results });
});
