import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS_HEADERS, errorResponse, jsonResponse, verifyCronAuth } from '../_shared/pi-utils.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';

// Wait at least this many minutes after the previous attempt before retrying.
// Keeps us from hammering Resend during a sustained outage.
const RETRY_AFTER_MINUTES = 5;
// Hard cap so a permanently bad row eventually stops being retried.
const MAX_ATTEMPTS = 5;
// Hard cap on rows processed per invocation (cron tick).
const BATCH_LIMIT = 50;

Deno.serve(async (req) => {
  // Affiliate program ON HOLD until counsel clears it (Legal memo row 12). Deployed copy only runs if the env var is set to 'true'.
  if (Deno.env.get('AFFILIATE_PROGRAM_ENABLED') !== 'true') {
    return new Response(JSON.stringify({ error: 'gone', message: 'The affiliate program is on hold.' }), { status: 410, headers: { 'Content-Type': 'application/json' } });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);
  const now = new Date();
  const cutoffIso = new Date(now.getTime() - RETRY_AFTER_MINUTES * 60 * 1000).toISOString();

  // Pick up rows that are queued or previously failed, that still have
  // attempts left, and whose last attempt (if any) is older than our cutoff.
  // `last_attempt_at IS NULL` covers queued rows that have never been tried.
  const { data: rows, error: queryErr } = await supabase
    .from('affiliate_payout_emails')
    .select('id, recipient_email, subject, html_body, attempts, last_attempt_at, status')
    .in('status', ['queued', 'failed'])
    .lt('attempts', MAX_ATTEMPTS)
    .or(`last_attempt_at.is.null,last_attempt_at.lt.${cutoffIso}`)
    .order('last_attempt_at', { ascending: true, nullsFirst: true })
    .limit(BATCH_LIMIT);

  if (queryErr) return errorResponse(`Query failed: ${queryErr.message}`, 500);
  if (!rows || rows.length === 0) {
    return jsonResponse({ processed: 0, sent: 0, failed: 0, skipped: 0 });
  }

  if (!RESEND_API_KEY) {
    return jsonResponse({
      processed: 0,
      skipped: rows.length,
      message: 'RESEND_API_KEY not configured; skipping retry batch.',
    });
  }

  let sent = 0;
  let failed = 0;
  const results: Array<Record<string, unknown>> = [];

  for (const row of rows) {
    const attemptedAt = new Date().toISOString();
    const nextAttempts = (row.attempts || 0) + 1;

    try {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: 'Rhome <noreply@rhomeapp.io>',
          to: row.recipient_email,
          subject: row.subject,
          html: row.html_body,
        }),
      });

      if (resendRes.ok) {
        const providerJson = await resendRes.json().catch(() => ({} as any));
        await supabase
          .from('affiliate_payout_emails')
          .update({
            status: 'sent',
            attempts: nextAttempts,
            last_attempt_at: attemptedAt,
            sent_at: attemptedAt,
            provider_message_id: providerJson?.id || null,
            error: null,
          })
          .eq('id', row.id);
        sent++;
        results.push({ id: row.id, action: 'sent', attempts: nextAttempts });
      } else {
        const errText = (await resendRes.text()).slice(0, 1000);
        await supabase
          .from('affiliate_payout_emails')
          .update({
            status: 'failed',
            attempts: nextAttempts,
            last_attempt_at: attemptedAt,
            error: `Resend ${resendRes.status}: ${errText}`,
          })
          .eq('id', row.id);
        failed++;
        results.push({ id: row.id, action: 'failed', attempts: nextAttempts });
      }
    } catch (err: any) {
      const msg = (err?.message || String(err)).slice(0, 1000);
      await supabase
        .from('affiliate_payout_emails')
        .update({
          status: 'failed',
          attempts: nextAttempts,
          last_attempt_at: attemptedAt,
          error: `Network error: ${msg}`,
        })
        .eq('id', row.id);
      failed++;
      results.push({ id: row.id, action: 'network_error', attempts: nextAttempts });
    }
  }

  return jsonResponse({
    processed: rows.length,
    sent,
    failed,
    retry_after_minutes: RETRY_AFTER_MINUTES,
    max_attempts: MAX_ATTEMPTS,
    results,
  });
});
