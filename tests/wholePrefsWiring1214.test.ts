import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('WholeApartmentPrefsForm wiring (CTO-55)', () => {
  it('phone onboarding: whole-apartment renters get the stepped form before onboarding completes', () => {
    const s = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect(s).toContain("if (user?.role === 'renter' && isWholeRenterProfile(user?.profileData)) { setWholePrefsStep(true); return; }");
    expect(s).toMatch(/<WholeApartmentPrefsForm userId=\{user\.id\}[^>]*stepped onSaved=\{finishWhole\} onSkip=\{finishWhole\}/);
    // the hook is declared with the other top-level hooks, before any early return of the native screen
    expect(s.indexOf('useState(false);\n\n  const isOnboarding')).toBeGreaterThan(0);
    expect(s.indexOf('const [wholePrefsStep')).toBeLessThan(s.indexOf('if (wholePrefsStep && user?.id)'));
  });
  it('phone profile edit: Apartment preferences entry, and that screen uses the whole-apartment form', () => {
    expect(read('screens/shared/ProfileQuestionnaireScreen.tsx')).toContain("navigate('ApartmentPreferences')");
    const ap = read('screens/shared/ApartmentPreferencesScreen.tsx');
    expect(ap).toContain('isWholeRenterProfile(user?.profileData)) return <WholeApartmentPrefsScreen');
    expect(ap).toContain('return <RoomApartmentPreferencesScreen />');
  });
  it('web: onboarding step, profile edit section and apartment preferences page', () => {
    const o = read('screens/web/WebPlaceSeekerOnboardingScreen.tsx');
    expect(o).not.toContain('<WholeApartmentPrefsForm');
    expect(o).toContain("<WebRoomPlaceSeekerOnboardingScreen key={whole ? 'whole' : 'room'} whole={whole} />");
    expect(o).toContain('<ApartmentPrefsForm');
    expect(o).toContain("sections={['budget', 'areas', 'movein']}");
    const e = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    // Edit profile addendum: whole-apartment renters get the whole-apartment Move details card.
    expect(e).toContain("tag: isWhole ? 'A whole apartment' : undefined");
    expect(e).toContain('profileUpdates.desired_bedrooms = bedrooms;');
    expect(read('screens/web/WebApartmentPreferencesScreen.tsx')).toContain('return <WebRoomApartmentPreferencesScreen />');
  });
});
