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
const EMAIL_LINK_TTL_SECONDS = 60 * 30;     // 30 min link in email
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
  ] = await Promise.all([
    safeSingle(supabase.from('users').select('*').eq('id', userId).maybeSingle(), 'user'),
    safeSingle(supabase.from('profiles').select('*').eq('user_id', userId).maybeSingle(), 'profile'),
    safeSingle(supabase.from('subscriptions').select('*').eq('user_id', userId).maybeSingle(), 'subscription'),
    paginate(
      (from, to) => supabase.from('group_members').select('group_id, role, joined_at').eq('user_id', userId).range(from, to),
      'groupMemberships',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('matches').select('*').or(`user_id_1.eq.${userId},user_id_2.eq.${userId}`).range(from, to),
      'matches',
      omissions,
    ),
    paginate(
      (from, to) => supabase.from('messages').select('*').or(`sender_id.eq.${userId},recipient_id.eq.${userId}`).range(from, to),
      'messages',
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
      (from, to) => supabase.from('affiliate_referrals').select('*').eq('referrer_id', userId).range(from, to),
      'affiliateReferrals',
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
      messages,
      notifications,
      listings,
      interestCards,
      boostHistory,
      savedListings,
      affiliateReferrals: affiliateRefs,
      omissions,
    },
    omissions,
  };
}

async function sendExportEmail(to: string, signedUrl: string, expiresAt: Date, sizeBytes: number) {
  const apiKey = Deno.env.get('RESEND_API_KEY');
  if (!apiKey) {
    console.warn('RESEND_API_KEY not set — skipping export email');
    return false;
  }
  const sizeMb = (sizeBytes / (1024 * 1024)).toFixed(2);
  const html = `
    <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;max-width:560px;margin:0 auto;padding:32px;">
      <div style="text-align:center;margin-bottom:32px;">
        <h1 style="color:#1a1a2e;font-size:28px;margin:0;">Rhome</h1>
      </div>
      <div style="background:#f9fafb;border-radius:16px;padding:32px;">
        <h2 style="color:#1a1a2e;font-size:22px;margin:0 0 12px;">Your data export is ready</h2>
        <p style="color:#4b5563;font-size:15px;line-height:1.6;margin:0 0 16px;">
          You requested a copy of your Rhome data. Your archive (${sizeMb} MB) is ready to download.
        </p>
        <p style="color:#6b7280;font-size:13px;margin:0 0 20px;">This download link expires in 30 minutes. You can request a fresh link any time from Settings → Download your data within 7 days.</p>
        <a href="${signedUrl}" style="display:inline-block;background:#FF6B6B;color:#fff;text-decoration:none;padding:14px 32px;border-radius:12px;font-weight:700;font-size:15px;">
          Download archive
        </a>
        <p style="color:#9ca3af;font-size:12px;margin:24px 0 0;">If you didn't request this, you can ignore this email — your data hasn't been shared.</p>
      </div>
      <p style="color:#9ca3af;font-size:11px;text-align:center;margin:24px 0 0;">Always Rhome Inc. · hello@rhomeapp.io</p>
    </div>`;
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      from: 'Rhome <noreply@rhomeapp.io>',
      to,
      subject: 'Your Rhome data export is ready',
      html,
    }),
  });
  if (!res.ok) {
    console.error('Export email send failed:', await res.text());
    return false;
  }
  return true;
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

      const signed = await supabase.storage
        .from(BUCKET)
        .createSignedUrl(path, EMAIL_LINK_TTL_SECONDS);
      if (signed.error || !signed.data?.signedUrl) throw signed.error || new Error('Signed URL failed');
      const emailSignedUrl = signed.data.signedUrl;
      const linkExpires = new Date(Date.now() + EMAIL_LINK_TTL_SECONDS * 1000);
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

      if (user.email) {
        await sendExportEmail(user.email, emailSignedUrl, linkExpires, sizeBytes);
      }

      return new Response(
        JSON.stringify({
          success: true,
          requestId,
          status: omissions.length > 0 ? 'partial' : 'completed',
          sizeBytes,
          omissions,
          emailedTo: user.email ?? null,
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
      return jsonError(`Could not build export: ${err?.message || 'unknown error'}`, 500);
    }
  } catch (err: any) {
    console.error('request-data-export error:', err);
    return jsonError(err?.message || 'Failed', 500);
  }
});
