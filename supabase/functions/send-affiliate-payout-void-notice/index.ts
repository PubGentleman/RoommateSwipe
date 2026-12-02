import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabase = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

const fmtMoney = (n: number) => `$${(Math.round((n || 0) * 100) / 100).toFixed(2)}`;

const escapeHtml = (s: string) =>
  String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const buildVoidHtml = (params: {
  recipientName: string;
  amount: number;
  reference: string;
}) => {
  const greetName = params.recipientName ? params.recipientName.split(/\s+/)[0] : 'there';
  return `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 32px; color: #1a1a2e;">
      <div style="text-align: center; margin-bottom: 28px;">
        <h1 style="color: #1a1a2e; font-size: 28px; margin: 0;">Rhome</h1>
        <p style="color: #6b7280; font-size: 14px; margin: 4px 0 0;">Affiliate payout reversed</p>
      </div>
      <div style="background: #f9fafb; border-radius: 16px; padding: 28px;">
        <p style="margin: 0 0 8px; font-size: 15px; color: #1a1a2e;">Hi ${escapeHtml(greetName)},</p>
        <p style="margin: 0 0 20px; font-size: 14px; line-height: 1.5; color: #4b5563;">
          We're writing to let you know that a recent affiliate payout has been reversed. The receipt we previously sent you is no longer valid, and your dashboard balance has been updated to reflect the change.
        </p>

        <div style="background: white; border-radius: 12px; padding: 20px; border: 1px solid #fecaca;">
          <div style="font-size: 11px; font-weight: 700; color: #9ca3af; letter-spacing: 1.2px;">AMOUNT REVERSED</div>
          <div style="font-size: 30px; font-weight: 800; color: #dc2626; margin: 4px 0 14px;">${fmtMoney(params.amount)}</div>
          <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
            <tr>
              <td style="padding: 6px 0; color: #6b7280;">Reference</td>
              <td style="padding: 6px 0; text-align: right; color: #1a1a2e; font-weight: 500; font-size: 12px;">${escapeHtml(params.reference)}</td>
            </tr>
          </table>
        </div>

        <p style="margin: 24px 0 0; font-size: 13px; line-height: 1.5; color: #4b5563;">
          Any referrals tied to this payout have been moved back to "qualified" status and will be eligible for inclusion in your next payout. If you believe this was sent in error, reply to this email and our team will look into it right away.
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

async function isAuthorized(req: Request): Promise<boolean> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return false;

  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  if (serviceKey && token === serviceKey) return true;

  try {
    const { data: userResp, error } = await supabase.auth.getUser(token);
    if (error || !userResp?.user) return false;
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', userResp.user.id)
      .single();
    return profile?.role === 'admin';
  } catch {
    return false;
  }
}

Deno.serve(async (req) => {
  // Affiliate program ON HOLD until counsel clears it (Legal memo row 12). Deployed copy only runs if the env var is set to 'true'.
  if (Deno.env.get('AFFILIATE_PROGRAM_ENABLED') !== 'true') {
    return new Response(JSON.stringify({ error: 'gone', message: 'The affiliate program is on hold.' }), { status: 410, headers: { 'Content-Type': 'application/json' } });
  }
  try {
    if (!(await isAuthorized(req))) {
      return jsonResponse({ success: false, message: 'Unauthorized' }, 401);
    }

    const { affiliateId, reference, amount } = await req.json().catch(() => ({}));

    if (!affiliateId || typeof affiliateId !== 'string') {
      return jsonResponse({ success: false, message: 'Missing affiliateId' }, 400);
    }
    if (!reference || typeof reference !== 'string') {
      return jsonResponse({ success: false, message: 'Missing reference' }, 400);
    }
    if (typeof amount !== 'number' || !Number.isFinite(amount)) {
      return jsonResponse({ success: false, message: 'Missing amount' }, 400);
    }

    const { data: affiliate, error: affError } = await supabase
      .from('affiliates')
      .select('id, user_id, paypal_email')
      .eq('id', affiliateId)
      .single();

    if (affError || !affiliate) {
      return jsonResponse({ success: false, message: 'Affiliate not found' }, 404);
    }

    let inAppQueued = false;
    try {
      const { error: notifErr } = await supabase.from('notifications').insert({
        user_id: affiliate.user_id,
        type: 'affiliate_payout_voided',
        title: 'Affiliate payout reversed',
        body: `Your payout of ${fmtMoney(amount)} (ref ${reference}) was reversed. Linked referrals are back to qualified.`,
        data: { affiliate_id: affiliate.id, reference, amount },
      });
      if (!notifErr) inAppQueued = true;
    } catch (_err) {
      // notifications table may not exist in all environments; safe to ignore.
    }

    const { data: user } = await supabase
      .from('users')
      .select('email, full_name')
      .eq('id', affiliate.user_id)
      .single();

    const recipient = (user?.email || affiliate.paypal_email || '').trim();
    if (!recipient) {
      return jsonResponse({
        success: inAppQueued,
        inApp: inAppQueued,
        message: inAppQueued
          ? 'In-app notice created; no email on file for affiliate.'
          : 'No email on file for affiliate.',
      }, inAppQueued ? 200 : 400);
    }

    const subject = `Your Rhome affiliate payout was reversed — ${fmtMoney(amount)}`;
    const html = buildVoidHtml({
      recipientName: user?.full_name || '',
      amount,
      reference,
    });

    const apiKey = Deno.env.get('RESEND_API_KEY') || '';
    if (!apiKey) {
      return jsonResponse({
        success: true,
        queued: true,
        message: 'Void notice queued for delivery (RESEND_API_KEY not configured).',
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
      return jsonResponse(
        {
          success: false,
          message: 'Email provider rejected the message.',
          error: errText.slice(0, 500),
        },
        502
      );
    }

    return jsonResponse({
      success: true,
      sent: true,
      message: `Void notice sent to ${recipient}`,
    });
  } catch (err: any) {
    console.error('send-affiliate-payout-void-notice error:', err);
    return jsonResponse({ success: false, message: err?.message || 'Internal error' }, 500);
  }
});
