import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { supabase, calls } from './mocks/supabase';
import { invokeEdge } from '../lib/invokeEdge';
import { startListingInquiry } from '../services/listingInquiryService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('P0-1 icon fonts survive the Cloudflare Pages upload', () => {
  it('post-export script renames node_modules asset dirs to _vendor and rewrites URLs', () => {
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'dist-'));
    const fontDir = path.join(dist, 'assets/_proj/node_modules/@expo/vector-icons/Fonts');
    fs.mkdirSync(fontDir, { recursive: true });
    fs.writeFileSync(path.join(fontDir, 'Feather.abc.ttf'), 'font');
    fs.mkdirSync(path.join(dist, '_expo/static/js/web'), { recursive: true });
    const js = path.join(dist, '_expo/static/js/web/index-1.js');
    fs.writeFileSync(js, 'a="/assets/_proj/node_modules/@expo/vector-icons/Fonts/Feather.abc.ttf";b="require(node_modules)";');
    execFileSync('node', [path.join(root, 'scripts/postexport-fix-assets.js'), dist]);
    expect(fs.existsSync(path.join(dist, 'assets/_proj/_vendor/@expo/vector-icons/Fonts/Feather.abc.ttf'))).toBe(true);
    const out = fs.readFileSync(js, 'utf8');
    expect(out).toContain('/assets/_proj/_vendor/@expo/vector-icons/Fonts/Feather.abc.ttf');
    expect(out).toContain('require(node_modules)'); // non-asset strings untouched
    expect(out).not.toContain('/assets/_proj/node_modules');
  });
  it('the build script runs the post-export step', () => {
    expect(read('scripts/build-web.sh')).toContain('postexport-fix-assets.js');
  });
});

describe('invokeEdge', () => {
  beforeEach(() => { calls.length = 0; });
  it('surfaces the server error message from a non-2xx response', async () => {
    const orig = supabase.functions.invoke;
    supabase.functions.invoke = async () => ({
      data: null,
      error: { message: 'Edge Function returned a non-2xx status code', context: { status: 409, json: async () => ({ error: 'Cancel your subscription first' }) } },
    });
    await expect(invokeEdge('x')).rejects.toThrow('Cancel your subscription first');
    supabase.functions.invoke = orig;
  });
  it('returns data on success and throws on { error } payloads', async () => {
    const orig = supabase.functions.invoke;
    supabase.functions.invoke = async () => ({ data: { ok: 1 }, error: null });
    expect(await invokeEdge('x')).toEqual({ ok: 1 });
    supabase.functions.invoke = async () => ({ data: { error: 'nope' }, error: null });
    await expect(invokeEdge('x')).rejects.toThrow('nope');
    supabase.functions.invoke = orig;
  });
});

describe('P0-2 delete account', () => {
  const auth = read('contexts/AuthContext.tsx');
  const body = auth.slice(auth.indexOf('const softDeleteAccount'), auth.indexOf('const updateLastActive'));
  it('calls the delete-account function and does not swallow its error', () => {
    expect(body).toContain("invokeEdge('delete-account', { action: 'delete' })");
    const idxInvoke = body.indexOf("invokeEdge('delete-account'");
    const idxSignOut = body.indexOf('supabase.auth.signOut');
    expect(idxInvoke).toBeGreaterThan(-1);
    expect(idxSignOut).toBeGreaterThan(idxInvoke); // sign out only after the server succeeded
    expect(body).not.toMatch(/Supabase soft-delete update failed/);
  });
  it('migration adds the columns the code uses', () => {
    const sql = read('supabase/migrations/20261201210000_users_soft_delete.sql');
    expect(sql).toMatch(/add column if not exists is_deleted boolean not null default false/);
    expect(sql).toMatch(/add column if not exists deleted_at timestamptz/);
    expect(sql).not.toMatch(/\bdrop\b/i);
  });
  it('edge function only ever acts on the JWT user and refuses while billing is active', () => {
    const fn = read('supabase/functions/delete-account/index.ts');
    expect(fn).toContain('admin.auth.getUser(token)');
    expect(fn).not.toMatch(/body\??\.(user_?id|userId|id)\b/);
    expect(fn).toContain("code: 'active_subscription'");
  });
});

describe('P0-3 data export', () => {
  const req = read('supabase/functions/request-data-export/index.ts');
  const link = read('supabase/functions/get-data-export-link/index.ts');
  it('is scoped to the JWT user, private bucket, no email, existing columns only', () => {
    expect(req).toContain('supabase.auth.getUser(');
    expect(req).not.toMatch(/req\.json\(\)/); // never takes a user id from the body
    expect(req).not.toMatch(/resend|sendExportEmail|emailedTo/i);
    expect(req).not.toMatch(/from\('messages'\)[^\n]*recipient_id/); // messages has no recipient_id
    expect(req).not.toContain('referrer_id'); // affiliate_referrals has no referrer_id
    expect(req).toContain("const BUCKET = 'data-exports'");
  });
  it('link function checks ownership and mints a short-lived signed url', () => {
    expect(link).toContain('row.user_id !== user.id');
    expect(link).toMatch(/LINK_TTL_SECONDS = 60 \* 10/);
  });
  it('web screen uses invokeEdge for both functions and no longer claims email delivery', () => {
    const scr = read('screens/web/WebDownloadDataScreen.tsx');
    expect(scr).toContain("invokeEdge<any>('request-data-export'");
    expect(scr).toContain("invokeEdge<any>('get-data-export-link'");
    expect(scr).not.toMatch(/emailed to you|Link sent to/);
  });
});

describe('P0-4 listing inquiry + reviews use the live schema', () => {
  const svc = read('services/listingInquiryService.ts');
  const scr = read('screens/web/WebListingDetailScreen.tsx');
  it('no longer uses nonexistent matches / users / reviews columns', () => {
    for (const bad of ['user1_id', 'user2_id', "source:", 'profile_photo_url', 'average_rating', 'comment,', 'select(\'id, name,'])
      expect(svc + scr).not.toContain(bad);
    expect(svc).toContain('user_id_1');
    expect(svc).toContain('review_text');
    expect(svc).toContain('host_avg_rating');
  });
  it('inserts as user_id_1 = the signed-in renter (RLS requires it) and throws real errors', async () => {
    calls.length = 0;
    const id = await startListingInquiry('renter-1', 'host-1', 'listing-1').catch((e) => e);
    // the mock returns no existing match and no created row, so we only assert the insert payload shape
    const ins = calls.find((c) => c.table === 'matches' && c.op === 'insert');
    expect(ins.args[0]).toMatchObject({ user_id_1: 'renter-1', user_id_2: 'host-1', listing_id: 'listing-1', match_type: 'cold' });
    expect(id).toBeDefined();
    await expect(startListingInquiry('a', 'a')).rejects.toThrow(/own listing/);
  });
  it('migration is additive', () => {
    const sql = read('supabase/migrations/20261201213000_matches_listing_id.sql');
    expect(sql).toMatch(/add column if not exists listing_id uuid references public\.listings/);
    expect(sql).not.toMatch(/\bdrop\b/i);
  });
});

describe('P0-5/6 contact + download pages are honest and really submit', () => {
  const contact = read('screens/web/marketing/WebContactScreen.tsx');
  const download = read('screens/web/marketing/WebDownloadScreen.tsx');
  const honeypot = read('screens/web/marketing/_turnstile.tsx');
  const marketing = ['WebHomeScreen', 'WebAboutScreen', 'WebHowItWorksScreen', 'WebPricingScreen', 'WebFAQScreen', '_shell']
    .map((f) => read(`screens/web/marketing/${f}.tsx`)).join('\n');
  it('contact page has no invented content', () => {
    for (const bad of ['San Francisco', 'New York', 'Market Street', 'Broadway', '@rhome.com', '2 hours', '24/7', 'careers', 'Jobs & Careers', 'hiring', 'PST', '▼'])
      expect(contact).not.toContain(bad);
  });
  it('contact form calls contact-submit and shows real success/error states', () => {
    expect(contact).toContain("invokeEdge<ContactInquiryResponse>('contact-submit'");
    expect(contact).toContain("kind: 'error'");
    expect(contact).toContain("kind: 'success'");
    expect(contact).not.toContain('submit-contact-inquiry');
  });
  it('download page is a private-beta waitlist: no store buttons, no SMS form, no spec claims', () => {
    const stripped = download.replace('are not in the App Store or Google Play yet', '');
    for (const bad of ['App Store', 'Google Play', 'send-app-download-link', 'phone-pad', 'iOS 13', 'Android 10', 'Standard SMS', 'Get the App', 'Rhome is Here'])
      expect(stripped).not.toContain(bad);
    expect(download).toContain('are not in the App Store or Google Play yet');
    expect(download).toContain("invokeEdge<WaitlistResponse>('beta-waitlist-join'");
  });
  it('other marketing pages no longer say "Download Rhome"', () => {
    expect(marketing).not.toMatch(/Download Rhome|Download Now|label: 'Download'/);
  });
  it('honeypot renders no visible label text', () => {
    expect(honeypot).not.toContain('Leave this field empty');
    expect(honeypot).not.toMatch(/<label/);
  });
  it('contact/waitlist tables: RLS on, public access revoked, length limits; functions rate-limit and honour the honeypot', () => {
    const sql = read('supabase/migrations/20261201220000_contact_messages_beta_waitlist.sql');
    expect(sql).toMatch(/alter table public\.contact_messages enable row level security/);
    expect(sql).toMatch(/alter table public\.beta_waitlist enable row level security/);
    expect(sql).toMatch(/revoke all on public\.contact_messages from anon, authenticated/);
    expect(sql).toMatch(/revoke all on public\.beta_waitlist from anon, authenticated/);
    expect(sql).toMatch(/unique index[^;]*lower\(btrim\(email\)\)/);
    expect(sql).not.toMatch(/create policy/i);
    for (const f of ['contact-submit', 'beta-waitlist-join']) {
      const fn = read(`supabase/functions/${f}/index.ts`);
      expect(fn).toContain("company_website");
      expect(fn).toContain('MAX_PER_HOUR');
      expect(fn).not.toMatch(/api\.resend|twilio|sendgrid|fetch\(/i);
    }
  });
});
