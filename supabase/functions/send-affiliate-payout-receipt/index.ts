import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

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

const displayName = (name: string | null | undefined) => {
  const trimmed = (name || '').trim();
  if (!trimmed) return 'Member';
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0];
  return `${parts[0]} ${parts[1][0]}.`;
};

const buildReceiptHtml = (params: {
  recipientName: string;
  amount: number;
  paidDate: string;
  method: string | null;
  reference: string;
  referrals: Array<{ referred_name: string | null; plan: string; commission: number }>;
}) => {
  const rows = params.referrals.length
    ? params.referrals
        .map((r) => {
          const planLabel = PLAN_LABELS[r.plan] || r.plan || '—';
          return `
            <tr>
              <td style="padding: 12px 0; border-bottom: 1px solid #f3f4f6;">
                <div style="color: #1a1a2e; font-weight: 600; font-size: 14px;">${escapeHtml(displayName(r.referred_name))}</div>
                <div style="color: #6b7280; font-size: 12px; margin-top: 2px;">${escapeHtml(planLabel)}</div>
              </td>
              <td style="padding: 12px 0; border-bottom: 1px solid #f3f4f6; text-align: right; color: #16a34a; font-weight: 700; font-size: 14px;">
                ${fmtMoney(r.commission)}
              </td>
            </tr>`;
        })
        .join('')
    : `<tr><td colspan="2" style="padding: 16px 0; color: #6b7280; font-size: 13px; text-align: center;">No referrals were linked to this payout.</td></tr>`;

  const greetName = params.recipientName ? params.recipientName.split(/\s+/)[0] : 'there';

  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px; color: #1a1a2e;">
      <div style="text-align: center; margin-bottom: 28px;">
        <h1 style="color: #1a1a2e; font-size: 28px; margin: 0;">Rhome</h1>
        <p style="color: #6b7280; font-size: 14px; margin: 4px 0 0;">Affiliate payout receipt</p>
      </div>
      <div style="background: #f9fafb; border-radius: 16px; padding: 28px;">
        <p style="margin: 0 0 8px; font-size: 15px; color: #1a1a2e;">Hi ${escapeHtml(greetName)},</p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #4b5563;">
          Your affiliate payout has been recorded. Here's a copy for your records.
        </p>

        <div style="background: white; border-radius: 12px; padding: 20px; border: 1px solid #fde68a;">
          <div style="font-size: 11px; font-weight: 700; color: #9ca3af; letter-spacing: 1.2px;">TOTAL PAID</div>
          <div style="font-size: 30px; font-weight: 800; color: #16a34a; margin: 4px 0 14px;">${fmtMoney(params.amount)}</div>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr>
              <td style="padding: 6px 0; color: #6b7280;">Date</td>
              <td style="padding: 6px 0; text-align: right; color: #1a1a2e; font-weight: 500;">${escapeHtml(params.paidDate)}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #6b7280; border-top: 1px solid #f3f4f6;">Method</td>
              <td style="padding: 6px 0; text-align: right; color: #1a1a2e; font-weight: 500; border-top: 1px solid #f3f4f6;">${escapeHtml(methodLabel(params.method))}</td>
            </tr>
            <tr>
              <td style="padding: 6px 0; color: #6b7280; border-top: 1px solid #f3f4f6;">Reference</td>
              <td style="padding: 6px 0; text-align: right; color: #1a1a2e; font-weight: 500; font-size: 12px; border-top: 1px solid #f3f4f6;">${escapeHtml(params.reference)}</td>
            </tr>
          </table>
        </div>

        <h3 style="font-size: 13px; font-weight: 700; color: #6b7280; letter-spacing: 0.5px; text-transform: uppercase; margin: 24px 0 8px;">
          Referrals included (${params.referrals.length})
        </h3>
        <table style="width: 100%; border-collapse: collapse;">
          ${rows}
        </table>

        <p style="margin: 24px 0 0; font-size: 12px; color: #9ca3af; line-height: 1.5;">
          You can view the full breakdown anytime in your affiliate dashboard. Need a copy resent? Open the payout in your dashboard and tap "Resend receipt".
        </p>
      </div>
      <p style="color: #9ca3af; font-size: 11px; text-align: center; margin: 24px 0 0;">
        Always Rhome Inc. &middot; hello@rhomeapp.io
      </p>
    </div>
  `;
};

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

Deno.serve(async (req) => {
  // Affiliate program ON HOLD until counsel clears it (Legal memo row 12). Deployed copy only runs if the env var is set to 'true'.
  if (Deno.env.get('AFFILIATE_PROGRAM_ENABLED') !== 'true') {
    return new Response(JSON.stringify({ error: 'gone', message: 'The affiliate program is on hold.' }), { status: 410, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    const { payoutId } = await req.json().catch(() => ({}));
    if (!payoutId || typeof payoutId !== 'string') {
      return jsonResponse({ success: false, message: 'Missing payoutId' }, 400);
    }

    const { data: payout, error: payoutError } = await supabase
      .from('affiliate_payouts')
      .select('id, affiliate_id, amount, method, reference, paid_at')
      .eq('id', payoutId)
      .single();

    if (payoutError || !payout) {
      return jsonResponse({ success: false, message: 'Payout not found' }, 404);
    }

    const { data: affiliate, error: affError } = await supabase
      .from('affiliates')
      .select('id, user_id, paypal_email')
      .eq('id', payout.affiliate_id)
      .single();

    if (affError || !affiliate) {
      return jsonResponse({ success: false, message: 'Affiliate not found' }, 404);
    }

    const { data: user } = await supabase
      .from('users')
      .select('email, full_name')
      .eq('id', affiliate.user_id)
      .single();

    const recipient = (user?.email || affiliate.paypal_email || '').trim();
    if (!recipient) {
      return jsonResponse({ success: false, message: 'No email on file for affiliate' }, 400);
    }

    const { data: referrals } = await supabase
      .from('affiliate_referrals')
      .select('referred_user_id, plan, commission')
      .eq('payout_id', payoutId)
      .order('paid_at', { ascending: false });

    const refUserIds = (referrals || []).map((r: any) => r.referred_user_id).filter(Boolean);
    let nameMap: Record<string, string | null> = {};
    if (refUserIds.length) {
      const { data: refUsers } = await supabase
        .from('users')
        .select('id, full_name')
        .in('id', refUserIds);
      nameMap = Object.fromEntries((refUsers || []).map((u: any) => [u.id, u.full_name]));
    }

    const enrichedReferrals = (referrals || []).map((r: any) => ({
      referred_name: nameMap[r.referred_user_id] || null,
      plan: r.plan,
      commission: r.commission || 0,
    }));

    const paidDate = payout.paid_at
      ? new Date(payout.paid_at).toLocaleDateString('en-US', {
          month: 'long',
          day: 'numeric',
          year: 'numeric',
        })
      : '—';

    const html = buildReceiptHtml({
      recipientName: user?.full_name || '',
      amount: payout.amount || 0,
      paidDate,
      method: payout.method,
      reference: payout.reference || payout.id,
      referrals: enrichedReferrals,
    });

    const subject = `Your Rhome affiliate payout receipt — ${fmtMoney(payout.amount || 0)}`;

    const { data: emailRow, error: insertError } = await supabase
      .from('affiliate_payout_emails')
      .insert({
        payout_id: payout.id,
        affiliate_id: affiliate.id,
        recipient_email: recipient,
        subject,
        html_body: html,
        status: 'queued',
        attempts: 0,
      })
      .select()
      .single();

    if (insertError || !emailRow) {
      return jsonResponse(
        { success: false, message: 'Could not queue email', error: insertError?.message },
        500
      );
    }

    const apiKey = Deno.env.get('RESEND_API_KEY') || '';
    const attemptedAt = new Date().toISOString();

    if (!apiKey) {
      await supabase
        .from('affiliate_payout_emails')
        .update({
          status: 'queued',
          attempts: 1,
          last_attempt_at: attemptedAt,
          error: 'RESEND_API_KEY not configured; email is queued for later delivery.',
        })
        .eq('id', emailRow.id);

      return jsonResponse({
        success: true,
        queued: true,
        emailId: emailRow.id,
        message: 'Receipt queued for delivery.',
      });
    }

    const resendRes = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        from: 'Rhome <noreply@rhomeapp.io>',
        to: recipient,
        subject,
        html,
      }),
    });

    if (!resendRes.ok) {
      const errText = await resendRes.text();
      await supabase
        .from('affiliate_payout_emails')
        .update({
          status: 'failed',
          attempts: 1,
          last_attempt_at: attemptedAt,
          error: errText.slice(0, 1000),
        })
        .eq('id', emailRow.id);
      return jsonResponse({
        success: false,
        emailId: emailRow.id,
        message: 'Email provider rejected the message.',
      }, 502);
    }

    const providerJson = await resendRes.json().catch(() => ({} as any));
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

    return jsonResponse({
      success: true,
      sent: true,
      emailId: emailRow.id,
      message: `Receipt sent to ${recipient}`,
    });
  } catch (err: any) {
    console.error('send-affiliate-payout-receipt error:', err);
    return jsonResponse({ success: false, message: err?.message || 'Internal error' }, 500);
  }
});
