// purge-deleted-accounts (DRAFT - not deployed, no schedule). Permanently removes accounts deleted more than 30 days ago.
// Auth: service-role key or CRON_SECRET (verifyCronAuth). Body: { dryRun?: boolean, limit?: number }.
// DRY RUN IS THE DEFAULT. A real purge needs { "dryRun": false } AND the env var PURGE_ENABLED=true, so a stray call cannot delete anything.
// Needs draft migration 10 (accounts_due_for_purge, purge_prepare_user).
// Steps per account: 1) list + delete the user's files in storage (folder = user id) 2) purge_prepare_user (clears NO ACTION references)
// 3) auth.admin.deleteUser (cascades to users and ~56 tables). Failures are logged per account and do not stop the run.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { verifyCronAuth, jsonResponse, errorResponse } from '../_shared/pi-utils.ts';

// Buckets where files live under "<user id>/..." (see 01_storage_profile_photos.sql and the older buckets).
const BUCKETS = ['profile-photos', 'license-documents', 'avatars', 'profile-images', 'documents', 'data-exports', 'report-evidence', 'chat-attachments', 'chat-media'];

async function removeFolder(admin: ReturnType<typeof createClient>, bucket: string, folder: string): Promise<number> {
  let removed = 0;
  for (let page = 0; page < 50; page++) {
    const { data, error } = await admin.storage.from(bucket).list(folder, { limit: 100 });
    if (error || !data || data.length === 0) break;
    const paths = data.filter((o) => o.id).map((o) => `${folder}/${o.name}`);
    if (paths.length === 0) break;
    const { error: rmErr } = await admin.storage.from(bucket).remove(paths);
    if (rmErr) break;
    removed += paths.length;
    if (data.length < 100) break;
  }
  return removed;
}

Deno.serve(async (req) => {
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);
  const body = await req.json().catch(() => ({}));
  const limit = Math.min(Math.max(Number(body.limit) || 20, 1), 50);
  const armed = body.dryRun === false && Deno.env.get('PURGE_ENABLED') === 'true';
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: due, error } = await admin.rpc('accounts_due_for_purge', { p_limit: limit });
  if (error) return errorResponse(error.message, 500);

  const results: Record<string, unknown>[] = [];
  for (const row of due ?? []) {
    const id = row.user_id as string;
    if (!armed) { results.push({ user_id: id, deleted_at: row.deleted_at, action: 'would purge (dry run)' }); continue; }
    try {
      let files = 0;
      for (const b of BUCKETS) files += await removeFolder(admin, b, id);
      const { data: prep, error: prepErr } = await admin.rpc('purge_prepare_user', { p_user_id: id });
      if (prepErr) throw new Error(`prepare: ${prepErr.message}`);
      const { error: delErr } = await admin.auth.admin.deleteUser(id);
      if (delErr) throw new Error(`delete: ${delErr.message}`);
      results.push({ user_id: id, purged: true, files, cleared: (prep as any)?.cleared ?? {} });
    } catch (e) {
      console.error('purge failed for', id, e);
      results.push({ user_id: id, purged: false, error: String((e as Error).message ?? e) });
    }
  }
  return jsonResponse({ dryRun: !armed, count: results.length, results });
});
