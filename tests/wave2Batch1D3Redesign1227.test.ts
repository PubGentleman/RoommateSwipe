import { readBatch8, batch8Target } from './helpers/batch8Source';
import d3Fs from 'fs';
import { HOST_D3 as d3HostTokens } from '../utils/hostTabsD3';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { WAVE2_D3, WAVE2_D3_CARD, WAVE2_D3_STATUS } from '../theme/wave2D3';

// Wave 2 Batch 1 D3 redesign (Dec 27 2026): regression guard for the 26 P0 findings and D3 tokens.

const root = path.join(__dirname, '..');
const read = readBatch8;

const FLOWS: Record<string, string[]> = {
  "Renter Onboarding & Questionnaire": [
    "screens/renter/onboarding/PlaceSeekerOnboardingScreen.tsx",
    "screens/renter/onboarding/RoommateOnboardingScreen.tsx",
    "screens/shared/OnboardingScreen.tsx",
    "screens/web/WebOnboardingScreen.tsx",
    "screens/web/WebPlaceSeekerOnboardingScreen.tsx",
    "screens/web/WebRoommateOnboardingScreen.tsx",
    "screens/shared/ProfileQuestionnaireScreen.tsx",
    "screens/web/WebProfileQuestionnaireScreen.tsx",
    "screens/web/WebFirstProfileWizardScreen.tsx",
    "screens/web/firstProfile/FirstProfileWizardView.tsx",
    "screens/renter/WhatAreYouLookingForScreen.tsx",
    "screens/web/WebWhatAreYouLookingForScreen.tsx",
    "screens/shared/LifestyleQuestionsScreen.tsx",
    "screens/web/WebLifestyleQuestionsScreen.tsx",
    "screens/shared/ApartmentPreferencesScreen.tsx",
    "screens/web/WebApartmentPreferencesScreen.tsx",
    "screens/renter/MatchPrioritiesScreen.tsx",
    "screens/web/WebMatchPrioritiesScreen.tsx",
    "components/OnboardingHeader.tsx",
    "components/AIQuestionCard.tsx"
  ],
  "Saved / Matches / Interests": [
    "screens/renter/SavedListingsScreen.tsx",
    "screens/web/WebSavedListingsScreen.tsx",
    "screens/renter/SavedSearchesScreen.tsx",
    "screens/web/WebSavedSearchesScreen.tsx",
    "screens/shared/MatchesListScreen.tsx",
    "screens/web/WebMatchesListScreen.tsx",
    "screens/shared/WhoLikedMeScreen.tsx",
    "screens/web/WebWhoLikedMeScreen.tsx",
    "screens/shared/MyInterestsScreen.tsx",
    "screens/web/WebMyInterestsScreen.tsx",
    "screens/shared/InterestedUsersScreen.tsx",
    "screens/web/WebInterestedUsersScreen.tsx",
    "screens/renter/ProfileViewsScreen.tsx",
    "screens/web/WebProfileViewsScreen.tsx"
  ],
  "Host Dashboard & Host Listings": [
    "screens/host/HostDashboardScreen.tsx",
    "screens/web/WebHostDashboardScreen.tsx",
    "screens/host/MyListingsScreen.tsx",
    "screens/web/WebMyListingsScreen.tsx",
    "screens/host/HostInquiriesScreen.tsx",
    "screens/web/WebHostInquiriesScreen.tsx",
    "screens/host/ApplicationsScreen.tsx",
    "screens/web/WebApplicationsScreen.tsx",
    "screens/host/HostListingDetailScreen.tsx",
    "screens/web/WebHostListingDetailScreen.tsx",
    "screens/web/host/_listingCard.tsx",
    "screens/web/host/_shell.tsx",
    "components/HostOnboardingChecklist.tsx",
    "components/HostPlanUsageCard.tsx"
  ],
  "My Group / Group Detail": [
    "screens/renter/MyGroupScreen.tsx",
    "screens/web/WebMyGroupScreen.tsx",
    "screens/shared/GroupInfoScreen.tsx",
    "screens/web/WebGroupInfoScreen.tsx",
    "screens/renter/ApartmentGroupScreen.tsx",
    "screens/web/WebApartmentGroupScreen.tsx",
    "screens/renter/GroupApartmentSuggestionsScreen.tsx",
    "screens/web/WebGroupApartmentSuggestionsScreen.tsx",
    "components/GroupMemberCard.tsx",
    "components/GroupShortlistCard.tsx",
    "components/groups/GroupMembersDetailList.tsx"
  ],
  "Settings": [
    "screens/web/WebSettingsScreen.tsx",
    "screens/shared/PrivacySecurityScreen.tsx",
    "screens/web/WebPrivacySecurityScreen.tsx",
    "screens/shared/AppearanceSettingsScreen.tsx",
    "components/MatchingExtrasSettingsCard.tsx",
    "components/MatchingExtrasOptIn.tsx",
    "components/PiLearningSettingsToggle.tsx",
    "components/LiveInHostGenderSettingsToggle.tsx",
    "components/EmailSettingsSheet.tsx",
    "screens/renter/PiAutoMatchSettingsScreen.tsx",
    "screens/web/WebPiAutoMatchSettingsScreen.tsx",
    "components/RoommateGenderSettingsToggle.tsx",
    "components/RoommateGenderOptIn.tsx"
  ],
  "Notifications": [
    "screens/shared/NotificationsScreen.tsx",
    "screens/web/WebNotificationsScreen.tsx",
    "screens/shared/NotificationPreferencesScreen.tsx",
    "screens/web/WebNotificationPreferencesScreen.tsx"
  ],
  "Billing / Subscription / Pricing": [
    "screens/shared/ManageSubscriptionScreen.tsx",
    "screens/web/WebManageSubscriptionScreen.tsx",
    "screens/shared/PlanComparisonScreen.tsx",
    "screens/web/WebPlanComparisonScreen.tsx",
    "screens/shared/PlanSelectionScreen.tsx",
    "screens/shared/PlansScreen.tsx",
    "screens/web/WebPlansScreen.tsx",
    "screens/shared/BillingHistoryScreen.tsx",
    "screens/web/WebBillingHistoryScreen.tsx",
    "screens/host/HostPricingScreen.tsx",
    "screens/web/WebHostPricingScreen.tsx",
    "screens/host/PricingScreen.tsx",
    "screens/host/HostSubscriptionScreen.tsx",
    "screens/web/WebHostSubscriptionScreen.tsx",
    "components/PaywallSheet.tsx",
    "components/InlinePlanCompare.tsx",
    "screens/shared/PaymentScreen.tsx",
    "screens/web/WebPaymentScreen.tsx",
    "screens/web/WebPaymentSuccessScreen.tsx"
  ]
};
const ALL = Object.values(FLOWS).flat();

function lum(hex: string) {
  const h = hex.replace('#', '');
  const c = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
function contrast(a: string, b: string) {
  const x = lum(a); const y = lum(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
const WHITE_FG = /(?<![A-Za-z])color\s*[:=]\s*\{?\s*['"](#fff|#ffffff|white)['"]/gi;

describe('D3 tokens', () => {
  it('uses the locked D3 palette and passes WCAG AA', () => {
    expect(WAVE2_D3.canvas).toBe('#F2F3F5');
    expect(WAVE2_D3.coral).toBe('#FF5A4A');
    expect(WAVE2_D3.onCoral).toBe('#111111');
    expect(WAVE2_D3.link).toBe('#C62F28');
    expect(WAVE2_D3.ink2).toBe('#4B5563');
    expect(WAVE2_D3_CARD).toMatchObject({ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' });
    expect(contrast(WAVE2_D3.onCoral, WAVE2_D3.coral)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(WAVE2_D3.link, WAVE2_D3.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(WAVE2_D3.ink2, WAVE2_D3.canvas)).toBeGreaterThanOrEqual(4.5);
    for (const s of Object.values(WAVE2_D3_STATUS)) expect(contrast(s.fg, s.bg)).toBeGreaterThanOrEqual(4.5);
  });
  it('covers all 7 flows', () => {
    expect(Object.keys(FLOWS)).toHaveLength(7);
    for (const f of ALL) expect(fs.existsSync(path.join(root, f))).toBe(true);
  });
  it.each(Object.entries(FLOWS))('%s wires the D3 canvas on web and native', (_name, list) => {
    const wired = list.filter((f) => read(f).includes('WAVE2_D3.canvas'));
    expect(wired.some((f) => f.startsWith('screens/web/'))).toBe(true);
    expect(wired.some((f) => /^screens\/(renter|host|shared)\//.test(f))).toBe(true);
  });
});

describe('P0: Group screens have no invisible white icons or spinners', () => {
  it.each(['screens/renter/MyGroupScreen.tsx', 'screens/renter/ApartmentGroupScreen.tsx', 'screens/renter/GroupApartmentSuggestionsScreen.tsx', 'components/GroupMemberCard.tsx', 'components/GroupShortlistCard.tsx'])('%s', (f) => {
    expect(read(f).match(WHITE_FG) ?? []).toEqual([]);
  });
  it('loading spinners are coral and back arrows are ink', () => {
    const mg = read('screens/renter/MyGroupScreen.tsx');
    expect(mg).toContain('<ActivityIndicator color="#FF5A4A" size="large" />');
    expect(mg).toContain('<Feather name="arrow-left" size={22} color="#111111" />');
    expect(read('screens/renter/ApartmentGroupScreen.tsx')).toContain('<ActivityIndicator color="#FF5A4A" size="large" />');
    expect(read('screens/renter/GroupApartmentSuggestionsScreen.tsx')).toContain('<Feather name="arrow-left" size={22} color="#111111" />');
  });
});

describe('P0: broken palette literals', () => {
  it.each(ALL)('%s has no literal palette.* color strings', (f) => {
    const s = read(f);
    expect(s).not.toMatch(/['"]palette\.[A-Za-z0-9]+['"]/);
    expect(s).not.toMatch(/linear-gradient\([^)]*palette\./);
  });
  it('Web Onboarding and Host Listing Detail use flat D3 fills', () => {
    expect(read('screens/web/WebOnboardingScreen.tsx')).not.toContain('linear-gradient');
    expect(read('screens/web/WebHostListingDetailScreen.tsx')).toContain("!heroPhoto && { backgroundColor: '#FFE9E6' }");
  });
});


// Batch 8 selected tabs are white on ink, which remains WCAG AA.
function withoutVerifiedDarkSelections(f: string, source: string): string {
  if (batch8Target(f) === 'components/batch8/ManageSubscriptionPanel.tsx' &&
      source.includes("cycleBtnSel: { backgroundColor: B8.ink, borderColor: B8.ink },")) {
    return source.replace("<Text style={[st.cycleText, BODY, sel && { color: '#FFFFFF' }]}>", '');
  }
  if (batch8Target(f) === 'screens/shared/PlansB8Screen.tsx' &&
      source.includes("backgroundColor: on ? B8.ink : 'transparent'")) {
    return source.replace("color: on ? '#FFFFFF' : B8.ink", "");
  }
  return source;
}

describe('P0: no white-on-coral regressions', () => {
  // Remaining white foregrounds sit only on dark photo scrims, lightboxes or dark destructive/success fills.
  const ALLOWED: Record<string, number> = {
    'screens/web/WebProfileQuestionnaireScreen.tsx': 1,
    'screens/web/firstProfile/FirstProfileWizardView.tsx': 1,
    'screens/host/MyListingsScreen.tsx': 1,
    'screens/host/ApplicationsScreen.tsx': 2,
    'screens/host/HostListingDetailScreen.tsx': 4,
    'screens/web/WebHostListingDetailScreen.tsx': 4,
    'screens/web/host/_listingCard.tsx': 1,
    'screens/web/WebGroupInfoScreen.tsx': 1,
    'components/PiLearningSettingsToggle.tsx': 3,
  };
  it.each(ALL)('%s', (f) => {
    let source = withoutVerifiedDarkSelections(f, read(f));
    if (f === 'screens/web/WebPiAutoMatchSettingsScreen.tsx') {
      const darkSelection = "<Text style={[s.chipText, active && { color: '#FFFFFF' }]}>{o}</Text>";
      expect(source).toContain("active && { borderColor: '#111111', backgroundColor: '#111111' }");
      expect(source).toContain(darkSelection);
      source = source.replace(darkSelection, '');
    }
    expect((source.match(WHITE_FG) ?? []).length).toBe(ALLOWED[f] ?? 0);
  });
  it.each(ALL)('%s has no conditional white foreground', (f) => {
    let source = withoutVerifiedDarkSelections(f, read(f));
    if (f === 'screens/renter/PiAutoMatchSettingsScreen.tsx') {
      for (const value of ['desiredRoommateCount', 'desiredBedroomCount']) {
        expect(source).toContain(value + " === opt.value ? { backgroundColor: '#111111' } : null");
        source = source.replace("{ color: " + value + " === opt.value ? '#FFFFFF' : theme.textSecondary }", '');
      }
    }
    expect(source).not.toMatch(/(?<![A-Za-z])color\s*[:=]\s*\{?[^,}\n]*\?\s*['"](#fff|#ffffff|white)['"]/i);

  });
  it('coral CTAs use ink', () => {
    expect(read('screens/web/WebOnboardingScreen.tsx')).toContain("ctaText: { fontSize: 17, fontWeight: '800', color: '#111111' }");
    expect(read('screens/web/WebSavedListingsScreen.tsx')).toContain("retryBtnText: { color: '#111111', fontSize: 14");
    expect(read('screens/shared/PlansScreen.tsx')).toContain("billingChipTextActive: { color: '#111111'");
    expect(read('components/PaywallSheet.tsx')).toMatch(/upgradeButtonText: \{\s*color: '#111111'/);
    expect(read('components/batch8/b8primitives.tsx')).toContain("btnCoral: { backgroundColor: B8.coral },");
    expect(read('components/batch8/b8primitives.tsx')).toContain("btnText: { fontSize: 15, fontWeight: '700', color: B8.ink, textAlign: 'center' }");
    expect(read('screens/web/marketing/_batch3.tsx')).toContain("ink: '#111111'");
    expect(read('components/EmailSettingsSheet.tsx')).toContain("disabled ? '#65676B' : '#111111'");
  });
  it('status badges use tint fills with ink text', () => {
    expect(read('screens/host/MyListingsScreen.tsx')).toContain("if (status === 'active') return '#E7F6EE';");
    expect(read('screens/host/MyListingsScreen.tsx')).toMatch(/statusBadgeText: \{\s*fontSize: 14,\s*fontWeight: '800',\s*color: '#111111'/);
    expect(read('screens/host/ApplicationsScreen.tsx')).toContain("if (status === 'approved') return '#E7F6EE';");
  });
  it("host dashboard price is ink and links are deep coral", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const s = file('components/host/HostDashboardD3.tsx');
    expect(d3HostTokens.ink).toBe('#111111');
    expect(d3HostTokens.deepCoral).toBe('#C62F28');
    expect(d3HostTokens.inkOnCoral).toBe('#111111');
    expect(s.slice(s.indexOf('  listingPrice: {'), s.indexOf('  listingTitle: {'))).toContain('color: HOST_D3.ink');
    expect(s.slice(s.indexOf('  deepLink: {'), s.indexOf('  emptyBox: {'))).toContain('color: HOST_D3.deepCoral');
    expect(s).not.toMatch(/(?<![A-Za-z])color: H\.primary\b/);
  });
  it('agent-invite notification is a white D3 card', () => {
    const s = read('screens/shared/NotificationsScreen.tsx');
    expect(s).not.toContain('#1a1a2e');
    expect(s).toContain("backgroundColor: '#FFFFFF', borderColor: 'rgba(17,17,17,0.08)'");
    expect(s).toContain("borderLeftWidth: 4, borderLeftColor: '#FF5A4A'");
    expect(read('screens/web/WebNotificationsScreen.tsx')).toContain("borderLeftWidth: 4, borderLeftColor: '#FF5A4A'");
  });
});

describe('Settings opt-ins default OFF', () => {
  it('Pi learning and AI summary settings load from getMyPiProfileSettings (AI summary off unless explicitly allowed)', () => {
    const s = read('components/PiLearningSettingsToggle.tsx');
    expect(s).toContain('const [aiAllowed, setAiAllowed] = useState(false);');
    expect(s).toContain('s.piAiSummaryAllowed === true');
  });
  it('live-in host gender, roommate gender and matching extras default OFF', () => {
    expect(read('components/LiveInHostGenderSettingsToggle.tsx')).toContain('const [on, setOn] = useState(false);');
    expect(read('components/RoommateGenderSettingsToggle.tsx')).toContain("{ optedIn: false, preference: 'any' }");
    const extras = read('components/MatchingExtrasOptIn.tsx');
    expect(extras).toContain('ageRangeEnabled: false');
    expect(extras).toContain('zodiacShow: false, zodiacCount: false');
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain('{ available: false, allow: false }');
  });
});

describe('P1/P2 polish', () => {
  it.each(ALL)('%s keeps text at 14px or larger', (f) => {
    const sizes = [...read(f).matchAll(/fontSize:\s*(\d+(?:\.\d+)?)/g)].map((m) => Number(m[1]));
    expect(sizes.filter((n) => n < 14)).toEqual([]);
    expect(read(f)).not.toMatch(/Typography\.small\b/);
  });
  it.each(ALL)('%s drops legacy colors', (f) => {
    expect(read(f)).not.toMatch(/#(3B82F6|60A5FA|4ECDC4|6C63FF|EC4899|1A1A2E|FF8787|2563EB|0F172A|4A9EFF|5B8CFF|5B7FFF|6366F1|7B5EA7|667EEA|764BA2|FF8E53)\b/i);
  });
  it.each(ALL)('%s uses Expo Feather icons', (f) => {
    expect(read(f)).not.toMatch(/from ['"][^'"]*VectorIcons['"]/);
  });
  it('frames desktop content', () => {
    expect(read('screens/web/host/_shell.tsx')).toContain("maxWidth: 1200, width: '100%', alignSelf: 'center'");
    expect(read('screens/web/WebProfileQuestionnaireScreen.tsx')).toContain("maxWidth: 720, width: '100%', alignSelf: 'center'");
  });
  it.each(['screens/renter/SavedSearchesScreen.tsx', 'screens/renter/ProfileViewsScreen.tsx', 'screens/host/ApplicationsScreen.tsx', 'screens/shared/NotificationPreferencesScreen.tsx'])('%s handles safe areas', (f) => {
    expect(read(f)).toContain('useSafeAreaInsets()');
  });
  it('keeps Android elevation on an unclipped wrapper', () => {
    const w = read('components/Wave2D3Card.tsx');
    expect(w).toContain("overflow: 'visible'");
    expect(w).toContain('android: { elevation: 2 }');
    for (const f of ['screens/shared/ProfileQuestionnaireScreen.tsx', 'components/AIQuestionCard.tsx', 'screens/host/MyListingsScreen.tsx', 'screens/web/host/_listingCard.tsx', 'components/GroupShortlistCard.tsx', 'screens/shared/ManageSubscriptionScreen.tsx', 'screens/host/HostPricingScreen.tsx']) {
      if (batch8Target(f) === 'components/batch8/ManageSubscriptionPanel.tsx') {
        expect(read(f)).toContain('<B8Card');
        const cards = read('components/batch8/b8primitives.tsx');
        // Batch 8 cards use flat white surfaces and hairlines rather than the previous shadow.
        expect(cards).toContain('card: { backgroundColor: B8.card, borderRadius: 16, borderWidth: 1, borderColor: B8.line');
        expect(cards).not.toMatch(/overflow: 'hidden'/);
      } else {
        expect(read(f)).toContain('<Wave2D3Shadow');
      }
    }
  });
  it('web inputs are 16px', () => {
    expect(read('screens/web/WebRoommateOnboardingScreen.tsx')).toContain('fontSize: 16, color: C.ink, minHeight: 140');
    expect(read('components/EmailSettingsSheet.tsx')).toContain('fontSize: 16, minHeight: 44');
  });
  it('onboarding budget slider meets the D3 type floor', () => {
    const s = read('components/BudgetRangeSlider.tsx');
    expect([...s.matchAll(/fontSize:\s*(\d+)/g)].map((m) => Number(m[1])).filter((n) => n < 14)).toEqual([]);
    expect(s).toContain("color: '#C62F28'");
  });
  it('adds no banned pricing copy', () => {
    for (const f of ALL) expect(read(f)).not.toMatch(/free forever/i);
  });
});
