import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  PI_PROFILE_EFFECTIVE_DATE,
  PI_PROFILE_EFFECTIVE_DATE_LABEL,
  PI_PROFILE_PRIVACY_CONTACT,
  PI_PROFILE_LEGAL_STRINGS,
  isPiProfileCollectionActive,
} from '../constants/piProfileStrings';
import { CONSENT_COPY, consentFieldsFromRow } from '../utils/legalConsent';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('Pi Profiles Native (iOS + Android) Parity', () => {
  it('uses locked effective date (Jan 13, 2027 NY) and hello@rhomeapp.io contact', () => {
    expect(PI_PROFILE_EFFECTIVE_DATE).toBe('2027-01-13T05:00:00Z');
    expect(PI_PROFILE_EFFECTIVE_DATE_LABEL).toBe('January 13, 2027');
    expect(PI_PROFILE_PRIVACY_CONTACT).toBe('hello@rhomeapp.io');
    expect(isPiProfileCollectionActive(new Date('2027-01-13T04:59:59Z'))).toBe(false);
    expect(isPiProfileCollectionActive(new Date('2027-01-13T05:00:00Z'))).toBe(true);
  });

  it('uses verbatim Legal UI strings, plain "Review changes" link without brackets, and removes "Pi does not read chats today"', () => {
    expect(PI_PROFILE_LEGAL_STRINGS.notice_link).toBe('Review changes');
    expect(PI_PROFILE_LEGAL_STRINGS.notice_link).not.toMatch(/[\[\]]/);
    for (const f of [
      'constants/piProfileStrings.ts',
      'utils/legalConsent.ts',
      'screens/auth/ConsentGateScreen.tsx',
      'components/PiAiSummaryPromptModal.tsx',
      'components/PiNoticeBanner.tsx',
      'components/PiLearningSettingsToggle.tsx',
    ]) {
      // Only the released pre-launch consent checkbox retains its original wording until Pi profiles launch.
      const source = f === 'utils/legalConsent.ts'
        ? read(f).replace(/^export const LEGACY_CONSENT_PI_LABEL = .*$/m, '')
        : read(f);
      expect(source, f).not.toMatch(/does not read chats today/i);
    }
    expect(JSON.stringify(CONSENT_COPY)).not.toMatch(/does not read chats today/i);
  });

  it('does not treat legacy pi_chat_learning_opt_in = true as Allow (piAiSummaryAllowed stays null)', () => {
    const mapped = consentFieldsFromRow({
      terms_accepted_at: '2026-12-24T00:00:00Z',
      terms_version: '2026-12-24',
      pi_chat_learning_opt_in: true,
    });
    expect(mapped.piAiSummaryAllowed).toBeNull();
    expect(mapped.piLearningEnabled).toBe(true);
  });

  it('wires PiProfileOverlays in RootNavigator, PiLearningSettingsToggle in native ProfileScreen, and tracking in ExploreScreen', () => {
    expect(read('navigation/RootNavigator.tsx')).toContain('<PiProfileOverlays');
    expect(read('screens/shared/ProfileScreen.tsx')).toContain('<PiLearningSettingsToggle');
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('piProfileTracking');
    expect(read('components/PiLearningSettingsToggle.tsx')).toContain('setPiLearningEnabled(false)');
    expect(read('components/PiLearningSettingsToggle.tsx')).toContain('setPiAiSummaryAllowed(next)');
  });
});
