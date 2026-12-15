import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getVerificationBadges, PHONE_BADGE_LABEL, ID_BADGE_LABEL, SELFIE_BADGE_LABEL } from '../utils/verificationBadges';
import { featureActive, PHONE_VERIFICATION_SWITCH, SELFIE_CHECK_SWITCH, PHONE_VERIFICATION_ACTIVE, SELFIE_CHECK_ACTIVE } from '../constants/verificationFlags';
import { PHONE_CONSENT_COPY, SELFIE_CONSENT_COPY, PHONE_CONSENT_STATUS, SELFIE_CONSENT_STATUS, PENDING_LEGAL_BANNER, consentIsApproved } from '../constants/verificationConsent';
import { phoneFlowReducer, initialPhoneState, phoneMessage, identityStatusText } from '../utils/verificationFlow';
import { ConsentBlock, PhonePanel, IdentityPanel, VerificationChips } from '../components/verification/VerificationPanels';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (dir: string, out: string[] = []): string[] => {
  for (const e of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    const rel = path.join(dir, e.name);
    if (e.isDirectory()) walk(rel, out); else if (/\.(ts|tsx)$/.test(e.name)) out.push(rel);
  }
  return out;
};

describe('badges show only what was checked', () => {
  it('nothing checked -> no badges; null user -> none', () => {
    expect(getVerificationBadges({})).toEqual([]);
    expect(getVerificationBadges(null)).toEqual([]);
    expect(getVerificationBadges({ verification: { phone: { verified: false } } })).toEqual([]);
  });
  it('phone only', () => expect(getVerificationBadges({ verification: { phone: { verified: true } } }).map((b) => b.label)).toEqual([PHONE_BADGE_LABEL]));
  it('ID only never produces a selfie badge (the old web screen mislabelled this)', () => {
    const labels = getVerificationBadges({ identity_verified: true, selfie_verified: false }).map((b) => b.label);
    expect(labels).toEqual([ID_BADGE_LABEL]);
  });
  it('ID + selfie + phone -> three separate chips, ID label says identity only', () => {
    const b = getVerificationBadges({ identity_verified: true, selfie_verified: true, verification: { phone: { verified: true } } });
    expect(b.map((x) => x.key)).toEqual(['phone', 'id', 'selfie']);
    expect(ID_BADGE_LABEL).toMatch(/identity only/i);
    expect(SELFIE_BADGE_LABEL).toMatch(/matched to ID/i);
  });
  it('labels never claim safety, trust, background or score', () => {
    for (const l of [PHONE_BADGE_LABEL, ID_BADGE_LABEL, SELFIE_BADGE_LABEL]) expect(l).not.toMatch(/safe|trust|background check|score|clear|approved/i);
  });
  it('the badge util has no score/level and the screens that show it keep the disclaimer', () => {
    expect(read('utils/verificationBadges.ts').replace(/\/\*[\s\S]*?\*\//g, '')).not.toMatch(/calculateTrustScore|trustScore|overall|level\b/);
    expect(read('components/verification/VerificationPanels.tsx')).toMatch(/BADGE_DISCLAIMER/);
  });
});

describe('verification never boosts ranking (static guard)', () => {
  const files = [
    ...walk('supabase/functions/_shared/matching'), 'utils/matchingCore.ts', 'utils/matchingAlgorithm.ts', 'services/discoverService.ts', 'services/matchWeightService.ts', 'services/matchLearningService.ts', 'services/compatibilityBreakdownService.ts',
    'supabase/functions/calculate-match-scores/index.ts', 'supabase/functions/pi-auto-assemble/index.ts', 'supabase/functions/pi-host-matchmaker/index.ts', 'supabase/functions/pi-rerank-deck/index.ts', 'supabase/functions/match-groups-to-listings/index.ts',
  ].filter((f) => fs.existsSync(path.join(root, f)));
  it('there are matching files to check', () => expect(files.length).toBeGreaterThan(8));
  it('none of them reads phone / ID / selfie verification state or the badge helpers', () => {
    for (const f of files) {
      const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/identity_verified|selfie_verified|selfieVerified|verification\??\.(phone|government_id|selfie)|verificationBadges|trustScore|verification_status|phone_verif/);
    }
  });
  it('the new verification modules are not imported by any matching file', () => {
    for (const f of files) expect(read(f), f).not.toMatch(/verification(Badges|Flow|Service|Flags|Consent)|identityChecks|phoneVerify/);
  });
});

describe('flags default OFF and need Legal approval', () => {
  it('both switches default to false and both consent wordings are pending Legal review', () => {
    expect(PHONE_VERIFICATION_SWITCH).toBe(false); expect(SELFIE_CHECK_SWITCH).toBe(false);
    expect(PHONE_CONSENT_STATUS).toBe('pending_legal_review'); expect(SELFIE_CONSENT_STATUS).toBe('pending_legal_review');
    expect(PHONE_VERIFICATION_ACTIVE).toBe(false); expect(SELFIE_CHECK_ACTIVE).toBe(false);
  });
  it('a switch alone is not enough; the wording must be approved too', () => {
    expect(featureActive(true, 'pending_legal_review')).toBe(false);
    expect(featureActive(false, 'approved')).toBe(false);
    expect(featureActive(true, 'approved')).toBe(true);
    expect(consentIsApproved('pending_legal_review')).toBe(false);
  });
});

describe('consent wording', () => {
  const all = [PHONE_CONSENT_COPY, SELFIE_CONSENT_COPY];
  it('has no placeholders or unfinished text', () => {
    for (const c of all) for (const t of [c.title, c.checkbox, c.agree, c.decline, ...c.bullets]) expect(t).not.toMatch(/\[[^\]]*\]|TBD|TODO|lorem|XXX|\{\{|<[^>]+>|\?\?\?/i);
  });
  it('selfie wording discloses: face geometry/biometric, vendor, what Rhome keeps, deletion, optional, not a background check', () => {
    const t = SELFIE_CONSENT_COPY.bullets.join(' ');
    expect(t).toMatch(/biometric/i); expect(t).toMatch(/Stripe/); expect(t).toMatch(/does not receive or keep/i);
    expect(t).toMatch(/delete/i); expect(t).toMatch(/optional/i); expect(t).toMatch(/not a background check/i);
    expect(t).toMatch(/never sell or share/i); expect(t).toMatch(/does not change who is shown/i);
  });
  it('phone wording discloses: one-time text, rates, hash + last 4 only, one account per number, no ranking effect', () => {
    const t = PHONE_CONSENT_COPY.bullets.join(' ');
    expect(t).toMatch(/one-time code/i); expect(t).toMatch(/rates may apply/i); expect(t).toMatch(/hashed/i); expect(t).toMatch(/last 4/i);
    expect(t).toMatch(/never see your number/i); expect(t).toMatch(/not change who is shown/i);
  });
  it('never promises safety, a "trusted" status or a guarantee', () => {
    for (const c of all) expect(c.bullets.join(' ')).not.toMatch(/\bsafe\b|trusted|guarantee|100%/i);
  });
});

describe('consent screen rendering', () => {
  const noop = () => undefined;
  it('shows the pending-Legal banner while the wording is not approved, and not once it is', () => {
    const pending = renderToStaticMarkup(React.createElement(ConsentBlock, { copy: SELFIE_CONSENT_COPY, status: 'pending_legal_review', accepted: false, onToggle: noop, onAgree: noop, onDecline: noop }));
    expect(pending).toContain(PENDING_LEGAL_BANNER);
    const approved = renderToStaticMarkup(React.createElement(ConsentBlock, { copy: SELFIE_CONSENT_COPY, status: 'approved', accepted: true, onToggle: noop, onAgree: noop, onDecline: noop }));
    expect(approved).not.toContain(PENDING_LEGAL_BANNER);
  });
  it('the agree button is disabled until the box is ticked; both choices are offered', () => {
    const off = renderToStaticMarkup(React.createElement(ConsentBlock, { copy: PHONE_CONSENT_COPY, status: 'pending_legal_review', accepted: false, onToggle: noop, onAgree: noop, onDecline: noop }));
    expect(off).toContain(PHONE_CONSENT_COPY.agree); expect(off).toContain(PHONE_CONSENT_COPY.decline);
    expect(off).toMatch(/aria-checked="false"/);
    expect(off).toMatch(/disabled/);
    const on = renderToStaticMarkup(React.createElement(ConsentBlock, { copy: PHONE_CONSENT_COPY, status: 'pending_legal_review', accepted: true, onToggle: noop, onAgree: noop, onDecline: noop }));
    expect(on).toMatch(/aria-checked="true"/);
  });
  it('every bullet of the wording is on screen', () => {
    const html = renderToStaticMarkup(React.createElement(ConsentBlock, { copy: SELFIE_CONSENT_COPY, status: 'approved', accepted: false, onToggle: noop, onAgree: noop, onDecline: noop }));
    for (const b of SELFIE_CONSENT_COPY.bullets) expect(html.replace(/&#x27;/g, "'")).toContain(b);
  });
});

describe('phone flow state machine', () => {
  const a = (s: any, ...acts: any[]) => acts.reduce(phoneFlowReducer, s);
  it('consent -> enter -> code -> verified', () => {
    let s = a(initialPhoneState, { type: 'loaded', verified: false, consented: false });
    expect(s.step).toBe('consent');
    s = a(s, { type: 'consentOk' }); expect(s.step).toBe('enter');
    s = a(s, { type: 'setPhone', value: '(718) 233-4567' }, { type: 'busy' }, { type: 'sendOk' }); expect(s.step).toBe('code'); expect(s.busy).toBe(false);
    s = a(s, { type: 'setCode', value: '12a3 45' }); expect(s.code).toBe('12345');
    s = a(s, { type: 'checkOk', last4: '4567' }); expect(s.step).toBe('verified'); expect(s.phone).toBe(''); expect(s.code).toBe('');
  });
  it('already verified loads straight to verified with last 4', () => expect(a(initialPhoneState, { type: 'loaded', verified: true, last4: '4567', consented: false })).toMatchObject({ step: 'verified', last4: '4567' }));
  it('wrong code clears the code and keeps the step', () => {
    const s = a({ ...initialPhoneState, step: 'code', code: '111111' }, { type: 'checkFail', reason: 'incorrect' });
    expect(s).toMatchObject({ step: 'code', code: '' }); expect(s.message).toBe(phoneMessage('incorrect'));
  });
  it('missing consent on send sends the user back to the consent step', () => expect(a({ ...initialPhoneState, step: 'enter' }, { type: 'sendFail', reason: 'consent_required' }).step).toBe('consent'));
  it('messages never reveal that a number is registered', () => {
    for (const r of ['cannot_use_number', 'try_later', 'incorrect', 'server_error']) expect(phoneMessage(r)).not.toMatch(/already (registered|in use|used|taken)|another account/i);
  });
  it('removed returns to enter with nothing kept; number is capped at 20 chars', () => {
    expect(a({ ...initialPhoneState, step: 'verified', last4: '4567' }, { type: 'removed' })).toMatchObject({ step: 'enter', last4: null, phone: '' });
    expect(a(initialPhoneState, { type: 'setPhone', value: '1'.repeat(50) }).phone.length).toBe(20);
  });
  it('identity status texts', () => { expect(identityStatusText('verified')).toBe('Verified'); expect(identityStatusText('requires_input')).toMatch(/try again/i); expect(identityStatusText(undefined)).toBe('Not verified'); });
});

describe('panels render', () => {
  const noop = () => undefined;
  it('phone panel shows only the current step; verified step shows last 4 and Remove', () => {
    const base = { consent: null, onPhone: noop, onCode: noop, onSend: noop, onCheck: noop, onEdit: noop, onRemove: noop };
    expect(renderToStaticMarkup(React.createElement(PhonePanel, { ...base, state: { ...initialPhoneState, step: 'enter' } }))).toContain('US mobile number');
    const v = renderToStaticMarkup(React.createElement(PhonePanel, { ...base, state: { ...initialPhoneState, step: 'verified', last4: '4567' } }));
    expect(v).toContain('ending 4567'); expect(v).toContain('Remove this check'); expect(v).not.toContain('US mobile number');
  });
  it('identity panel: ID-only button always; selfie button only when available; disclaimer always', () => {
    const base = { status: 'none' as const, verified: false, selfieMatched: false, onStartIdOnly: noop, onStartWithSelfie: noop };
    const off = renderToStaticMarkup(React.createElement(IdentityPanel, { ...base, selfieAvailable: false }));
    expect(off).toContain('Check my ID'); expect(off).not.toContain('ID and selfie'); expect(off).toContain('not that a person is safe');
    const on = renderToStaticMarkup(React.createElement(IdentityPanel, { ...base, selfieAvailable: true }));
    expect(on).toContain('Check my ID and selfie');
  });
  it('chips render one per badge and nothing when empty', () => {
    expect(renderToStaticMarkup(React.createElement(VerificationChips, { badges: [] }))).toBe('');
    const html = renderToStaticMarkup(React.createElement(VerificationChips, { badges: getVerificationBadges({ identity_verified: true }) }));
    expect(html).toContain(ID_BADGE_LABEL); expect(html).not.toContain(SELFIE_BADGE_LABEL);
  });
});

describe('screens: dead and unsafe phone paths are gone', () => {
  it('native screen no longer calls signInWithOtp / verifyOtp (which could create or switch to a phone-only account)', () => {
    const src = read('screens/shared/VerificationScreen.tsx');
    expect(src).not.toMatch(/signInWithOtp|verifyOtp/);
  });
  it('web screen no longer writes users.phone (the column does not exist in production)', () => {
    expect(read('screens/web/WebVerificationScreen.tsx')).not.toMatch(/update\(\{\s*phone/);
  });
  it('both screens gate the new panels behind the flags', () => {
    for (const f of ['screens/shared/VerificationScreen.tsx', 'screens/web/WebVerificationScreen.tsx']) {
      const src = read(f);
      expect(src).toMatch(/PHONE_VERIFICATION_ACTIVE/); expect(src).toMatch(/SELFIE_CHECK_ACTIVE/);
    }
  });
  it('the web "Selfie verified" label no longer comes from an ID-only flag', () => {
    const src = read('screens/web/WebVerificationScreen.tsx');
    expect(src).not.toMatch(/Selfie verified/);
    expect(src).toMatch(/selfieVerified: !!\(usr\.selfie_verified/);
  });
  it('no client code in the new files writes the verification flags directly', () => {
    for (const f of ['services/verificationService.ts', 'hooks/usePhoneVerification.ts']) expect(read(f)).not.toMatch(/\.from\('users'\)|updateUser|identity_verified|selfie_verified/);
  });
});

describe('SQL drafts 50 and 51 (static; the executable tests live beside them and ran in a local Postgres)', () => {
  const dir = 'supabase/drafts/fixes';
  const d50 = read(`${dir}/50_phone_verification.sql`); const d51 = read(`${dir}/51_identity_selfie_checks.sql`);
  it('each draft has a rollback and an always-aborting test (numbers 50+)', () => {
    for (const n of ['50_phone_verification', '51_identity_selfie_checks']) for (const ext of ['sql', 'rollback.sql', 'test_always_aborts.sql']) expect(fs.existsSync(path.join(root, dir, `${n}.${ext}`)), `${n}.${ext}`).toBe(true);
    for (const n of ['50_phone_verification', '51_identity_selfie_checks']) expect(read(`${dir}/${n}.test_always_aborts.sql`)).toMatch(/raise exception 'RESULT%'/);
  });
  it('no raw phone number column; only hash + last 4', () => {
    expect(d50).toMatch(/phone_hash text not null unique check \(phone_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
    expect(d50).toMatch(/phone_last4 text not null check \(phone_last4 ~ '\^\[0-9\]\{4\}\$'\)/);
    expect(d50).not.toMatch(/\b(phone|phone_number|e164|raw_phone)\s+text/i);
  });
  it('no image, face template, ID number, name or DOB column in draft 51', () => {
    const cols = d51.slice(d51.indexOf('create table'), d51.indexOf(');'));
    expect(cols).not.toMatch(/(image|photo|selfie_path|template|embedding|face_|id_number|first_name|last_name|dob|birth)/i);
  });
  it('neither draft alters public.users or grants anything on it; write helpers are service_role only', () => {
    for (const d of [d50, d51]) { expect(d).not.toMatch(/alter table public\.users/i); expect(d).not.toMatch(/grant [^;]* on (table )?public\.users/i); }
    expect(d50).toMatch(/revoke all on function public\.svc_phone_start[\s\S]*from public, anon, authenticated;\ngrant execute on function public\.svc_phone_start[\s\S]*to service_role;/);
    expect(d51).toMatch(/revoke all on function public\.svc_identity_session_created[\s\S]*from public, anon, authenticated;\ngrant execute on function public\.svc_identity_session_created[\s\S]*to service_role;/);
  });
  it('every SECURITY DEFINER function pins an empty search_path', () => {
    for (const d of [d50, d51]) for (const fn of d.match(/create or replace function [\s\S]*?\$\$;?/g)!) if (/security definer/.test(fn)) expect(fn).toMatch(/set search_path = ''/);
  });
  it('private tables have RLS on and no client privileges', () => {
    expect(d50).toMatch(/alter table private\.phone_verifications enable row level security/);
    expect(d50).toMatch(/revoke all on table private\.verification_consents, private\.phone_verifications, private\.verification_attempts from public, anon, authenticated/);
    expect(d51).toMatch(/revoke all on table private\.identity_checks from public, anon, authenticated/);
  });
  it('deletion: every private table cascades from auth.users', () => {
    expect((d50.match(/references auth\.users\(id\) on delete cascade/g) ?? []).length).toBe(3);
    expect(d51).toMatch(/references auth\.users\(id\) on delete cascade/);
  });
});
