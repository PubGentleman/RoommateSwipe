import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  needsProfileQuestionnaire, needsBirthday, nextStepAfterProfile, webOnboardingProblem, isSocialProvider,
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

describe('needsBirthday (social sign-ups with no birthday)', () => {
  it.each(['google', 'apple', 'facebook', 'Google'])('%s with no birthday is gated', (p) => expect(needsBirthday({ role: 'renter', authProvider: p, birthday: null })).toBe(true));
  it('is not gated once a birthday exists', () => expect(needsBirthday({ role: 'renter', authProvider: 'google', birthday: '1999-05-05' })).toBe(false));
  it('blank birthday counts as missing', () => expect(needsBirthday({ role: 'host', authProvider: 'apple', birthday: '  ' })).toBe(true));
  it('email users are not gated (they pre-date the field or give it at sign-up)', () => expect(needsBirthday({ role: 'renter', authProvider: 'email', birthday: null })).toBe(false));
  it('staff are never gated', () => {
    expect(needsBirthday({ role: 'admin', authProvider: 'google', birthday: null })).toBe(false);
    expect(needsBirthday({ role: 'support', authProvider: 'google', birthday: null })).toBe(false);
  });
  it('provider helper', () => { expect(isSocialProvider('email')).toBe(false); expect(isSocialProvider(undefined)).toBe(false); expect(isSocialProvider('apple')).toBe(true); });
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
  it('validateSignup reuses it', () => expect(validateSignup({ fullName: 'A B', email: 'a@b.co', password: 'longenough', birthday: '2012-01-01' }, TODAY)).toMatch(/at least 18/));
  it('web questionnaire must be filled to finish onboarding', () => {
    const ok = { fullName: 'Jane Doe', birthday: '1998-01-01', gender: 'female', bio: 'x'.repeat(20) };
    expect(webOnboardingProblem(ok)).toBeNull();
    expect(webOnboardingProblem({ ...ok, fullName: ' ' })).toMatch(/name/);
    expect(webOnboardingProblem({ ...ok, birthday: '' })).toMatch(/birth/);
    expect(webOnboardingProblem({ ...ok, gender: '' })).toMatch(/describe/);
    expect(webOnboardingProblem({ ...ok, bio: 'short' })).toMatch(/20 characters/);
  });
});

describe('wiring (source checks)', () => {
  it('AuthContext no longer marks renters complete on first load', () => {
    const src = read('contexts/AuthContext.tsx');
    expect(src).not.toMatch(/role === 'renter'[^\n]*\n[^\n]*completeOnboardingStep\('complete'\)/);
    expect(src).not.toMatch(/update\(\{ onboarding_step: 'complete' \}\)[\s\S]{0,80}renter/);
    expect(src).toMatch(/mappedUser\.authProvider/);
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
  it('new/changed files stay under 300 lines', () => {
    for (const f of ['utils/onboardingGate.ts', 'utils/displayName.ts', 'screens/auth/BirthdayGateScreen.tsx'])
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
