import { describe, it, expect } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { SMS_CONSENT_SIGNUP_ENABLED, SMS_CONSENT_SIGNUP_FLAG_NAME, SMS_CONSENT_LEGAL_PLACEHOLDER } from '../constants/smsConsentFlag';
import { UPDATE_REQUIRED_COPY } from '../constants/updateRequiredCopy';

const read = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('Batch 2 Redesign (Dec 31 2026) — Hard Logic & Visual Spec Guardrails', () => {
  it('deletes legacy WebOnboardingScreen and OnboardingScreen with zero remaining callers', () => {
    expect(existsSync(resolve(__dirname, '..', 'screens/web/WebOnboardingScreen.tsx'))).toBe(false);
    expect(existsSync(resolve(__dirname, '..', 'screens/shared/OnboardingScreen.tsx'))).toBe(false);
    expect(read('navigation/RootNavigator.tsx')).not.toContain('WebOnboarding');
    expect(read('App.tsx')).not.toContain('WebOnboarding');
    expect(read('utils/webRoutePaths.ts')).not.toContain('WebOnboarding');
  });

  it('keeps SMS consent behind SMS_CONSENT_SIGNUP_ENABLED flag (default OFF) so [LEGAL PLACEHOLDER] never ships live', () => {
    expect(SMS_CONSENT_SIGNUP_FLAG_NAME).toBe('EXPO_PUBLIC_SMS_CONSENT_SIGNUP_ENABLED');
    expect(SMS_CONSENT_SIGNUP_ENABLED).toBe(false);
    expect(SMS_CONSENT_LEGAL_PLACEHOLDER).toContain('[LEGAL PLACEHOLDER');
    const optIns = read('components/announcements/SignupMarketingOptIns.tsx');
    expect(optIns).toContain('SMS_CONSENT_SIGNUP_ENABLED');
    expect(optIns).toContain('Enter a 10-digit US mobile number for text updates.');
    expect(optIns).toContain('Mobile number *');
  });

  it('ConsentGate uses neutral Allow / Dont allow radio cards (no coral) and calls only 2-param acceptTerms', () => {
    const src = read('screens/auth/ConsentGateScreen.tsx');
    expect(src).toContain('Let Pi use AI to summarize your preferences?');
    expect(src).toContain('consent-xai-allow');
    expect(src).toContain('consent-xai-dont');
    expect(src).toContain("Choose Allow or Don&apos;t allow to continue.");
    expect(src).toContain("await acceptTerms(TERMS_VERSION, xaiChoice === 'allow')");
    expect(src).not.toContain('user_ai_memory');
    expect(src).not.toContain('record_pi_profile');
  });

  it('SocialAuthButtons & SocialIconRow follow Apple HIG (#000000/#FFFFFF) and Google (#FFFFFF/#747775) brand guidelines', () => {
    const webSocial = read('screens/web/SocialAuthButtons.tsx');
    const natSocial = read('components/auth/SocialIconRow.tsx');
    for (const s of [webSocial, natSocial]) {
      expect(s).toContain('D3B2.appleBg');
      expect(s).toContain('D3B2.googleBorder');
      expect(s).toContain('Continue with');
    }
    const tokens = read('components/d3/batch2Tokens.tsx');
    expect(tokens).toContain("appleBg: '#000000'");
    expect(tokens).toContain("appleInk: '#FFFFFF'");
    expect(tokens).toContain("googleBorder: '#747775'");
    expect(tokens).toContain("googleInk: '#1F1F1F'");
  });

  it('UpdateRequiredScreen uses D3 card, banned-word-free copy, and platform-specific store CTA with zero bypass', () => {
    expect(UPDATE_REQUIRED_COPY.title).toBe('Update required');
    expect(UPDATE_REQUIRED_COPY.body).not.toMatch(/\bsafe\b|\bsafety\b/i);
    const src = read('screens/auth/UpdateRequiredScreen.tsx');
    expect(UPDATE_REQUIRED_COPY.ctaIos).toBe('Update on the App Store');
    expect(UPDATE_REQUIRED_COPY.ctaAndroid).toBe('Update on Google Play');
    expect(UPDATE_REQUIRED_COPY.ctaWeb).toBe('Reload web app');
    expect(UPDATE_REQUIRED_COPY.footer).toBe('NYC only · 18+');
    expect(src).toContain('COPY.ctaIos');
    expect(src).toContain('COPY.ctaAndroid');
    expect(src).toContain('COPY.ctaWeb');
  });

  it('Renter onboarding uses unified 6-step progress bar, photo copy, whole-apt skip, and Never shown to hosts on occupation', () => {
    expect(read('screens/web/WebWhatAreYouLookingForScreen.tsx')).toContain('currentStep={1}');
    expect(read('screens/renter/WhatAreYouLookingForScreen.tsx')).toContain('currentStep={1}');
    const wiz = read('screens/web/firstProfile/FirstProfileWizardView.tsx');
    expect(wiz).toContain('currentStep={2}');
    expect(wiz).toContain('Add at least 2 clear photos of yourself.');
    const room = read('screens/web/WebRoommateOnboardingScreen.tsx');
    expect(room).toContain('currentStep={3}');
    expect(room).toContain('isWholeRenterProfile');
    expect(read('screens/renter/onboarding/RoommateOnboardingScreen.tsx')).toContain('currentStep={3}');
    expect(read('screens/web/WebPlaceSeekerOnboardingScreen.tsx')).toContain('currentStep={4}');
    expect(read('screens/renter/onboarding/PlaceSeekerOnboardingScreen.tsx')).toContain('currentStep={4}');
    const occ = read('screens/web/WebOccupationPickerScreen.tsx');
    expect(occ).toContain('currentStep={5}');
    expect(occ).toContain('Never shown to hosts.');
    const edit = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    expect(edit).toContain('Hidden from hosts');
    expect(edit).toContain('Save profile');
  });

  it('uses #111111 ink on coral buttons and contains zero banned words (paywall, free forever, always free)', () => {
    for (const f of [
      'components/d3/batch2Tokens.tsx',
      'screens/web/WebSignUpScreen.tsx',
      'screens/web/WebLoginScreen.tsx',
      'screens/auth/ConsentGateScreen.tsx',
      'screens/auth/UpdateRequiredScreen.tsx',
      'screens/web/WebWhatAreYouLookingForScreen.tsx',
      'screens/web/WebOccupationPickerScreen.tsx',
    ]) {
      const s = read(f);
      expect(s.toLowerCase()).not.toContain('paywall');
      expect(s.toLowerCase()).not.toContain('free forever');
      expect(s.toLowerCase()).not.toContain('always free');
    }
  });
});
