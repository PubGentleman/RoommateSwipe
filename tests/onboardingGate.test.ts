import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  needsProfileQuestionnaire, needsBirthday, nextStepAfterProfile, webOnboardingProblem, isUnderAgeRestricted,
} from '../utils/onboardingGate';
import { birthdayProblem, validateSignup } from '../utils/signupValidation';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const TODAY = new Date('2026-12-02T12:00:00');

describe('needsProfileQuestionnaire (new renters only)', () => {
  it('sends a renter who is still at step "profile"', () => expect(needsProfileQuestionnaire({ role: 'renter', onboardingStep: 'profile' })).toBe(true));
  it('never sends back a renter who is complete (281 live renters)', () => expect(needsProfileQuestionnaire({ role: 'renter', onboardingStep: 'complete' })).toBe(false));
  it('does not touch abandoned or other steps', () => {
    expect(needsProfileQuestionnaire({ role: 'renter', onboardingStep: 'abandoned' })).toBe(false);
    expect(needsProfileQuestionnaire({ role: 'renter', onboardingStep: null })).toBe(false);
  });
  it('hosts, admins and support use their own flow', () => {
    for (const role of ['host', 'admin', 'support']) expect(needsProfileQuestionnaire({ role, onboardingStep: 'profile' })).toBe(false);
  });
  it('null user', () => expect(needsProfileQuestionnaire(null)).toBe(false));
});

describe('nextStepAfterProfile', () => {
  it('renters finish (free, no plan screen)', () => expect(nextStepAfterProfile({ role: 'renter' })).toBe('complete'));
  it('hosts keep their old branch', () => {
    expect(nextStepAfterProfile({ role: 'host', hostType: 'agent' })).toBe('plan');
    expect(nextStepAfterProfile({ role: 'host' })).toBe('hostType');
  });
});

describe('needsBirthday (every signed-in account with no birthday)', () => {
  it.each(['renter', 'host'])('%s with no birthday is gated, whatever the sign-in method', (role) => {
    expect(needsBirthday({ role, birthday: null })).toBe(true);
    expect(needsBirthday({ role, birthday: undefined })).toBe(true);
    expect(needsBirthday({ role, birthday: '' })).toBe(true);
  });
  it('blank birthday counts as missing', () => expect(needsBirthday({ role: 'host', birthday: '  ' })).toBe(true));
  it('is not gated once a birthday exists', () => expect(needsBirthday({ role: 'renter', birthday: '1999-05-05' })).toBe(false));
  it('admin and support stay exempt', () => {
    expect(needsBirthday({ role: 'admin', birthday: null })).toBe(false);
    expect(needsBirthday({ role: 'support', birthday: null })).toBe(false);
  });
  it('a signed-out (null) user is never gated', () => expect(needsBirthday(null)).toBe(false));
  it('under-18 restricted state is recognised, other reasons are not', () => {
    expect(isUnderAgeRestricted({ restrictedReason: 'under_18' })).toBe(true);
    expect(isUnderAgeRestricted({ restrictedReason: 'spam' })).toBe(false);
    expect(isUnderAgeRestricted(null)).toBe(false);
  });
});

describe('birthdayProblem / web onboarding', () => {
  it('rejects under 18 with a clear message', () => expect(birthdayProblem('2010-01-01', TODAY)).toMatch(/at least 18/));
  it('rejects the day before the 18th birthday, accepts the 18th', () => {
    expect(birthdayProblem('2008-12-03', TODAY)).toMatch(/at least 18/);
    expect(birthdayProblem('2008-12-02', TODAY)).toBeNull();
  });
  it('rejects empty and impossible dates', () => {
    expect(birthdayProblem('', TODAY)).toMatch(/date of birth/);
    expect(birthdayProblem('2001-02-31', TODAY)).toMatch(/real date/);
  });
  it('validateSignup reuses it', () => expect(validateSignup({ firstName: 'A', lastName: 'B', email: 'a@b.co', password: 'longenough', birthday: '2012-01-01' }, TODAY)).toMatch(/at least 18/));
  it('web questionnaire must be filled to finish onboarding', () => {
    const ok = { fullName: 'Jane Doe', birthday: '1998-01-01', gender: 'female', bio: 'x'.repeat(20) };
    expect(webOnboardingProblem(ok)).toBeNull();
    expect(webOnboardingProblem({ ...ok, fullName: ' ' })).toMatch(/name/);
    expect(webOnboardingProblem({ ...ok, birthday: '' })).toMatch(/birth/);
    // gender is optional: skipping never blocks onboarding
    expect(webOnboardingProblem({ ...ok, gender: '' })).toBeNull();
    expect(webOnboardingProblem({ fullName: ok.fullName, birthday: ok.birthday, bio: ok.bio })).toBeNull();
    expect(webOnboardingProblem({ ...ok, bio: 'short' })).toMatch(/20 characters/);
  });
});

describe('wiring (source checks)', () => {
  it('AuthContext no longer marks renters complete on first load', () => {
    const src = read('contexts/AuthContext.tsx');
    expect(src).not.toMatch(/role === 'renter'[^\n]*\n[^\n]*completeOnboardingStep\('complete'\)/);
    expect(src).not.toMatch(/update\(\{ onboarding_step: 'complete' \}\)[\s\S]{0,80}renter/);
    expect(src).toMatch(/restrictedReason: supabaseUser\.restricted_reason/);
  });
  it('RootNavigator shows the birthday gate before the renter-intent screen, and routes new renters to the questionnaire', () => {
    const src = read('navigation/RootNavigator.tsx');
    expect(src.indexOf('needsBirthday(user)')).toBeGreaterThan(-1);
    expect(src.indexOf('needsBirthday(user)')).toBeLessThan(src.indexOf('needsRenterIntent'));
    expect(src).toMatch(/needsProfileQuestionnaire\(user\)/);
  });
  it('web questionnaire completes onboarding itself', () => {
    const src = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    expect(src).toMatch(/completeOnboardingStep\(nextStepAfterProfile\(user\)\)/);
  });
  it('birthday gate screen uses the server call and the shared validator', () => {
    const src = read('screens/auth/BirthdayGateScreen.tsx');
    expect(src).toMatch(/birthdayProblem/);
    expect(src).toMatch(/submitMyBirthday/);
    expect(read('services/accountSetupService.ts')).toMatch(/submit_my_birthday/);
  });
  it('the gate is no longer limited to social providers', () => {
    expect(read('utils/onboardingGate.ts')).not.toMatch(/isSocialProvider|SOCIAL_PROVIDERS|authProvider/);
    expect(read('contexts/AuthContext.tsx')).not.toMatch(/authProvider/);
  });
  it('under 18 only flags the account: no delete or wipe anywhere in the gate code or draft 15', () => {
    const code = ['screens/auth/BirthdayGateScreen.tsx', 'services/accountSetupService.ts', 'utils/onboardingGate.ts'].map(read).join('\n');
    expect(code).not.toMatch(/\.delete\(|deleteAccount|is_deleted|deleted_at|purge/i);
    const sql = read('supabase/drafts/fixes/15_birthday_required_and_age_check.sql').split('\n').filter((l) => !l.trim().startsWith('--')).join('\n');
    expect(sql).not.toMatch(/\bdelete\s+from\b|\bdrop\s+table\b|\btruncate\b|is_deleted\s*=\s*true/i);
    expect(sql).toMatch(/account_restricted = true, restricted_reason = 'under_18'/);
  });
  it('new/changed files stay under 300 lines', () => {
    for (const f of ['utils/onboardingGate.ts', 'utils/displayName.ts', 'screens/auth/BirthdayGateScreen.tsx', 'constants/birthdayGateCopy.ts'])
      expect(read(f).split('\n').length, f).toBeLessThanOrEqual(300);
  });
});

describe('draft 15 (birthday) is a reviewed-before-apply DRAFT', () => {
  const sql = read('supabase/drafts/fixes/15_birthday_required_and_age_check.sql');
  it('is marked draft / not applied / needs approval', () => {
    expect(sql).toMatch(/STATUS: DRAFT\. NOT APPLIED\. NEEDS REVIEW AND APPROVAL BEFORE APPLY/);
  });
  it('limits client writes to set-once, 18+', () => {
    expect(sql).toMatch(/enforce_birthday_rules/);
    expect(sql).toMatch(/auth\.role\(\)/);
    expect(sql).toMatch(/18 years/);
    expect(sql).toMatch(/create trigger users_enforce_birthday/);
    expect(sql).toMatch(/before insert or update of birthday|update of birthday/i);
  });
  it('flags under-18 instead of storing the date', () => {
    expect(sql).toMatch(/account_restricted = true, restricted_reason = 'under_18'/);
    expect(sql).toMatch(/submit_my_birthday/);
  });
  it('has a rollback and an always-aborting test script', () => {
    expect(read('supabase/drafts/fixes/15_birthday_required_and_age_check.rollback.sql')).toMatch(/drop trigger if exists users_enforce_birthday/i);
    expect(read('supabase/drafts/fixes/15_birthday_required_and_age_check.test_always_aborts.sql')).toMatch(/raise exception/i);
  });
});

describe('birthday gate copy and look', () => {
  const screen = read('screens/auth/BirthdayGateScreen.tsx');
  const copy = read('constants/birthdayGateCopy.ts');
  it("uses the Editor's final strings", () => {
    for (const t of ['Confirm your birthday', 'Your birthday', 'Confirm', "We've paused your account", 'Please enter a real date, like 04/15/1990.',
      "Rhome is for adults 18 and older, so we're asking for your birthday once to confirm you meet our age requirement. Nothing in your account is deleted or changed. If you turn on age-range matching, we'll also use your birthday to improve your matches.",
      "Rhome is for adults 18 and older, so we've paused your account for now."])
      expect(copy).toContain(t);
  });
  it("Legal: the paused copy has no 'Nothing has been deleted' and no 'contact us'", () => {
    const paused = copy.slice(copy.indexOf('underAge:'), copy.indexOf('errors:')).split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
    expect(paused).not.toMatch(/Nothing has been deleted/i);
    expect(paused).not.toMatch(/contact us/i);
  });
  it('PAUSED_NOT_VISIBLE_LINE exists but is not rendered until draft 17 (server-side restriction) is applied', () => {
    expect(copy).toMatch(/export const PAUSED_NOT_VISIBLE_LINE = 'Your profile is not visible to other users\.';/);
    expect(screen).not.toMatch(/PAUSED_NOT_VISIBLE_LINE/);
    expect(screen).not.toMatch(/not visible to other users/i);
    expect(copy).toMatch(/draft 17/);
  });
  it('the old "only to confirm your age" claim is gone; the age-range-matching use is stated', () => {
    expect(copy).not.toMatch(/use it only to confirm your age/);
    expect(copy).toMatch(/If you turn on age-range matching, we'll also use your birthday to improve your matches\./);
  });
  it('the opt-in claim holds: age-range matching is off by default in the client and the matcher', () => {
    expect(read('components/MatchingExtrasOptIn.tsx')).toMatch(/ageRangeEnabled: false/);
    expect(read('supabase/functions/_shared/matching/ageZodiac.ts')).toMatch(/DEFAULT_OPT_IN_SETTINGS: OptInSettings = \{ ageRangeEnabled: false/);
    expect(read('supabase/migrations/20261130000200_profile_lifestyle_optin_columns.sql')).toMatch(/age_range_opt_in\s+boolean NOT NULL DEFAULT false/);
  });
  it('carries the [FOR COUNSEL] marker on the body line', () => {
    expect(copy).toMatch(/\[FOR COUNSEL\][^\n]*\n(?:\s*\/\/[^\n]*\n)*\s*body:/);
  });
  it('the screen has no hard-coded user-facing strings (all from the constants file)', () => {
    expect(screen).toMatch(/birthdayGateCopy/);
    const jsxText = screen.match(/>\s*[A-Za-z][^<>{}]*</g) || [];
    expect(jsxText).toEqual([]);
    expect(screen).not.toMatch(/(?:title|label|message|placeholder)\s*[:=]\s*['"][A-Z]/);
  });
  it('uses the app palette (tokens), not raw hex colors', () => {
    expect(screen.replace(/'#FCA5A5'/, '')).not.toMatch(/['"]#[0-9a-fA-F]{3,8}['"]/);
    expect(screen).toMatch(/tokens\.primary/);
    expect(screen).toMatch(/tokens\.onPrimary/);
  });
  it('no contact button and no unconfirmed inbox address anywhere in the gate', () => {
    expect(screen + copy).not.toMatch(/hello@rhomeapp\.io|mailto:/i);
  });
  it('no retry after under-18: the paused screen has no date field, and an already-restricted account opens on it', () => {
    expect(screen).toMatch(/useState\(isAccountPaused\(user\)\)/);   // covers under_18 and any server-side restriction (tests/pausedAccount.test.tsx)
    expect(screen).toMatch(/paused \? \(/);
  });
});

describe('Privacy page (draft) carries the birthday sentence and stays a draft', () => {
  const page = read('screens/web/WebPrivacyPolicyScreen.tsx');
  it('has the approved sentence', () => {
    expect(page).toContain('We collect your birthday to confirm that you are 18 or older and, if you opt in to age-range matching, to improve your matches; it also counts toward your profile-completion progress.');
  });
  // Dec 24 2026: Errol asked to fix outdated lines and update the copy for his review. The loud orange
  // "Draft — pending attorney review" banner became one subtle review line; still no attorney-approval claim.
  it('uses the shared legal layout with no draft banner or review note and makes no review claim', () => {
    expect(page).toMatch(/LegalDraftPage/);
    const layout = read('screens/web/_legalDraft.tsx');
    expect(layout).toContain("export const LEGAL_REVIEW_NOTE = '';");
    expect(layout).not.toContain('Prepared for review');
    expect(layout).not.toContain('pending attorney review');
    expect(layout).not.toContain('#FFF4E5');
    expect(page).toContain('LEGAL_LAST_UPDATED');
    expect(layout).toContain("'Last updated: December 24, 2026'");
    expect(page).not.toMatch(/reviewed by|attorney[- ]approved|approved by counsel/i);
  });
});
