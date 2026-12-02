// Retired Dec 1, 2026 (matches the deployed 410 stub): generic PaymentIntents are unused. Flat subscriptions use
// create-subscription and create-checkout-session. The previous source took a client-chosen amount and metadata,
// so it must never be redeployed (Legal no-license limits: no per-lease, per-match or ad-hoc charge).
Deno.serve(() => new Response(JSON.stringify({ error: 'gone', message: 'This feature has been retired.' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
