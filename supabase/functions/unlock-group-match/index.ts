// Retired Nov 30, 2026 (matches the deployed 410 stub): per-match unlock fees were removed from Rhome.
// No Stripe, no unlock, no caller in the app. Do not restore a paid or per-claim unlock (Legal no-license limits, rows 8-9).
Deno.serve(() => new Response(JSON.stringify({ error: 'gone', message: 'This feature has been retired.' }), { status: 410, headers: { 'Content-Type': 'application/json' } }));
