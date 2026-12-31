import { describe, expect, it, vi } from 'vitest';
import {
  processAnnouncement, buildEmail, buildSms, markdownToHtml, recipientSkipReason, isTestEmail,
  POSTAL_ADDRESS, RESEND_BATCH_MAX, type Store, type Announcement, type Delivery, type Recipient, type Prefs, type Channel,
} from '../supabase/functions/_shared/announcementSender';
import { unsubscribeTokenFromSearch } from '../services/marketingPrefsService';
import { inSmsSendWindow } from '../supabase/functions/_shared/announcementSender';

type Row = Delivery & { status: string; skip_reason?: string | null; provider_id?: string | null; last_error?: string | null };

function tok(n: number) { return n.toString(16).padStart(48, '0'); }

function makeWorld(opts: { channels: Channel[]; isTest?: boolean; optOut?: 'missing' | 'error' | Set<string> }) {
  const a: Announcement = {
    id: 'a1', title: 'News', body_markdown: 'Hello **all**', audience: opts.isTest ? 'self' : 'all',
    channels: opts.channels, status: 'sending', is_test: !!opts.isTest, created_by: 'admin',
  };
  const users: Recipient[] = [];
  const prefs = new Map<string, Prefs>();
  const tokens: { user_id: string; token: string }[] = [];
  const rows: Row[] = [];
  const notifications: { user: string; announcement: string }[] = [];
  const add = (id: string, email: string, extra: Partial<Recipient> = {}, p: Partial<Prefs> = {}) => {
    users.push({ id, email, role: 'renter', is_deleted: false, purged_at: null, account_restricted: false, status: null, ...extra });
    prefs.set(id, { user_id: id, email_marketing: true, sms_marketing: false, sms_consent_at: null, unsubscribed_at: null, unsubscribe_token: tok(users.length), ...p });
    for (const c of opts.channels) rows.push({ id: 'd-' + id + '-' + c, announcement_id: 'a1', user_id: id, channel: c, attempts: 0, status: 'queued' });
  };
  const store: Store = {
    async getAnnouncement() { return { ...a }; },
    async claim(_id, ch, limit) {
      const got = rows.filter((r) => r.channel === ch && r.status === 'queued').slice(0, limit);
      got.forEach((r) => { r.status = 'processing'; r.attempts++; });
      return got.map((r) => ({ id: r.id, announcement_id: r.announcement_id, user_id: r.user_id, channel: r.channel, attempts: r.attempts }));
    },
    async finish(id, patch) { const r = rows.find((x) => x.id === id)!; Object.assign(r, patch); },
    async getRecipients(ids) { return users.filter((u) => ids.includes(u.id)); },
    async ensurePrefs(ids) { return ids.map((i) => prefs.get(i)!).filter(Boolean); },
    async getPushTokens(ids) { return tokens.filter((t) => ids.includes(t.user_id)); },
    async insertNotification(userId, ann) {
      if (!notifications.find((n) => n.user === userId && n.announcement === ann.id)) notifications.push({ user: userId, announcement: ann.id });
      return 'n-' + userId;
    },
    async marketingOptOut(email) {
      if (opts.optOut === 'missing' || opts.optOut === 'error') return opts.optOut;
      return opts.optOut instanceof Set ? opts.optOut.has(email.toLowerCase()) : false;
    },
    async countOpen() { return rows.filter((r) => r.status === 'queued' || r.status === 'processing').length; },
    async markSent() { a.status = 'sent'; },
    async refreshCounts() {},
  };
  return { a, users, prefs, tokens, rows, notifications, store, add };
}

const okResend = () => vi.fn(async (_url: string, init: any) => {
  const body = JSON.parse(init.body);
  return { ok: true, status: 200, json: async () => ({ data: body.map((_: any, i: number) => ({ id: 're_' + i })) }), text: async () => '' };
});

const ADDR = '123 Example St, Brooklyn, NY 11211';

describe('CTO-246 announcement sender', () => {
  it('default postal address is the approved corporate address in text and HTML email', async () => {
    expect(POSTAL_ADDRESS).toBe('101 Bedford Ave, Suite B402, Brooklyn, NY 11211');
    const w = makeWorld({ channels: ['email'] });
    w.add('u1', 'a@example.com');
    const f = okResend();
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k', SUPABASE_URL: 'https://x.supabase.co' }, fetch: f as any, sleep: async () => {} });
    expect(f).toHaveBeenCalledTimes(1);
    const payload = JSON.parse((f.mock.calls[0] as any)[1].body);
    for (const part of [payload[0].html, payload[0].text]) {
      expect(part).toContain('Always Rhome Inc., 101 Bedford Ave, Suite B402, Brooklyn, NY 11211');
      expect(part).not.toContain('Always Rhome Inc., Always Rhome Inc.');
      expect(part).not.toContain('{POSTAL_ADDRESS}');
      expect(part).not.toContain('ADDRESS_PENDING');
    }
    expect(w.rows[0].status).toBe('sent');
  });

  it('placeholder postal address blocks email with ADDRESS_PENDING', async () => {
    const w = makeWorld({ channels: ['email', 'in_app'] });
    w.add('u1', 'a@example.com');
    const f = okResend();
    const res = await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k', SUPABASE_URL: 'https://x.supabase.co' }, fetch: f as any, postalAddress: '{POSTAL_ADDRESS}' });
    expect(res.status).toBe('ADDRESS_PENDING');
    expect(f).not.toHaveBeenCalled();
    expect(w.rows.find((r) => r.channel === 'email')!.status).toBe('queued');
    expect(w.rows.find((r) => r.channel === 'in_app')!.status).toBe('sent');
    expect(w.a.status).toBe('sending');
  });

  it('sends email via Resend batch with unsubscribe headers and footer links', async () => {
    const w = makeWorld({ channels: ['email'] });
    w.add('u1', 'a@example.com');
    const f = okResend();
    const res = await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k', SUPABASE_URL: 'https://x.supabase.co' }, fetch: f as any, postalAddress: ADDR, sleep: async () => {} });
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0] as any;
    expect(url).toBe('https://api.resend.com/emails/batch');
    expect(init.headers['Idempotency-Key']).toMatch(/^announcement-a1-[0-9a-f]{64}$/);
    const payload = JSON.parse(init.body);
    expect(payload[0].from).toBe('Rhome <noreply@rhomeapp.io>');
    expect(payload[0].headers['List-Unsubscribe-Post']).toBe('List-Unsubscribe=One-Click');
    expect(payload[0].headers['List-Unsubscribe']).toContain('/functions/v1/send-announcement?t=' + tok(1));
    expect(payload[0].html).toContain('Always Rhome Inc., ' + ADDR);
    expect(payload[0].headers['List-Unsubscribe']).toContain('https://rhomeapp.io/unsubscribe?t=' + tok(1));
    const html: string = payload[0].html;
    const f1 = html.indexOf('This is a marketing email from Rhome.');
    const f2 = html.indexOf('>Stop marketing email from Rhome</a>');
    const f3 = html.indexOf('Always Rhome Inc., ' + ADDR);
    const f4 = html.indexOf('Account and security emails will still be sent.');
    expect(f1).toBeGreaterThan(0);
    expect(f1 < f2 && f2 < f3 && f3 < f4).toBe(true);
    expect(html).toContain('.unsub, .muted a.unsub { color: #FF8A7E !important; }');
    expect(payload[0].html).toContain('https://rhomeapp.io/invite-optout');
    expect(payload[0].text).toContain('https://rhomeapp.io/invite-optout');
    expect(w.rows[0].status).toBe('sent');
    expect(w.rows[0].provider_id).toBe('re_0');
    expect(res.status).toBe('sent');
  });

  it('skips unsubscribed, marketing opted-out, deleted, banned, restricted and test accounts', async () => {
    const w = makeWorld({ channels: ['email', 'in_app'], optOut: new Set(['optout@example.com']) });
    w.add('ok', 'ok@example.com');
    w.add('unsub', 'unsub@example.com', {}, { email_marketing: false, unsubscribed_at: '2026-12-01T00:00:00Z' });
    w.add('opt', 'OptOut@example.com');
    w.add('del', 'del@example.com', { is_deleted: true });
    w.add('ban', 'ban@example.com', { auth_banned_until: '2099-01-01T00:00:00Z' });
    w.add('res', 'res@example.com', { account_restricted: true });
    w.add('t1', 'qa+xplat2-1@example.com');
    w.add('t2', 'x@mail.grokbot.com');
    const f = okResend();
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR, sleep: async () => {} });
    const email = (u: string) => w.rows.find((r) => r.id === 'd-' + u + '-email')!;
    expect(email('ok').status).toBe('sent');
    expect(email('unsub').skip_reason).toBe('unsubscribed');
    expect(email('opt').skip_reason).toBe('marketing_opt_out');
    expect(email('del').skip_reason).toBe('deleted');
    expect(email('ban').skip_reason).toBe('banned');
    expect(email('res').skip_reason).toBe('restricted');
    expect(email('t1').skip_reason).toBe('test_account');
    expect(email('t2').skip_reason).toBe('test_account');
    const sent = JSON.parse((f.mock.calls[0] as any)[1].body).map((e: any) => e.to[0]);
    expect(sent).toEqual(['ok@example.com']);
    expect(w.notifications.map((n) => n.user).sort()).toEqual(['ok', 'opt', 'unsub']);
  });

  it('test-to-self may email a test account', async () => {
    const w = makeWorld({ channels: ['email'], isTest: true });
    w.add('t1', 'qa+xplat2-1@example.com');
    const f = okResend();
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR });
    expect(w.rows[0].status).toBe('sent');
    expect(JSON.parse((f.mock.calls[0] as any)[1].body)[0].subject).toBe('[Test] News');
  });

  it('fails closed when is_marketing_email_opted_out is missing or errors', async () => {
    for (const mode of ['missing', 'error'] as const) {
      const w = makeWorld({ channels: ['email'], optOut: mode });
      w.add('u1', 'a@example.com');
      const f = okResend();
      const log = vi.fn();
      const res = await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR, log });
      expect(f).not.toHaveBeenCalled();
      expect(w.rows[0].status).toBe('queued');
      expect(w.rows[0].last_error).toBe('OPTOUT_CHECK_UNAVAILABLE');
      expect(res.notes).toContain('OPTOUT_CHECK_UNAVAILABLE');
      expect(log).toHaveBeenCalled();
    }
  });

  it('is idempotent: a second run sends nothing more', async () => {
    const w = makeWorld({ channels: ['email', 'in_app'] });
    w.add('u1', 'a@example.com');
    const f = okResend();
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR });
    const again = await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR });
    expect(again.status).toBe('not_sending');
    expect(f).toHaveBeenCalledTimes(1);
    expect(w.notifications.length).toBe(1);
  });

  it('requeues on 429 and retries later without duplicating finished rows', async () => {
    const w = makeWorld({ channels: ['email'] });
    w.add('u1', 'a@example.com');
    const limited = vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}), text: async () => '' }));
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: limited as any, postalAddress: ADDR, sleep: async () => {} });
    expect(w.rows[0].status).toBe('queued');
    const f = okResend();
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR, sleep: async () => {} });
    expect(w.rows[0].status).toBe('sent');
  });

  it('batches email at most 100 per Resend request', async () => {
    expect(RESEND_BATCH_MAX).toBe(100);
    const w = makeWorld({ channels: ['email'] });
    for (let i = 0; i < 150; i++) w.add('u' + i, 'u' + i + '@example.com');
    const f = okResend();
    await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR, sleep: async () => {} });
    expect(f.mock.calls.map((c: any) => JSON.parse(c[1].body).length)).toEqual([100, 50]);
  });

  it('push goes only to users with tokens', async () => {
    const w = makeWorld({ channels: ['push'] });
    w.add('p1', 'p1@example.com', {}, { push_marketing: true });
    w.add('p2', 'p2@example.com', {}, { push_marketing: true });
    w.add('p3', 'p3@example.com');
    w.tokens.push({ user_id: 'p3', token: 'ExponentPushToken[z]' });
    w.tokens.push({ user_id: 'p1', token: 'ExponentPushToken[x]' });
    w.a.body_markdown = 'Hello **all**';
    const f = vi.fn(async (_u: string, init: any) => ({ ok: true, status: 200, json: async () => ({ data: JSON.parse(init.body).map(() => ({ status: 'ok', id: 'tk' })) }), text: async () => '' }));
    await processAnnouncement('a1', { store: w.store, env: {}, fetch: f as any });
    expect((f.mock.calls[0] as any)[0]).toBe('https://exp.host/--/api/v2/push/send');
    const firstPush = JSON.parse((f.mock.calls[0] as any)[1].body);
    expect((Array.isArray(firstPush) ? firstPush[0] : firstPush).body).toBe('Hello all');
    expect(w.rows.find((r) => r.user_id === 'p1')!.status).toBe('sent');
    expect(w.rows.find((r) => r.user_id === 'p2')!.skip_reason).toBe('no_tokens');
    expect(w.rows.find((r) => r.user_id === 'p3')!.skip_reason).toBe('no_push_consent');
  });

  it('push sends plain text with all markdown stripped', async () => {
    const w = makeWorld({ channels: ['push'] });
    w.a.body_markdown = ['# Update', 'Testing on **rhomeapp.io** with *care*.', '[Open](https://rhomeapp.io/discover) ~~old~~'].join(String.fromCharCode(10));
    w.add('p1', 'p1@example.com', {}, { push_marketing: true });
    w.tokens.push({ user_id: 'p1', token: 'ExponentPushToken[x]' });
    const f = vi.fn(async (_u: string, init: any) => ({ ok: true, status: 200, json: async () => ({ data: JSON.parse(init.body).map(() => ({ status: 'ok', id: 'tk' })) }), text: async () => '' }));
    await processAnnouncement('a1', { store: w.store, env: {}, fetch: f as any });
    const payload = JSON.parse((f.mock.calls[0] as any)[1].body);
    expect((Array.isArray(payload) ? payload[0] : payload).body).toBe(['Update', 'Testing on rhomeapp.io with care.', 'Open old'].join(String.fromCharCode(10)));
  });

  it('SMS is disabled by default and never calls Twilio', async () => {
    const w = makeWorld({ channels: ['sms'] });
    w.add('s1', 's1@example.com', {}, { sms_marketing: true, sms_consent_at: '2026-12-01T00:00:00Z' });
    const f = vi.fn();
    await processAnnouncement('a1', { store: w.store, env: {}, fetch: f as any });
    expect(f).not.toHaveBeenCalled();
    expect(w.rows[0].skip_reason).toBe('sms_disabled');
    expect(buildSms(w.a)).toMatch(/Reply STOP to opt out\.$/);
  });

  it('refuses announcements that are not sending (nothing auto-sends)', async () => {
    const w = makeWorld({ channels: ['email'] });
    w.a.status = 'draft';
    const f = okResend();
    const res = await processAnnouncement('a1', { store: w.store, env: { RESEND_API_KEY: 'k' }, fetch: f as any, postalAddress: ADDR });
    expect(res.status).toBe('not_sending');
    expect(f).not.toHaveBeenCalled();
  });

  it('escapes HTML in markdown and parses unsubscribe tokens strictly', () => {
    expect(markdownToHtml('<script>x<\/script> **b**')).toContain('&lt;script&gt;');
    expect(markdownToHtml('[x](javascript:alert(1))')).not.toContain('<a');
    expect(recipientSkipReason(undefined, false)).toBe('user_missing');
    expect(isTestEmail('A+XPLAT2-b@example.com')).toBe(true);
    expect(unsubscribeTokenFromSearch('?t=' + tok(5))).toBe(tok(5));
    expect(unsubscribeTokenFromSearch('?t=abc')).toBeNull();
    expect(buildEmail({ id: 'a', title: 't', body_markdown: 'b', audience: 'all', channels: ['email'], status: 'sending', is_test: false, created_by: null }, tok(1), 'https://x.supabase.co').text).toContain('Always Rhome Inc., 101 Bedford Ave, Suite B402, Brooklyn, NY 11211');
  });
});

describe('CTO-246 step 2 sender rules', () => {
  const noon = Date.parse('2026-12-30T17:00:00Z'); // 12:00 ET
  const night = Date.parse('2026-12-31T03:30:00Z'); // 22:30 ET
  const smsEnv = { ANNOUNCEMENT_SMS_ENABLED: 'true', TWILIO_ACCOUNT_SID: 'AC', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM_NUMBER: '+15550000000' };
  const consented = { sms_marketing: true, sms_consent_at: '2026-12-01T00:00:00Z', sms_consent_text_version: 'sms_marketing_consent_v1_2026-12-30', sms_phone: '+12125550142', sms_consent_phone: '+12125550142' };

  it('SMS window is 9 AM to 8 PM America/New_York', () => {
    expect(inSmsSendWindow(noon)).toBe(true);
    expect(inSmsSendWindow(night)).toBe(false);
    expect(inSmsSendWindow(Date.parse('2026-12-30T13:59:00Z'))).toBe(false); // 8:59 ET
    expect(inSmsSendWindow(Date.parse('2026-12-30T14:00:00Z'))).toBe(true); // 9:00 ET
    expect(inSmsSendWindow(Date.parse('2026-12-31T01:00:00Z'))).toBe(false); // 20:00 ET
  });

  it('texts only consented users with the consented phone (mocked Twilio)', async () => {
    const w = makeWorld({ channels: ['sms'] });
    w.add('ok', 'ok@example.com', {}, consented);
    w.add('noconsent', 'nc@example.com', {}, { sms_phone: '+12125550143' });
    w.add('changed', 'ch@example.com', {}, { ...consented, sms_phone: '+12125550199' });
    w.add('nophone', 'np@example.com', {}, { ...consented, sms_phone: null, sms_consent_phone: null });
    const f = vi.fn(async () => ({ ok: true, status: 201, json: async () => ({ sid: 'SM1' }), text: async () => '' }));
    await processAnnouncement('a1', { store: w.store, env: smsEnv, fetch: f as any, now: () => noon });
    expect(f).toHaveBeenCalledTimes(1);
    expect(String((f.mock.calls[0] as any)[1].body)).toContain('To=%2B12125550142');
    const st = (u: string) => w.rows.find((r) => r.user_id === u)!;
    expect(st('ok').status).toBe('sent');
    expect(st('noconsent').skip_reason).toBe('no_sms_consent');
    expect(st('changed').skip_reason).toBe('no_sms_consent');
    expect(st('nophone').skip_reason).toBe('no_phone_on_file');
  });

  it('defers SMS outside the window and sends nothing', async () => {
    const w = makeWorld({ channels: ['sms'] });
    w.add('ok', 'ok@example.com', {}, consented);
    const f = vi.fn();
    const res = await processAnnouncement('a1', { store: w.store, env: smsEnv, fetch: f as any, now: () => night });
    expect(f).not.toHaveBeenCalled();
    expect(w.rows[0].status).toBe('queued');
    expect(res.notes).toContain('SMS_DEFERRED_QUIET_HOURS');
  });

  it('server-side channel flags off: never claims or sends email or SMS', async () => {
    const w = makeWorld({ channels: ['email', 'sms'] });
    w.add('ok', 'ok@example.com', {}, consented);
    const claimSpy = vi.spyOn(w.store, 'claim');
    w.store.getChannelFlags = async () => ({ emailReady: false, smsEnabled: false });
    const f = vi.fn();
    const res = await processAnnouncement('a1', {
      store: w.store,
      env: { ...smsEnv, RESEND_API_KEY: 'k' },
      fetch: f as any,
      postalAddress: ADDR,
      now: () => noon,
    });
    expect(claimSpy).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
    expect(res.notes).toContain('EMAIL_FLAG_OFF');
    expect(res.notes).toContain('SMS_FLAG_OFF');
    expect(w.rows.every((r) => r.status === 'queued')).toBe(true);
  });

  it('channel flag read failure fails closed for email and SMS', async () => {
    const w = makeWorld({ channels: ['email', 'sms'] });
    w.add('ok', 'ok@example.com', {}, consented);
    const claimSpy = vi.spyOn(w.store, 'claim');
    w.store.getChannelFlags = async () => { throw new Error('db down'); };
    const f = vi.fn();
    const res = await processAnnouncement('a1', {
      store: w.store,
      env: { ...smsEnv, RESEND_API_KEY: 'k' },
      fetch: f as any,
      postalAddress: ADDR,
      now: () => noon,
    });
    expect(claimSpy).not.toHaveBeenCalled();
    expect(f).not.toHaveBeenCalled();
    expect(res.notes).toContain('EMAIL_FLAG_OFF');
    expect(res.notes).toContain('SMS_FLAG_OFF');
  });

  it('email button only links to rhomeapp.io', async () => {
    const { safeCtaUrl } = await import('../supabase/functions/_shared/announcementSender');
    expect(safeCtaUrl('rhomeapp.io/places')).toBe('https://rhomeapp.io/places');
    expect(safeCtaUrl('/groups')).toBe('https://rhomeapp.io/groups');
    expect(safeCtaUrl('https://evil.com')).toBe(null);
    expect(safeCtaUrl('javascript:alert(1)')).toBe(null);
  });
});
