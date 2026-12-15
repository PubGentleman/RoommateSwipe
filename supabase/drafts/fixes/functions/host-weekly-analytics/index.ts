// @ts-nocheck
// DRAFT (Dec 14 2026, not deployed): weekly host analytics summary for Host Starter and above.
// Off by default. HOST_WEEKLY_EMAIL_ENABLED must be "true" to even build previews, and this draft
// NEVER sends email: there is no email provider wired yet. It returns the previews it would send so
// the copy can be reviewed. Wiring a provider is a separate, approved change.
// Schedule (when approved): weekly via pg_cron / Supabase scheduled function, service role only.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const ENABLED = Deno.env.get('HOST_WEEKLY_EMAIL_ENABLED') === 'true';

function fmtDay(iso) {
  return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
}
// Mirrors utils/hostWeeklyEmail.ts (kept in sync by tests/hostAnalyticsTiers1214.test.ts).
function formatWeeklyEmail(firstName, p) {
  if (!p?.features?.weekly_email) return null;
  const ls = p.listings || [];
  const t = ls.reduce((a, l) => ({ views: a.views + l.views, saves: a.saves + l.saves, inquiries: a.inquiries + l.inquiries }), { views: 0, saves: 0, inquiries: 0 });
  const prev = p.pro?.previous?.views;
  const trend = p.pro && prev ? Math.round(((p.pro.totals.views - prev) / prev) * 100) : null;
  const text = [
    'Hi ' + (firstName || 'there') + ',', '',
    'Your listings from ' + fmtDay(p.from) + ' to ' + fmtDay(p.to) + ':',
    t.views + ' views, ' + t.saves + ' saves, ' + t.inquiries + ' inquiries.' + (trend == null ? '' : ' Views ' + (trend >= 0 ? 'up ' : 'down ') + Math.abs(trend) + '% from the week before.'), '',
    ...(ls.length ? ls.map((l) => '- ' + l.title + ': ' + l.views + ' views, ' + l.saves + ' saves, ' + l.inquiries + ' inquiries') : ['You have no listings yet.']), '',
    'Open Rhome and go to Dashboard, then Analytics, for details.',
  ].join('\n');
  return { subject: 'Your Rhome listings this week: ' + t.views + ' views, ' + t.inquiries + ' inquiries', text };
}

Deno.serve(async (req) => {
  const auth = req.headers.get('Authorization') || '';
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!key || auth !== 'Bearer ' + key) return new Response('forbidden', { status: 403 });
  if (!ENABLED) return Response.json({ enabled: false, sent: 0, note: 'HOST_WEEKLY_EMAIL_ENABLED is off' });

  const db = createClient(Deno.env.get('SUPABASE_URL'), key);
  const { data: hosts, error } = await db.from('users').select('id, full_name, host_plan')
    .eq('role', 'host').in('host_plan', ['starter', 'pro', 'business']).limit(500);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const previews = [];
  for (const h of hosts || []) {
    const { data: p } = await db.rpc('host_analytics_for', { p_uid: h.id, p_days: 7 });
    const mail = formatWeeklyEmail(String(h.full_name || '').split(' ')[0], p);
    if (mail) previews.push({ host_id: h.id, subject: mail.subject, text: mail.text });
  }
  // Intentionally no send. dry_run is always true in this draft.
  return Response.json({ enabled: true, dry_run: true, sent: 0, previews });
});
