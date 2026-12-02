// Lets a signed-in user delete their own data export archives (privacy: exports are personal data).
// Scope: only objects under `${user.id}/` in the private data-exports bucket and that user's own
// data_export_requests rows. No other user's data can be touched.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
);

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const BUCKET = 'data-exports';

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing authorization' }, 401);
    const { data: { user }, error: authError } = await supabase.auth.getUser(authHeader.replace('Bearer ', ''));
    if (authError || !user) return json({ error: 'Unauthorized' }, 401);

    const { data: rows, error: rowsErr } = await supabase
      .from('data_export_requests')
      .select('id, archive_path')
      .eq('user_id', user.id);
    if (rowsErr) return json({ error: 'Could not look up your exports' }, 500);

    const prefix = `${user.id}/`;
    const paths = (rows || [])
      .map((r: any) => r.archive_path as string | null)
      .filter((p): p is string => !!p && p.startsWith(prefix));

    let removed = 0;
    if (paths.length) {
      const rm = await supabase.storage.from(BUCKET).remove(paths);
      if (rm.error) { console.error('export remove failed', rm.error); return json({ error: 'Could not delete the export file' }, 500); }
      removed = rm.data?.length ?? 0;
    }
    const del = await supabase.from('data_export_requests').delete().eq('user_id', user.id);
    if (del.error) { console.error('export row delete failed', del.error); return json({ error: 'Could not delete the export record' }, 500); }
    return json({ success: true, files_removed: removed, requests_removed: (rows || []).length });
  } catch (e) {
    console.error('delete-data-export error', e);
    return json({ error: 'Something went wrong' }, 500);
  }
});
