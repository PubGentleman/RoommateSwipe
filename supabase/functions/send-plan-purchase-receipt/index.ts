// @ts-ignore -- Deno runtime dependency resolved by Supabase.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { weeklyAllowanceForPlan } from '../_shared/superMessageCatalog.ts';

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Response | Promise<Response>): void;
};

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
);

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildPlanPurchaseReceiptHtml(params: {
  recipientName: string;
  planName: string;
  price: string;
  weeklyAllowance: number;
  cancelLocation: 'Settings › Plan' | 'Apple Subscriptions' | 'Google Play';
  purchaseDate: string;
}): string {
  const { recipientName, planName, price, weeklyAllowance, cancelLocation, purchaseDate } = params;
  return `<!doctype html>
<html>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111111; background: #ffffff; padding: 24px;">
  <div style="max-width: 560px; margin: 0 auto; border: 1px solid #E5E7EB; border-radius: 12px; padding: 24px;">
    <h1 style="font-size: 20px; margin: 0 0 12px;">Your Rhome ${escapeHtml(planName)} receipt</h1>
    <p style="font-size: 14px; color: #374151; margin: 0 0 16px;">Hi ${escapeHtml(recipientName)}, thank you for subscribing to Rhome ${escapeHtml(planName)} on ${escapeHtml(purchaseDate)}.</p>
    <table style="width: 100%; border-collapse: collapse; margin: 16px 0; font-size: 14px;">
      <tr><td style="padding: 8px 0; border-bottom: 1px solid #E5E7EB; color: #5F6368;">Plan</td><td style="padding: 8px 0; border-bottom: 1px solid #E5E7EB; text-align: right; font-weight: 600;">Rhome ${escapeHtml(planName)}</td></tr>
      <tr><td style="padding: 8px 0; border-bottom: 1px solid #E5E7EB; color: #5F6368;">Price</td><td style="padding: 8px 0; border-bottom: 1px solid #E5E7EB; text-align: right; font-weight: 600;">${escapeHtml(price)}/month</td></tr>
      <tr><td style="padding: 8px 0; border-bottom: 1px solid #E5E7EB; color: #5F6368;">Super messages included</td><td style="padding: 8px 0; border-bottom: 1px solid #E5E7EB; text-align: right; font-weight: 600;">${weeklyAllowance} per week</td></tr>
    </table>
    <p style="font-size: 14px; color: #374151; line-height: 1.5; margin: 12px 0;">
      <strong>Renewal terms:</strong> Billed monthly. Renews automatically at ${escapeHtml(price)}/month until you cancel.
    </p>
    <p style="font-size: 14px; color: #374151; line-height: 1.5; margin: 12px 0;">
      <strong>Super message allowance:</strong> Includes ${weeklyAllowance} Super messages a week; they reset Monday at midnight ET and don't roll over. A Super message doesn't guarantee a reply.
    </p>
    <p style="font-size: 14px; color: #374151; line-height: 1.5; margin: 12px 0;">
      <strong>How to cancel:</strong> Cancel anytime in ${escapeHtml(cancelLocation)}.
    </p>
    <p style="font-size: 12px; color: #5F6368; margin-top: 24px;">Always Rhome Inc. · <a href="https://rhomeapp.io/terms" style="color: #111111;">Terms</a> · <a href="https://rhomeapp.io/privacy" style="color: #111111;">Privacy</a></p>
  </div>
</body>
</html>`;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(JSON.stringify({ error: 'Method not allowed' }), { status: 405 });

  // Kept behind the super_message_charging_enabled feature flag
  const { data: flagRow } = await admin
    .from('app_feature_flags')
    .select('value')
    .eq('key', 'super_message_charging_enabled')
    .maybeSingle();

  if (flagRow?.value !== true) {
    return new Response(JSON.stringify({ ok: false, skipped: true, reason: 'charging_flag_off' }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const body = await req.json().catch(() => ({}));
  const toEmail = String(body.email || '').trim();
  const planName = String(body.planName || 'Plus').trim();
  const role = String(body.role || 'renter');
  const planId = String(body.planId || planName).toLowerCase();
  const price = String(body.price || '$14.99').trim();
  const recipientName = String(body.recipientName || 'Member').trim();
  const cancelLocation = (body.cancelLocation === 'Apple Subscriptions' || body.cancelLocation === 'Google Play')
    ? body.cancelLocation
    : 'Settings › Plan';

  if (!toEmail) {
    return new Response(JSON.stringify({ error: 'Missing recipient email' }), { status: 400 });
  }

  const weeklyAllowance = typeof body.weeklyAllowance === 'number'
    ? body.weeklyAllowance
    : weeklyAllowanceForPlan(role, planId);

  const html = buildPlanPurchaseReceiptHtml({
    recipientName,
    planName,
    price,
    weeklyAllowance,
    cancelLocation,
    purchaseDate: new Date().toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' }),
  });

  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) {
    return new Response(JSON.stringify({ error: 'RESEND_API_KEY not configured' }), { status: 503 });
  }

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'Rhome <noreply@rhomeapp.io>',
      to: [toEmail],
      subject: `Your Rhome ${planName} subscription receipt`,
      html,
    }),
  });

  const respData = await resp.json().catch(() => ({}));
  return new Response(JSON.stringify({ ok: resp.ok, id: respData?.id ?? null }), {
    status: resp.ok ? 200 : 502,
    headers: { 'Content-Type': 'application/json' },
  });
});
