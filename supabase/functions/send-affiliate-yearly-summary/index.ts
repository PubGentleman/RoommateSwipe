import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { CORS_HEADERS, errorResponse, jsonResponse, verifyCronAuth } from '../_shared/pi-utils.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SUPABASE_SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') || '';

const PLAN_LABELS: Record<string, string> = {
  plus: 'Renter Plus',
  elite: 'Renter Elite',
  starter: 'Host Starter',
  pro: 'Host Pro',
  business: 'Host Business',
  agent_starter: 'Agent Starter',
  agent_pro: 'Agent Pro',
  agent_business: 'Agent Business',
};

const methodLabel = (m: string | null) => {
  if (m === 'paypal') return 'PayPal';
  if (m === 'bank_transfer') return 'Bank Transfer';
  if (m === 'in_app_credit') return 'In-App Credit';
  return '—';
};

const fmtMoney = (n: number) => `$${(Math.round((n || 0) * 100) / 100).toFixed(2)}`;

const escapeHtml = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

interface SummaryPayout {
  paid_at: string;
  amount: number;
  method: string | null;
  reference: string;
  referral_count: number;
}

const buildSummaryHtml = (params: {
  recipientName: string;
  year: number;
  totalPaid: number;
  totalReferrals: number;
  payouts: SummaryPayout[];
}) => {
  const greetName = params.recipientName ? params.recipientName.split(/\s+/)[0] : 'there';

  const rows = params.payouts.length
    ? params.payouts
        .map((p) => {
          const date = p.paid_at
            ? new Date(p.paid_at).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              })
            : '—';
          return `
            <tr>
              <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 13px; color: #1a1a2e;">${escapeHtml(date)}</td>
              <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 12px; color: #6b7280;">${escapeHtml(methodLabel(p.method))}</td>
              <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; font-size: 12px; color: #6b7280;">${p.referral_count || 0}</td>
              <td style="padding: 10px 0; border-bottom: 1px solid #f3f4f6; text-align: right; font-size: 13px; font-weight: 700; color: #16a34a;">${fmtMoney(p.amount)}</td>
            </tr>`;
        })
        .join('')
    : `<tr><td colspan="4" style="padding: 16px 0; color: #6b7280; font-size: 13px; text-align: center;">No payouts on record for this year.</td></tr>`;

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; padding: 32px; color: #1a1a2e;">
      <div style="text-align: center; margin-bottom: 28px;">
        <h1 style="color: #1a1a2e; font-size: 28px; margin: 0;">Rhome</h1>
        <p style="color: #6b7280; font-size: 14px; margin: 4px 0 0;">${escapeHtml(String(params.year))} Affiliate Payout Summary</p>
      </div>
      <div style="background: #f9fafb; border-radius: 16px; padding: 28px;">
        <p style="margin: 0 0 8px; font-size: 15px; color: #1a1a2e;">Hi ${escapeHtml(greetName)},</p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #4b5563;">
          Here's a one-page summary of every Rhome affiliate payout you received in ${escapeHtml(String(params.year))}. Keep this for your tax records — it shows the same totals you can see in your affiliate dashboard.
        </p>

        <div style="background: white; border-radius: 12px; padding: 20px; border: 1px solid #fde68a;">
          <div style="font-size: 11px; font-weight: 700; color: #9ca3af; letter-spacing: 1.2px;">${escapeHtml(String(params.year))} TOTAL PAID</div>
          <div style="font-size: 30px; font-weight: 800; color: #16a34a; margin: 4px 0 14px;">${fmtMoney(params.totalPaid)}</div>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr>
              <td style="padding: 6px 0; color: #6b7280;">Payouts</td>
              <td style="padding: 6px 0; text-align: right; color: #1a1a2e; font-weight: 500;">${params.payouts.length}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #6b7280; border-top: 1px solid #f3f4f6;">Referrals paid</td>
              <td style="padding: 6px 0; text-align: right; color: #1a1a2e; font-weight: 500; border-top: 1px solid #f3f4f6;">${params.totalReferrals}</td>
            </tr>
          </table>
        </div>

        <h3 style="font-size: 13px; font-weight: 700; color: #6b7280; letter-spacing: 0.5px; text-transform: uppercase; margin: 24px 0 8px;">
          Payouts in ${escapeHtml(String(params.year))}
        </h3>
        <table style="width: 100%; border-collapse: collapse;">
          <thead>
            <tr>
              <th style="text-align: left; font-size: 11px; color: #9ca3af; letter-spacing: 0.5px; padding-bottom: 6px; font-weight: 600;">DATE</th>
              <th style="text-align: left; font-size: 11px; color: #9ca3af; letter-spacing: 0.5px; padding-bottom: 6px; font-weight: 600;">METHOD</th>
              <th style="text-align: left; font-size: 11px; color: #9ca3af; letter-spacing: 0.5px; padding-bottom: 6px; font-weight: 600;">REFERRALS</th>
              <th style="text-align: right; font-size: 11px; color: #9ca3af; letter-spacing: 0.5px; padding-bottom: 6px; font-weight: 600;">AMOUNT</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>

        <p style="margin: 24px 0 0; font-size: 12px; color: #9ca3af; line-height: 1.5;">
          This is not an official tax form. Rhome doesn't withhold taxes from affiliate payouts, so you may need to report this income yourself. To stop receiving these yearly summaries, turn off "Yearly payout summary" in your notification preferences.
        </p>
      </div>
      <p style="color: #9ca3af; font-size: 11px; text-align: center; margin: 24px 0 0;">
        Always Rhome Inc. &middot; hello@rhomeapp.io
      </p>
    </div>
  `;
};

interface PayoutRow {
  id: string;
  affiliate_id: string;
  amount: number | null;
  method: string | null;
  reference: string | null;
  paid_at: string;
}

Deno.serve(async (req) => {
  // Affiliate program ON HOLD until counsel clears it (Legal memo row 12). Deployed copy only runs if the env var is set to 'true'.
  if (Deno.env.get('AFFILIATE_PROGRAM_ENABLED') !== 'true') {
    return new Response(JSON.stringify({ error: 'gone', message: 'The affiliate program is on hold.' }), { status: 410, headers: { 'Content-Type': 'application/json' } });
  }
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS_HEADERS });
  if (!verifyCronAuth(req)) return errorResponse('Unauthorized', 401);

  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_KEY);

  let body: { year?: number; dryRun?: boolean } = {};
  try {
    body = await req.json();
  } catch (_) {
    body = {};
  }

  const year = Number.isFinite(body.year as number) && (body.year as number) > 2000
    ? Math.floor(body.year as number)
    : new Date().getUTCFullYear() - 1;
  const dryRun = !!body.dryRun;

  const yearStart = new Date(Date.UTC(year, 0, 1)).toISOString();
  const yearEnd = new Date(Date.UTC(year + 1, 0, 1)).toISOString();

  // Pull all payouts in the target year, grouped by affiliate.
  const { data: payouts, error: payoutsErr } = await supabase
    .from('affiliate_payouts')
    .select('id, affiliate_id, amount, method, reference, paid_at')
    .gte('paid_at', yearStart)
    .lt('paid_at', yearEnd)
    .order('paid_at', { ascending: true });

  if (payoutsErr) return errorResponse(`Could not load payouts: ${payoutsErr.message}`, 500);

  if (!payouts || payouts.length === 0) {
    return jsonResponse({ year, processed: 0, sent: 0, skipped: 0, message: 'No payouts found for the target year.' });
  }

  const byAffiliate = new Map<string, PayoutRow[]>();
  for (const p of payouts as PayoutRow[]) {
    const list = byAffiliate.get(p.affiliate_id) || [];
    list.push(p);
    byAffiliate.set(p.affiliate_id, list);
  }

  const affiliateIds = Array.from(byAffiliate.keys());

  const { data: affiliates, error: affErr } = await supabase
    .from('affiliates')
    .select('id, user_id, status, paypal_email')
    .in('id', affiliateIds)
    .eq('status', 'active');

  if (affErr) return errorResponse(`Could not load affiliates: ${affErr.message}`, 500);
  if (!affiliates || affiliates.length === 0) {
    return jsonResponse({ year, processed: 0, sent: 0, skipped: payouts.length, message: 'No active affiliates with payouts.' });
  }

  interface AffiliateRow {
    id: string;
    user_id: string;
    paypal_email: string | null;
  }
  interface UserRow {
    id: string;
    email: string | null;
    full_name: string | null;
    notification_preferences: Record<string, unknown> | null;
  }
  interface ExistingSummaryRow {
    affiliate_id: string;
    status: string;
  }

  const affiliateRows = affiliates as AffiliateRow[];
  const userIds = affiliateRows.map((a) => a.user_id);
  const { data: users } = await supabase
    .from('users')
    .select('id, email, full_name, notification_preferences')
    .in('id', userIds);
  const userMap = new Map<string, UserRow>(
    ((users || []) as UserRow[]).map((u) => [u.id, u])
  );

  const { data: existingSummaries } = await supabase
    .from('affiliate_payout_emails')
    .select('affiliate_id, status')
    .eq('email_kind', 'yearly_summary')
    .eq('summary_year', year)
    .in('affiliate_id', affiliateIds);
  const existingByAffiliate = new Map<string, string>(
    ((existingSummaries || []) as ExistingSummaryRow[]).map((row) => [row.affiliate_id, row.status])
  );

  // Pull paid referral counts per affiliate for the year (single query).
  const { data: refsRows } = await supabase
    .from('affiliate_referrals')
    .select('affiliate_id, payout_id')
    .gte('paid_at', yearStart)
    .lt('paid_at', yearEnd)
    .in('affiliate_id', affiliateIds)
    .not('payout_id', 'is', null);
  const referralCountByPayout = new Map<string, number>();
  const referralCountByAffiliate = new Map<string, number>();
  for (const r of (refsRows || []) as Array<{ affiliate_id: string; payout_id: string | null }>) {
    if (r.payout_id) {
      referralCountByPayout.set(r.payout_id, (referralCountByPayout.get(r.payout_id) || 0) + 1);
    }
    referralCountByAffiliate.set(
      r.affiliate_id,
      (referralCountByAffiliate.get(r.affiliate_id) || 0) + 1
    );
  }

  let queued = 0;
  let sent = 0;
  let skippedOptOut = 0;
  let skippedNoEmail = 0;
  let skippedAlreadySent = 0;
  let failed = 0;
  const results: Array<Record<string, unknown>> = [];

  for (const aff of affiliateRows) {
    const affPayouts = (byAffiliate.get(aff.id) || []).slice().sort(
      (a, b) => new Date(a.paid_at).getTime() - new Date(b.paid_at).getTime()
    );
    if (affPayouts.length === 0) continue;

    const existing = existingByAffiliate.get(aff.id);
    if (existing === 'sent' || existing === 'queued') {
      skippedAlreadySent++;
      results.push({ affiliateId: aff.id, action: 'skipped_already_sent', status: existing });
      continue;
    }

    const u = userMap.get(aff.user_id);
    const prefs: Record<string, unknown> = u?.notification_preferences || {};
    if (prefs.affiliateYearlySummary === false) {
      skippedOptOut++;
      results.push({ affiliateId: aff.id, action: 'skipped_opted_out' });
      continue;
    }

    const recipient = (u?.email || aff.paypal_email || '').trim();
    if (!recipient) {
      skippedNoEmail++;
      results.push({ affiliateId: aff.id, action: 'skipped_no_email' });
      continue;
    }

    const totalPaid =
      Math.round(affPayouts.reduce((sum, p) => sum + (p.amount || 0), 0) * 100) / 100;
    const summaryPayouts: SummaryPayout[] = affPayouts.map((p) => ({
      paid_at: p.paid_at,
      amount: Math.round(((p.amount as number) || 0) * 100) / 100,
      method: p.method,
      reference: p.reference || p.id,
      referral_count: referralCountByPayout.get(p.id) || 0,
    }));
    const totalReferrals = referralCountByAffiliate.get(aff.id) || 0;

    const html = buildSummaryHtml({
      recipientName: u?.full_name || '',
      year,
      totalPaid,
      totalReferrals,
      payouts: summaryPayouts,
    });
    const subject = `Rhome ${year} Payout Summary`;

    if (dryRun) {
      results.push({
        affiliateId: aff.id,
        action: 'dry_run',
        recipient,
        totalPaid,
        payoutCount: summaryPayouts.length,
      });
      continue;
    }

    // Anchor the email row to the most recent payout in the year (table requires
    // payout_id NOT NULL). The unique partial index on (affiliate_id, summary_year)
    // prevents duplicate yearly summaries.
    const anchorPayout = affPayouts[affPayouts.length - 1];

    const { data: emailRow, error: insertError } = await supabase
      .from('affiliate_payout_emails')
      .insert({
        payout_id: anchorPayout.id,
        affiliate_id: aff.id,
        recipient_email: recipient,
        subject,
        html_body: html,
        status: 'queued',
        attempts: 0,
        email_kind: 'yearly_summary',
        summary_year: year,
      })
      .select()
      .single();

    if (insertError || !emailRow) {
      // The unique index will surface as a duplicate error — treat that as
      // "already sent" so we don't retry forever.
      const msg = insertError?.message || 'insert failed';
      if (msg.toLowerCase().includes('duplicate') || msg.includes('uniq_affiliate_yearly_summary')) {
        skippedAlreadySent++;
        results.push({ affiliateId: aff.id, action: 'skipped_duplicate_row' });
      } else {
        failed++;
        results.push({ affiliateId: aff.id, action: 'insert_failed', error: msg });
      }
      continue;
    }

    queued++;

    if (!RESEND_API_KEY) {
      await supabase
        .from('affiliate_payout_emails')
        .update({
          attempts: 1,
          last_attempt_at: new Date().toISOString(),
          error: 'RESEND_API_KEY not configured; queued for retry job.',
        })
        .eq('id', emailRow.id);
      results.push({ affiliateId: aff.id, action: 'queued_no_api_key', emailId: emailRow.id });
      continue;
    }

    const attemptedAt = new Date().toISOString();
    try {
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${RESEND_API_KEY}`,
        },
        body: JSON.stringify({
          from: 'Rhome <noreply@rhomeapp.io>',
          to: recipient,
          subject,
          html,
        }),
      });

      if (resendRes.ok) {
        const providerJson: { id?: string } = await resendRes
          .json()
          .catch(() => ({}));
        await supabase
          .from('affiliate_payout_emails')
          .update({
            status: 'sent',
            attempts: 1,
            last_attempt_at: attemptedAt,
            sent_at: attemptedAt,
            provider_message_id: providerJson?.id || null,
            error: null,
          })
          .eq('id', emailRow.id);
        sent++;
        results.push({ affiliateId: aff.id, action: 'sent', emailId: emailRow.id });
      } else {
        const errText = (await resendRes.text()).slice(0, 1000);
        await supabase
          .from('affiliate_payout_emails')
          .update({
            status: 'failed',
            attempts: 1,
            last_attempt_at: attemptedAt,
            error: `Resend ${resendRes.status}: ${errText}`,
          })
          .eq('id', emailRow.id);
        failed++;
        results.push({ affiliateId: aff.id, action: 'send_failed', emailId: emailRow.id });
      }
    } catch (err) {
      const msg = (err instanceof Error ? err.message : String(err)).slice(0, 1000);
      await supabase
        .from('affiliate_payout_emails')
        .update({
          status: 'failed',
          attempts: 1,
          last_attempt_at: attemptedAt,
          error: `Network error: ${msg}`,
        })
        .eq('id', emailRow.id);
      failed++;
      results.push({ affiliateId: aff.id, action: 'network_error', emailId: emailRow.id });
    }
  }

  return jsonResponse({
    year,
    processed: affiliates.length,
    queued,
    sent,
    failed,
    skipped: {
      opted_out: skippedOptOut,
      no_email: skippedNoEmail,
      already_sent: skippedAlreadySent,
    },
    dry_run: dryRun,
    results,
  });
});
