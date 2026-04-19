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

const LINK_TTL_SECONDS = 60 * 10; // short-lived: 10 min
const BUCKET = 'data-exports';

function jsonError(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return jsonError('Method not allowed', 405);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return jsonError('Missing authorization', 401);

    const { data: { user }, error: authError } = await supabase.auth.getUser(
      authHeader.replace('Bearer ', ''),
    );
    if (authError || !user) return jsonError('Unauthorized', 401);

    const { requestId } = await req.json();
    if (!requestId || typeof requestId !== 'string') return jsonError('requestId is required');

    const { data: row, error } = await supabase
      .from('data_export_requests')
      .select('id, user_id, status, archive_path, expires_at')
      .eq('id', requestId)
      .maybeSingle();
    if (error || !row) return jsonError('Export not found', 404);
    if (row.user_id !== user.id) return jsonError('Forbidden', 403);
    if (!row.archive_path) return jsonError('Export is not ready', 409);
    if (!['completed', 'partial'].includes(row.status)) {
      return jsonError(`Export is ${row.status}`, 409);
    }
    if (row.expires_at && Date.parse(row.expires_at) < Date.now()) {
      return jsonError('Export archive has expired. Please request a new one.', 410);
    }

    const signed = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(row.archive_path, LINK_TTL_SECONDS);
    if (signed.error || !signed.data?.signedUrl) {
      console.error('signed url mint failed', signed.error);
      return jsonError('Could not generate download link', 500);
    }

    return new Response(
      JSON.stringify({
        url: signed.data.signedUrl,
        expiresInSeconds: LINK_TTL_SECONDS,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
    );
  } catch (err: any) {
    console.error('get-data-export-link error:', err);
    return jsonError(err?.message || 'Failed', 500);
  }
});
