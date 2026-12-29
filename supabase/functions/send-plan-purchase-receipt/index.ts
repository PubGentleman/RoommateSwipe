// @ts-ignore -- Deno runtime dependency resolved by Supabase.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { HOST_SUPER_MESSAGE_PLANS, RENTER_SUPER_MESSAGE_PLANS } from '../_shared/superMessageCatalog.ts';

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

Deno.serve(async (req: Request) => {
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  // Verify the caller before reading any purchase data or sending email.
  const authHeader = req.headers.get('Authorization') || '';
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader.trim());
  if (!match) return json({ error: 'Authentication required' }, 401);
  const token = match[1];
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || '';
  const isService = serviceKey.length > 0 && token === serviceKey;

  let callerId: string | null = null;
  if (!isService) {
    try {
      const { data, error } = await admin.auth.getUser(token);
      if (error || !data?.user?.id) return json({ error: 'Authentication required' }, 401);
      callerId = data.user.id;
    } catch {
      return json({ error: 'Authentication required' }, 401);
    }
  }

  // Kept behind the super_message_charging_enabled feature flag
  const { data: flagRow } = await admin
    .from('app_feature_flags')
    .select('value')
    .eq('key', 'super_message_charging_enabled')
    .maybeSingle();

  if (flagRow?.value !== true) {
    return json({ ok: false, skipped: true, reason: 'charging_flag_off' });
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ error: 'Invalid request body' }, 400);
  }
  const subscriptionId = typeof body.subscriptionId === 'string' ? body.subscriptionId.trim() : '';
  const kind = body.subscriptionType;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(subscriptionId) ||
      (kind !== 'renter' && kind !== 'host')) {
    return json({ error: 'subscriptionId and subscriptionType (renter or host) are required' }, 400);
  }

  const table = kind === 'host' ? 'host_subscriptions' : 'subscriptions';
  const columns = kind === 'host'
    ? 'id, user_id, plan, status, provider, expires_at, created_at'
    : 'id, user_id, plan, status, billing_cycle, current_period_end, stripe_subscription_id, created_at';
  const { data: sub, error: subError } = await admin
    .from(table)
    .select(columns)
    .eq('id', subscriptionId)
    .maybeSingle();

  if (subError) return json({ error: 'Could not load subscription' }, 500);
  if (!sub || !sub.user_id) return json({ error: 'Subscription not found' }, 404);

  const ownerId = String(sub.user_id);
  if (!isService && ownerId !== callerId) return json({ error: 'Subscription not found' }, 404);
  if (body.userId !== undefined && String(body.userId) !== ownerId) {
    return json({ error: 'Subscription not found' }, 404);
  }

  const endsAt = kind === 'host' ? sub.expires_at : sub.current_period_end;
  if (sub.status !== 'active' || (endsAt && !(new Date(endsAt).getTime() > Date.now()))) {
    return json({ error: 'No active paid subscription found' }, 409);
  }

  const planId = String(sub.plan || '').toLowerCase();
  const aliases: Record<string, string> = {
    host_starter: 'starter', host_pro: 'pro', host_business: 'business',
  };
  const normalized = kind === 'host' ? (aliases[planId] || planId) : planId;
  const plans = kind === 'host' ? HOST_SUPER_MESSAGE_PLANS : RENTER_SUPER_MESSAGE_PLANS;
  const plan = plans.find((p) => p.id === normalized && p.monthlyPriceNumber !== '$0');
  if (!plan) return json({ error: 'This subscription does not support a monthly plan receipt' }, 409);
  if (kind === 'renter' && sub.billing_cycle && !['monthly', 'month', '1_month'].includes(String(sub.billing_cycle).toLowerCase())) {
    return json({ error: 'This subscription does not support a monthly plan receipt' }, 409);
  }

  const { data: ownerData, error: ownerError } = await admin.auth.admin.getUserById(ownerId);
  const owner = ownerData?.user;
  if (ownerError || !owner?.email) return json({ error: 'Could not load subscription owner' }, 500);

  // Receipts always go to the verified owner's account email. Other supplied recipients are rejected.
  if (body.email !== undefined && String(body.email).trim().toLowerCase() !== String(owner.email).toLowerCase()) {
    return json({ error: 'Receipt recipient must be the subscription owner' }, 403);
  }

  const { data: ownerRow } = await admin
    .from('users')
    .select('first_name')
    .eq('id', ownerId)
    .maybeSingle();

  const provider = String(sub.provider || '').toLowerCase();
  const cancelLocation = provider === 'apple' || provider === 'app_store'
    ? 'Apple Subscriptions'
    : provider === 'google' || provider === 'play_store'
      ? 'Google Play'
      : 'Settings › Plan';

  const planName = plan.name;
  const created = sub.created_at ? new Date(sub.created_at) : new Date();
  const html = buildPlanPurchaseReceiptHtml({
    recipientName: ownerRow?.first_name || 'Member',
    planName,
    price: plan.monthlyPriceNumber,
    weeklyAllowance: plan.weekly,
    cancelLocation,
    purchaseDate: created.toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric', year: 'numeric' }),
  });

  const resendKey = Deno.env.get('RESEND_API_KEY');
  if (!resendKey) return json({ error: 'RESEND_API_KEY not configured' }, 503);

  const resp = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${resendKey}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': `plan-receipt-${kind}-${subscriptionId}`,
    },
    body: JSON.stringify({
      from: 'Rhome <noreply@rhomeapp.io>',
      to: [owner.email],
      subject: `Your Rhome ${planName} subscription receipt`,
      html,
    }),
  });

  const respData = await resp.json().catch(() => ({}));
  return json({ ok: resp.ok, id: respData?.id ?? null }, resp.ok ? 200 : 502);
});
