import d3Fs from 'fs';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { needsTermsConsent, consentFieldsFromRow, TERMS_VERSION, CONSENT_COPY } from '../utils/legalConsent';
import { friendlyMessageError, HOST_NO_LISTING_TEXT } from '../utils/messageLimits';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('CTO-60 onboarding gates (Wave 1, Dec 14 2026)', () => {
  it('consent gate: shown when never accepted or an older version; not before draft 181 (column absent); staff exempt', () => {
    expect(needsTermsConsent({ role: 'renter' })).toBe(false); // column not in row yet
    expect(needsTermsConsent({ role: 'renter', termsAcceptedAt: null, termsVersion: null })).toBe(true);
    expect(needsTermsConsent({ role: 'host', termsAcceptedAt: '2026-12-01T00:00:00Z', termsVersion: '2026-11-01' })).toBe(true);
    expect(needsTermsConsent({ role: 'renter', termsAcceptedAt: '2026-12-14T00:00:00Z', termsVersion: TERMS_VERSION })).toBe(false);
    expect(needsTermsConsent({ role: 'admin', termsAcceptedAt: null })).toBe(false);
    expect(needsTermsConsent(null)).toBe(false);
  });

  it('row mapping keeps "absent" distinct from "never accepted"', () => {
    expect(consentFieldsFromRow({ id: 'x' })).toEqual({});
    expect(consentFieldsFromRow({ terms_accepted_at: null })).toMatchObject({ termsAcceptedAt: null, termsVersion: null, piChatLearningOptIn: false, piLearningEnabled: true, piAiSummaryAllowed: null });
  });

  it('Dec 29 2026: Pi disclosure uses verbatim Legal copy and removes Pi does not read chats today', () => {
    expect(CONSENT_COPY.termsLabel).toContain('Privacy Policy');
    expect(CONSENT_COPY.piPromptBody1).toContain('Pi');
    expect(CONSENT_COPY.piPromptBody2).toContain('Settings');
    expect(JSON.stringify(CONSENT_COPY)).not.toMatch(/does not read chats today/i);
  });

  it('RootNavigator shows the consent gate right after the birthday gate', () => {
    const s = read('navigation/RootNavigator.tsx');
    const b = s.indexOf('needsBirthday(user)) return <BirthdayGateScreen />');
    const c = s.indexOf('if (needsTermsConsent(user))');
    expect(b).toBeGreaterThan(0);
    expect(c).toBeGreaterThan(b);
    expect(c).toBeLessThan(s.indexOf('const needsRenterIntent'));
  });

  it('the server records the timestamp (draft 181 RPC uses now()) and guards the columns', () => {
    const sql = read('supabase/drafts/fixes/181_onboarding_consent_and_host_cold_message.sql');
    expect(sql).toContain('create or replace function public.record_terms_acceptance');
    expect(sql).toContain('v_at timestamptz := now()');
    expect(sql).toContain('trg_guard_consent_columns');
    expect(sql).toContain('trg_host_cold_message before insert on public.messages');
    expect(sql).toContain('trg_host_cold_message before insert on public.group_messages');
    expect(read('supabase/drafts/fixes/181_onboarding_consent_and_host_cold_message.rollback.sql')).toContain('drop function if exists public.enforce_host_cold_message()');
  });

  it('native onboarding has no Skip button (short, required)', () => {
    expect(read('screens/shared/ProfileQuestionnaireScreen.tsx')).toContain('!isLastStep && !isOnboarding ? (');
  });

  it('the host cold-message error reads clearly in the app', () => {
    expect(friendlyMessageError({ message: 'Post a listing to message renters first.' })).toBe(HOST_NO_LISTING_TEXT);
    expect(friendlyMessageError({ message: 'x', hint: 'host_no_listing' })).toBe(HOST_NO_LISTING_TEXT);
  });

  it("host dashboard is listing-first and only loads the signed-in host's listings", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const s = file('components/host/HostDashboardD3.tsx');
    expect(s).toContain('getMyListings(user.id)');
    expect(s).not.toMatch(/myListings\.length|myListings : allProperties|allProperties/);
    const title = s.indexOf('testID="host-dashboard-title"');
    const announcement = s.indexOf('<AnnouncementBanner embedded hostCard />');
    const mfa = s.indexOf('testID="host-dashboard-mfa-banner"');
    const start = s.indexOf('{listingsCard}');
    expect(title).toBeGreaterThan(-1);
    expect(announcement).toBeGreaterThan(title);
    expect(mfa).toBeGreaterThan(announcement);
    expect(start).toBeGreaterThan(mfa);
    expect(s.indexOf('{inquiriesCard}', start)).toBeGreaterThan(start);
    const mobile = s.lastIndexOf('{listingsCard}');
    expect(s.indexOf('{inquiriesCard}', mobile)).toBeGreaterThan(mobile);
    expect(s).not.toContain('{statsStrip}');
  });
});

describe('Dec 24 2026: new Terms/Privacy version and Continue disabled until agreed (Errol, 11:38 PM ET)', () => {
  it('TERMS_VERSION is 2026-12-24, so users who accepted 2026-12-14 are asked again', () => {
    expect(TERMS_VERSION).toBe('2026-12-24');
    expect(needsTermsConsent({ role: 'renter', termsAcceptedAt: '2026-12-14T00:00:00Z', termsVersion: '2026-12-14' })).toBe(true);
    expect(needsTermsConsent({ role: 'renter', termsAcceptedAt: '2026-12-24T00:00:00Z', termsVersion: '2026-12-24' })).toBe(false);
  });
  it('the server RPC stores whatever version the app sends (no hardcoded version)', () => {
    const sql = read('supabase/drafts/fixes/181_onboarding_consent_and_host_cold_message.sql');
    expect(sql).not.toContain('2026-12-14');
  });
  it('Continue is disabled while the Terms/Privacy box is unchecked, and the defensive guard stays', () => {
    const s = read('screens/auth/ConsentGateScreen.tsx');
    expect(s).toContain('disabled={saving || !agree}');
    expect(s).toContain('a11yState({ disabled: saving || !agree })');
    expect(s).not.toContain('disabled={saving} accessibilityRole="button" testID="consent-continue"');
    expect(s).toContain('if (!agree) { setError(COPY.mustAgree); return; }');
    expect(s).toContain('const [agree, setAgree] = useState(false);');
  });
});
