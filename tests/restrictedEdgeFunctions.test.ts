import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  excludeRestricted, restrictedIdSet, isRestrictedUser, dropRestricted, eitherRestricted,
} from '../supabase/functions/_shared/restricted';

const root = path.resolve(__dirname, '..');
const fnDir = path.join(root, 'supabase/functions');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

// Fake supabase client: users table with a set of restricted ids; records the queries it saw.
function fakeClient(restricted: string[]) {
  const calls: Array<{ table: string; ids: string[] }> = [];
  return {
    calls,
    from(table: string) {
      const q: any = { ids: [] as string[], onlyRestricted: false };
      q.select = () => q;
      q.in = (_c: string, ids: string[]) => { q.ids = ids; return q; };
      q.eq = (c: string, v: unknown) => { if (c === 'account_restricted' && v === true) q.onlyRestricted = true; return q; };
      q.then = (res: (v: unknown) => void) => {
        calls.push({ table, ids: q.ids });
        res({ data: q.ids.filter((i: string) => restricted.includes(i)).map((id: string) => ({ id })), error: null });
      };
      return q;
    },
  };
}

describe('restricted helpers (residual 3)', () => {
  it('excludeRestricted keeps NULL and false (".not(col, is, true)")', () => {
    const seen: unknown[] = [];
    const q: any = { not: (...a: unknown[]) => { seen.push(a); return q; } };
    expect(excludeRestricted(q)).toBe(q);
    expect(seen).toEqual([['account_restricted', 'is', true]]);
  });
  it('restrictedIdSet returns only restricted ids, dedupes, ignores empty values', async () => {
    const c = fakeClient(['r1']);
    const set = await restrictedIdSet(c, ['a', 'r1', 'r1', null, undefined, '']);
    expect([...set]).toEqual(['r1']);
    expect(c.calls).toHaveLength(1);
    expect(c.calls[0].ids).toEqual(['a', 'r1']);
  });
  it('restrictedIdSet chunks big lists (200 per read) and does no read for an empty list', async () => {
    const ids = Array.from({ length: 450 }, (_, i) => `u${i}`);
    const c = fakeClient(['u449']);
    const set = await restrictedIdSet(c, ids);
    expect(c.calls.map((x) => x.ids.length)).toEqual([200, 200, 50]);
    expect(set.has('u449')).toBe(true);
    const c2 = fakeClient([]);
    await restrictedIdSet(c2, []);
    expect(c2.calls).toHaveLength(0);
  });
  it('isRestrictedUser / eitherRestricted', async () => {
    const c = fakeClient(['r1']);
    expect(await isRestrictedUser(c, 'r1')).toBe(true);
    expect(await isRestrictedUser(c, 'ok')).toBe(false);
    expect(await isRestrictedUser(c, null)).toBe(false);
    expect(await eitherRestricted(c, 'ok', 'r1')).toBe(true);
    expect(await eitherRestricted(c, 'r1', 'ok')).toBe(true);
    expect(await eitherRestricted(c, 'ok', 'ok2')).toBe(false);
    expect(await eitherRestricted(c, 'ok', undefined)).toBe(false);
  });
  it('dropRestricted removes rows by id and keeps rows with no id', () => {
    const rows = [{ u: 'a' }, { u: 'r1' }, { u: null }];
    expect(dropRestricted(rows, new Set(['r1']), (r) => r.u)).toEqual([{ u: 'a' }, { u: null }]);
    expect(dropRestricted(null, new Set(['r1']), (r: { u: string }) => r.u)).toEqual([]);
  });
});

// Every Edge Function that uses the service-role key must either skip paused accounts in code (COVERED) or be exempt with a reason (EXEMPT).
const COVERED: Record<string, string> = {
  'calculate-match-scores': 'candidate pool excludes restricted',
  'notify-host-match-alerts': 'renter pool and hosts exclude restricted (matching gaps, Dec 15 2026)',
  'generate-group-suggestions': 'candidate pool excludes restricted',
  'match-groups-to-listings': 'candidate pool excludes restricted',
  'notify-new-matches': 'no notice or push to restricted',
  'activity-nudge': 'no nudge to restricted',
  'pi-auto-assemble': 'no auto group with restricted members',
  'pi-auto-expire': 'no notices to restricted',
  'pi-auto-notify': 'no notices to restricted',
  'pi-convert-group': 'no conversion with restricted members',
  'agent-pair-group': 'no pairing with restricted',
  'company-pair-group': 'no pairing with restricted',
  'company-auto-invite': 'no invites to restricted',
  'pi-host-matchmaker': 'candidate pool excludes restricted',
  'pi-rerank-deck': 'deck excludes restricted',
  'match-chat': 'AI chat refuses when either side is restricted',
  'ai-ask-about-profile': 'refuses when either side is restricted',
  'explain-match': 'refuses when either side is restricted',
  'pi-match-insight': 'refuses when either side is restricted',
  'ai-assistant': 'does not surface restricted targets',
  'ai-match-assistant': 'does not surface restricted targets',
  'send-group-invite': 'refuses when sender or invitee is restricted',
  'movein-checkin': 'no automated notice to restricted renters',
  'livein-host-score': 'refuses a restricted caller; restricted hosts / renters get no score and no learning signal',
};
const VIA_SHARED = ['send-push-notification'];   // goes through _shared/pushNotifications.ts (sendPushToUser/notifyUser)
const EXEMPT: Record<string, string> = {
  'pi-profile-ingest': 'internal private Pi profile event ingestion; never surfaces users to other users',
  'pi-profile-rollup': 'internal private Pi profile rollup & retention cleanup; never surfaces users to other users',
  'pi-profile-bulk-export': 'super-admin-only Pi profile bulk ZIP export with audit reason; never surfaces users to other users',
  'purge-deleted-accounts': 'cron-only (service role / CRON_SECRET); acts on accounts deleted 30+ days ago, never sends anything to a person',
  // payments and provider webhooks: act on the account holder's own billing, never pick other users
  'stripe-webhook': 'provider event for the payer', 'topup-webhook': 'provider event for the payer', 'revenuecat-webhook': 'provider event for the payer',
  'plaid-webhook': 'provider event for the owner', 'create-checkout-session': 'caller billing', 'create-super-message-checkout': 'caller billing', 'send-plan-purchase-receipt': 'billing receipt email for subscriber', 'create-subscription': 'caller billing',
  'create-topup-checkout': 'caller billing', 'create-billing-portal-session': 'caller billing', 'create-background-check': 'caller own check',
  'create-verification-session': 'caller own ID check; svc_identity_session_created refuses restricted/deleted accounts (draft 51)',
  'phone-verify-start': 'caller own phone check; svc_phone_start refuses restricted/deleted accounts (draft 50)', 'phone-verify-check': 'caller own phone check; svc_phone_record_check refuses restricted/deleted accounts (draft 50)',
  // the caller's own data only (a restricted caller is already blocked from writes by restricted_write_guard)
  'delete-account': 'must keep working for a paused user (deletion right)', 'request-data-export': 'must keep working for a paused user',
  'get-data-export-link': 'must keep working for a paused user', 'delete-data-export': 'must keep working for a paused user',
  'answer-daily-question': 'caller own answers', 'generate-daily-question': 'caller own question', 'ai-neighborhood-info': 'no user data, listings area text',
  'neighborhood-chat': 'caller chat about an area, no other users', 'analyze-chat-intent': 'caller own chat, reads participants through RLS-checked match',
  'instagram-oauth': 'caller own link', 'send-app-download-link': 'caller own SMS request', 'pi-parse-preferences': 'caller own text',
  'pi-live-qa': 'caller own profile logistics + public listing logistics only, replies only to the caller, no other users, no notices (Pi Phase 2)',
  'pi-listing-breakdown': 'public listing logistics only, cached breakdown has no user data, replies only to the caller (Pi Phase 2)',
  'pi-extend-deadline': 'caller (host) acts on own group; notices go through the notifications backstop', 'submit-roommate-profile': 'caller own profile',
  'verify-license': 'caller own license', 'verify-agent-license': 'caller own license',
  'listing-walkscore': 'no user data: saves public Walk Score / Transit Score on a listing (host-only or service role), no AI, never sends anything to a person',
  // forms and marketing from people who may not have an account
  'contact-submit': 'public form', 'submit-contact-inquiry': 'public form', 'beta-waitlist-join': 'public form',
  'send-reference-request': 'emails an outside reference, not an account', 'send-team-invite': 'emails by address, caller must be a team owner',
  // staff/admin and money jobs
  'admin-license-review': 'staff only', 'admin-reply-ticket': 'staff only: emails a support ticket reply to the ticket requester after an admin_users role check', 'reverify-licenses': 'staff cron over licenses, no notices to users', 'recalculate-badges': 'own badge math, no targeting',
  'aggregate-demand': 'anonymous aggregates', 'retry-affiliate-payout-emails': 'affiliate partner emails', 'send-affiliate-payout-receipt': 'affiliate partner emails',
  'send-affiliate-payout-summary': 'affiliate partner emails', 'send-affiliate-payout-void-notice': 'affiliate partner emails',
  'send-affiliate-yearly-summary': 'affiliate partner emails',
};

describe('service-role Edge Function inventory (residual 3)', () => {
  const dirs = fs.readdirSync(fnDir).filter((d) => fs.existsSync(path.join(fnDir, d, 'index.ts')));
  const serviceRole = dirs.filter((d) => fs.readFileSync(path.join(fnDir, d, 'index.ts'), 'utf8').includes('SERVICE_ROLE'));

  it('every service-role function is covered, goes through the shared push helper, or is exempt with a reason', () => {
    const unknown = serviceRole.filter((d) => !(d in COVERED) && !(d in EXEMPT) && !VIA_SHARED.includes(d));
    expect(unknown, `new service-role function(s) need a restricted-account decision: ${unknown.join(', ')}`).toEqual([]);
  });
  it('the maps do not drift: no stale names, no overlaps, every exemption has a reason', () => {
    for (const n of [...Object.keys(COVERED), ...Object.keys(EXEMPT), ...VIA_SHARED]) expect(serviceRole, n).toContain(n);
    for (const n of Object.keys(COVERED)) expect(n in EXEMPT, n).toBe(false);
    for (const [n, why] of Object.entries(EXEMPT)) expect(why.length, n).toBeGreaterThan(5);
  });
  for (const name of Object.keys(COVERED)) {
    it(`${name} uses the restricted helpers or the inline filter`, () => {
      const src = read(`supabase/functions/${name}/index.ts`);
      const viaHelper = src.includes('_shared/restricted.ts') && /excludeRestricted\(|restrictedIdSet\(|isRestrictedUser\(|dropRestricted\(|eitherRestricted\(/.test(src);
      const inline = /\.not\('account_restricted', 'is', true\)/.test(src);
      expect(viaHelper || inline).toBe(true);
    });
  }
  it('shared push helpers skip restricted accounts before sending anything', () => {
    const push = read('supabase/functions/_shared/pushNotifications.ts');
    expect(push).toMatch(/isRestrictedUser\(supabase, userId\)\) return \{ sent: 0, skipped: 'restricted' \}/);
    expect(read('supabase/functions/_shared/pi-utils.ts')).toMatch(/isRestrictedUser\(supabase, userId\)\) return 0/);
    expect(read('supabase/functions/send-push-notification/index.ts')).toContain('pushNotifications.ts');
  });
  it('draft mirrors of changed functions match the live source', () => {
    const mirror = path.join(root, 'supabase/drafts/fixes/functions');
    for (const d of fs.readdirSync(mirror)) {
      const a = path.join(mirror, d, 'index.ts'), b = path.join(fnDir, d, 'index.ts');
      if (d !== '_shared' && fs.existsSync(a) && fs.existsSync(b) && (d in COVERED)) expect(fs.readFileSync(a, 'utf8'), d).toBe(fs.readFileSync(b, 'utf8'));
    }
    expect(fs.readFileSync(path.join(mirror, '_shared/restricted.ts'), 'utf8')).toBe(fs.readFileSync(path.join(fnDir, '_shared/restricted.ts'), 'utf8'));
  });
});

describe('draft 19 / 20 packages', () => {
  const f = 'supabase/drafts/fixes/';
  for (const base of ['19_groups_address_visibility', '20_service_writes_skip_restricted']) {
    it(`${base}: draft, rollback and always-aborting test exist; test ends in a RAISE and has no COMMIT`, () => {
      expect(fs.existsSync(path.join(root, f + base + '.sql'))).toBe(true);
      expect(fs.existsSync(path.join(root, f + base + '.rollback.sql'))).toBe(true);
      const t = read(f + base + '.test_always_aborts.sql');
      expect(t).toMatch(/raise exception 'RESULT%'/);
      expect(t).not.toMatch(/^\s*commit\s*;/im);
    });
  }
  it('draft 19 is one restrictive SELECT policy that never touches the client', () => {
    const s = read(f + '19_groups_address_visibility.sql');
    expect(s).toMatch(/as restrictive\s+for select/i);
    expect(s).not.toMatch(/\bfor (insert|update|delete|all)\b/i);
  });
  it('draft 20 trigger exempts staff and account notices and is not callable by clients', () => {
    const s = read(f + '20_service_writes_skip_restricted.sql');
    expect(s).toContain('auth.uid()');
    expect(s).toMatch(/\^\(account_\|data_export\|legal_\)/);
    expect(s).toMatch(/revoke all on function public\.restricted_service_write_guard\(\) from public, anon, authenticated/i);
  });
});
