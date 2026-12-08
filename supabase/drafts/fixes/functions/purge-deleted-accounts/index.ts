// purge-deleted-accounts: permanently removes accounts deleted more than 30 days ago (fix list Dec 7 2026, item 6).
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

  const { data: due, error } = await admin.rpc('accounts_due_for_purge', { p_limit: limit });
  if (error) return errorResponse(error.message, 500);

  const results: Record<string, unknown>[] = [];
  for (const row of (due ?? []) as { user_id: string; deleted_at: string }[]) {
    const id = row.user_id;
    if (!armed) { results.push({ user_id: id, deleted_at: row.deleted_at, action: 'would purge (dry run)' }); continue; }
    try {
      let files = 0;
      for (const b of BUCKETS) files += await removeFolder(admin, b, id);
      const { data: prep, error: prepErr } = await admin.rpc('purge_prepare_user', { p_user_id: id });
      if (prepErr) throw new Error(`prepare: ${prepErr.message}`);
      const { error: delErr } = await admin.auth.admin.deleteUser(id);
      if (delErr) throw new Error(`delete: ${delErr.message}`);
      results.push({ user_id: id, purged: true, files, cleared: (prep as { cleared?: unknown })?.cleared ?? {} });
    } catch (e) {
      console.error('purge failed for', id, e);
      results.push({ user_id: id, purged: false, error: String((e as Error)?.message ?? e) });
    }
  }
  console.log(JSON.stringify({ event: 'purge_run', dryRun: !armed, due: results.length }));
  return jsonResponse({ dryRun: !armed, count: results.length, results });
});
