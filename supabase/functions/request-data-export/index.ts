// request-data-export (verify_jwt = true)
// Builds a JSON export of the CALLER's own data (user id comes from the JWT only), stores it in the
// private `data-exports` bucket at <uid>/<requestId>.json and returns the request id. The app then calls
// get-data-export-link to mint a short-lived signed URL. No email is sent.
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

const RETENTION_SECONDS = 60 * 60 * 24 * 7; // archives kept 7 days
const RATE_LIMIT_MS = 24 * 60 * 60 * 1000;
const BUCKET = 'data-exports';

const PAGE_SIZE = 1000;

function jsonError(message: string, status = 400) {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

type Omission = { dataset: string; reason: string };

async function paginate(
  builder: (from: number, to: number) => any,
  dataset: string,
  omissions: Omission[],
): Promise<any[]> {
  const out: any[] = [];
  let from = 0;
  // Cap at 50k rows per dataset as a hard safety guard; record omission if hit.
  const HARD_CAP = 50000;
  while (out.length < HARD_CAP) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await builder(from, to);
    if (error) {
      omissions.push({ dataset, reason: `query error: ${error.message}` });
      return out;
    }
    if (!data || data.length === 0) return out;
    out.push(...data);
    if (data.length < PAGE_SIZE) return out;
    from += PAGE_SIZE;
  }
  omissions.push({ dataset, reason: `truncated at ${HARD_CAP} rows` });
  return out;
}

async function gatherUserData(userId: string) {
  const omissions: Omission[] = [];

  const safeSingle = async <T,>(p: PromiseLike<{ data: T | null; error: any }>, dataset: string) => {
    const { data, error } = await p;
    if (error) omissions.push({ dataset, reason: `query error: ${error.message}` });
    return data ?? null;
  };

  const [
    userRow,
    profile,
    subscription,
    memberships,
    matches,
    messages,
    notifications,
    listings,
    interestCards,
    boostHistory,
    savedListings,
    affiliateRefs,
    groupMessagesSent,
    propertyReviews,
    hostReviewsWritten,
    blocked,
    reportsFiled,
  ] = await Promise.all([
    safeSingle(supabase.from('users').select('*').eq('id', userId).maybeSingle(), 'user'),
    safeSingle(supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(), 'profile'),
    safeSingle(supabase.from('subscriptions').select('*').eq('user_id', userId).maybeSingle(), 'subscription'),
    paginate(
      (from, to) => supabase.from('group_members').select('*').eq('user_id', userId).range(from, to),
      'groupMemberships',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('matches').select('*').or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`).range(from, to),
      'matches',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('messages').select('*').eq('sender_id', userId).order('created_at', { ascending: false }).range(from, to),
      'messagesSent',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('notifications').select('*').eq('user_id', userId).order('created_at', { ascending: false }).range(from, to),
      'notifications',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('listings').select('*').eq('host_id', userId).range(from, to),
      'listings',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('interest_cards').select('*').or(`sender_id.eq.${userId},recipient_id.eq.${userId}`).range(from, to),
      'interestCards',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('boost_history').select('*').eq('host_id', userId).order('created_at', { ascending: false }).range(from, to),
      'boostHistory',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('saved_listings').select('*').eq('user_id', userId).range(from, to),
      'savedListings',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('affiliate_referrals').select('*').eq('referred_user_id', userId).range(from, to),
      'referralsAsReferredUser',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('group_messages').select('*').eq('sender_id', userId).order('created_at', { ascending: false }).range(from, to),
      'groupMessagesSent',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('property_reviews').select('*').eq('reviewer_id', userId).range(from, to),
      'propertyReviewsWritten',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('host_reviews').select('*').eq('reviewer_id', userId).range(from, to),
      'hostReviewsWritten',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('blocked_users').select('*').eq('blocker_id', userId).range(from, to),
      'blockedUsers',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('reports').select('id, reported_id, reported_type, reason, details, status, created_at').eq('reporter_id', userId).range(from, to),
      'reportsFiled',
      omissions,
    ),
  ]);

  let groups: any[] = [];
  const ids = (memberships as any[]).map((m) => m.group_id).filter(Boolean);
  if (ids.length > 0) {
    groups = await paginate(
      (from, to) => supabase.from('groups').select('*').in('id', ids).range(from, to),
      'groups',
      omissions,
    );
  }

  return {
    payload: {
      exportDate: new Date().toISOString(),
      userId,
      user: userRow,
      profile,
      subscription,
      groupMemberships: memberships,
      groups,
      matches,
      messagesSent: messages,
      notifications,
      listings,
      interestCards,
      boostHistory,
      savedListings,
      referralsAsReferredUser: affiliateRefs,
      groupMessagesSent,
      propertyReviewsWritten: propertyReviews,
      hostReviewsWritten,
      blockedUsers: blocked,
      reportsFiled,
      omissions,
    },
    omissions,
  };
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

    // Atomic rate-limit via cooldowns table. Try to insert a fresh cooldown;
    // on conflict, only overwrite if the existing one has expired. Use a
    // single statement to avoid TOCTOU.
    const cooldownExpiry = new Date(Date.now() + RATE_LIMIT_MS).toISOString();
    const { data: cooldown, error: cooldownErr } = await supabase
      .from('data_export_cooldowns')
      .upsert(
        { user_id: user.id, expires_at: cooldownExpiry },
        { onConflict: 'user_id', ignoreDuplicates: true },
      )
      .select('user_id')
      .maybeSingle();
    if (cooldownErr) {
      console.error('cooldown upsert failed', cooldownErr);
      return jsonError('Could not start export', 500);
    }
    if (!cooldown) {
      // A row already existed (insert was ignored). Check if it's stale.
      const { data: existing } = await supabase
        .from('data_export_cooldowns')
        .select('expires_at')
        .eq('user_id', user.id)
        .maybeSingle();
      if (existing && Date.parse(existing.expires_at) > Date.now()) {
        return jsonError('You already requested an export in the last 24 hours. Please wait before requesting another.', 429);
      }
      // Stale → refresh.
      const refresh = await supabase
        .from('data_export_cooldowns')
        .update({ expires_at: cooldownExpiry })
        .eq('user_id', user.id)
        .lt('expires_at', new Date().toISOString())
        .select('user_id')
        .maybeSingle();
      if (!refresh.data) {
        return jsonError('You already requested an export in the last 24 hours. Please wait before requesting another.', 429);
      }
    }

    const insertRes = await supabase
      .from('data_export_requests')
      .insert({ user_id: user.id, status: 'pending' })
      .select('id, created_at')
      .single();
    if (insertRes.error || !insertRes.data) {
      console.error('export request insert failed', insertRes.error);
      return jsonError('Could not record export request', 500);
    }
    const requestId: string = insertRes.data.id;

    try {
      const { payload, omissions } = await gatherUserData(user.id);
      const json = JSON.stringify(payload, null, 2);
      const bytes = new TextEncoder().encode(json);
      const sizeBytes = bytes.byteLength;

      const path = `${user.id}/${requestId}.json`;
      const upload = await supabase.storage
        .from(BUCKET)
        .upload(path, bytes, { contentType: 'application/json', upsert: true });
      if (upload.error) throw upload.error;

      const archiveExpires = new Date(Date.now() + RETENTION_SECONDS * 1000);

      await supabase
        .from('data_export_requests')
        .update({
          status: omissions.length > 0 ? 'partial' : 'completed',
          archive_path: path,
          archive_size_bytes: sizeBytes,
          omissions: omissions.length > 0 ? omissions : null,
          completed_at: new Date().toISOString(),
          expires_at: archiveExpires.toISOString(),
        })
        .eq('id', requestId);

      return new Response(
        JSON.stringify({
          success: true,
          requestId,
          status: omissions.length > 0 ? 'partial' : 'completed',
          sizeBytes,
          omissions,
          archiveExpiresAt: archiveExpires.toISOString(),
        }),
        { headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
      );
    } catch (err: any) {
      console.error('export build failed', err);
      await supabase
        .from('data_export_requests')
        .update({ status: 'failed', error_message: String(err?.message || err) })
        .eq('id', requestId);
      // A failed build must not lock the user out for 24h.
      await supabase.from('data_export_cooldowns').delete().eq('user_id', user.id);
      return jsonError(`Could not build export: ${err?.message || 'unknown error'}`, 500);
    }
  } catch (err: any) {
    console.error('request-data-export error:', err);
    return jsonError(err?.message || 'Failed', 500);
  }
});
