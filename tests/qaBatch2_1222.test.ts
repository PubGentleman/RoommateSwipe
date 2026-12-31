import d3Fs from 'fs';
import { buildHostSafeRenterCard } from '../utils/hostTabsD3';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { safeInitials, firstNameOf, displayInitials } from '../utils/displayName';
import { webNotificationText, notificationNameIds } from '../utils/webNotificationCopy';

const read = (p: string) => readFileSync(require('path').join(__dirname, '..', p), 'utf8');

describe('QA batch 2 (Dec 22 2026)', () => {
  it('initials and first names skip leading tags like [TEST]', () => {
    expect(safeInitials('[TEST] Bot Designer Renter')).toBe('BR');
    expect(safeInitials('[TEST] Host')).toBe('H');
    expect(displayInitials('[TEST] Bot Designer Renter')).toBe('BR');
    expect(firstNameOf('[TEST] Bot Designer Renter')).toBe('Bot');
    expect(safeInitials('Jane D.')).toBe('JD');
    expect(safeInitials('CTO Test R.')).toBe('CR');
    expect(safeInitials('')).toBe('?');
  });

  it('web Button renders Feather icon names as icons, not text', () => {
    const src = read('screens/web/_shell.tsx');
    expect(src).toContain('<Feather name={icon as any}');
  });

  it('signup has no "Step 1 of 4" and no attorney-review note, and shows password rules', () => {
    const src = read('screens/web/WebSignUpScreen.tsx');
    expect(src).not.toContain('Step 1 of 4');
    expect(src).not.toContain('pending attorney review');
    expect(src).toContain('signup-password-rules');
    expect(src).toContain('First name');
  });

  it('marketing nav no longer says Join the Beta', () => {
    expect(read('screens/web/marketing/_shell.tsx')).not.toContain("label: 'Join the Beta'");
  });

  it('onboarding profile requires photos and separate first and last names', () => {
    const src = read('screens/web/WebProfileQuestionnaireScreen.tsx');
    // Edit profile addendum (Dec 31 2026): one Name field, saved to the existing first/last columns; photos minimum 2.
    expect(src).toContain("Add at least 2 photos.");
    expect(src).toContain('accessibilityLabel="Name"');
    expect(src).toContain('first_name = cleanNamePart(parts.firstName)');
  });

  it('first-profile wizard saves photos and bio and skips the removed name step', () => {
    expect(read('screens/web/WebFirstProfileWizardScreen.tsx')).toContain("await saveStep('photo', draft)");
  });

  it('roommate onboarding leaves budget and move-in to apartment preferences', () => {
    const src = read('screens/web/WebRoommateOnboardingScreen.tsx');
    expect(src).not.toContain('budget_min');
    expect(src).not.toContain('move_in_date');
  });

  it('budget slider header follows typed values', () => {
    expect(read('components/BudgetRangeSlider.tsx')).toContain('formatBudget(liveMin)');
  });

  it('Explore filters panel is opaque and cards show the listing title', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    expect(src).toContain("maxWidth: 520, backgroundColor: C.bg"); // opaque theme surface, light + dark (polish Dec 22)
    expect(src).toContain("title: l.title");
    expect(read('screens/web/_listings.ts')).toContain('title: typeof l.title');
  });

  it('group cards read member names from the joined user row', () => {
    expect(read('services/groupService.ts')).toContain('joined_at, user:users!group_members_user_id_fkey(id, display_name, avatar_url)');
    expect(read('utils/groupG1.ts')).toContain("displayNameOf(m?.user, '')");
  });

  it('new listings do not pre-check amenities; publish URL has no extra ?id', () => {
    expect(read('screens/web/WebCreateListingScreen.tsx')).toContain('  amenities: [],');
    expect(read('utils/leaveListingWizard.ts')).not.toContain('{ id: listingId, listingId }');
  });

  it('per-room controls are on My listings', () => {
    expect(read('screens/web/WebMyListingsScreen.tsx')).toContain('<RoomsManager');
  });

  it('settings mode label depends on current mode, plan label matches sidebar, toggles are switches', () => {
    const src = read('screens/web/WebSettingsScreen.tsx');
    expect(src).toContain("title={isHost ? 'Switch to Renter' : 'Switch to Host'}");
    expect(src).toContain('hostPlanBadge((user as any)?.hostSubscription?.plan)');
    expect(src).toContain('accessibilityRole="switch"');
  });

  it("D3 roommate card formats budgets with one dollar sign and never shows occupations", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const src = file('components/host/HostRoommatesDeckD3.tsx');
    const card = buildHostSafeRenterCard({ id: 'r1', display_name: 'Iris X.', occupation: 'Nurse', profile: { budget_min: 1400, budget_max: 1750 } });
    expect(card.budgetLabel).toBe('$1,400 – $1,750/mo');
    expect(JSON.stringify(card)).not.toContain('Nurse');
    expect(src).not.toContain('occupationLabel(');
    const code = src.replace(/\/\*[\s\S]*?\*\//g, '');
    expect(code).not.toMatch(/occupation/i);
  });

  it('notification copy uses the matched name and web wording', () => {
    expect(webNotificationText({ body: 'You matched with someone!', data: { other_user_id: 'u2' } } as any, { u2: 'Jane D.' })).toBe('You matched with Jane D.!');
    expect(webNotificationText({ body: 'You matched with someone!' })).toBe('You matched with someone!');
    expect(webNotificationText({ body: 'Open Rhome to see who sent you interest' })).not.toContain('Open Rhome');
    expect(notificationNameIds([{ body: 'You matched with someone!', data: { other_user_id: 'u2' } }])).toEqual(['u2']);
  });

  it('chat send and consent checkboxes are accessible', () => {
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('accessibilityLabel="Send"');
    expect(read('screens/auth/ConsentGateScreen.tsx')).toContain('accessibilityLabel={COPY.termsLabel}');
  });
});
