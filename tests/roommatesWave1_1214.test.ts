import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { renterTabsFor, RENTER_TABS } from '../utils/roleAccess';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('Roommates Wave 1 (CTO-65)', () => {
  const s = read('screens/renter/RoommatesScreen.tsx');
  it('whole-apartment renters do not get the Roommates tab', () => {
    expect(renterTabsFor('entire_apartment')).not.toContain('Roommates');
    expect(renterTabsFor('with_roommates')).toEqual(RENTER_TABS);
    expect(renterTabsFor(null)).toEqual(RENTER_TABS);
    expect(read('navigation/RenterTabNavigator.tsx')).toContain('renterTabsFor(');
  });
  it('no mid-deck swipe cap or upgrade prompts; no renter upsells', () => {
    expect(s).not.toContain("getUpgradePromptData('swipe_limit_reached'");
    expect(s).not.toContain('Upgrade for More');
    expect(s).not.toContain('setShowSuperLikeUpgradeModal(true)');
    expect(s).not.toContain('setShowUndoUpgradeModal(true)');
    expect(s).not.toContain('setShowSuperInterestUpsell(true)');
    expect(s).toContain('const canSeeAIMatch = true;');
    // Paid renter plans (renter-plans-1214): advanced filters are Elite only while RENTER_PAYWALL_ENABLED is ON; eliteLocked() is false while OFF.
    expect(read('components/RoommateFilterSheet.tsx')).toContain("const isLifestyleLocked = renterAccess.eliteLocked('advanced_filters');");
  });
  it('no fake local chat or match ids', () => {
    expect(s).not.toContain('super-conv-');
    expect(s).not.toMatch(/id: .match_\$\{Date\.now\(\)\}/);
    expect(s).toContain('const hasMatch = usedSupabase ? !!supabaseMatch : false;');
  });
  it('Pi entries on the card are coral and say Pi', () => {
    expect(s).not.toContain('>Ask AI<');
    expect(s).toContain("Ask Pi about {currentProfile.name?.split(' ')[0] || 'them'}");
  });
  it('host Browse Renters defaults to All; invites use the real listing and saved group', () => {
    const b = read('screens/host/BrowseRentersScreen.tsx');
    expect(b).toContain("useState<string>('all')");
    expect(b).toContain("['all', 'entire_apartment', 'room']");
    expect(b).not.toMatch(/user\.name \?\? '', .ag_\$\{Date\.now\(\)\}/);
    expect(b).toContain('user.id, user.name ?? \'\', inviteSheetGroupId,');
  });
});
