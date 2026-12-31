import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { parseLocalDate } from '../utils/dateUtils';
import { isInvalidAuthError } from '../utils/authErrors';
import {
  UNDER_2K_LABEL,
  UNDER_2K_MAX,
  effectiveExploreMaxPrice,
  toggleUnder2kState,
  syncQuickAfterModalApply,
  formatExplorePriceChip,
} from '../utils/explorePriceFilter';
import { safeInitials, firstNameOf } from '../utils/displayName';
import { previewFirstName } from '../utils/firstProfileWizard';

const read = (rel: string) => fs.readFileSync(rel, 'utf8');

describe('Pass 2 3-bot QA fixes (Dec 23 2026)', () => {
  it('1. Mark rented no longer sends nonexistent outreach_unlocked_at and surfaces errors', () => {
    for (const file of [
      'screens/web/WebMyListingsScreen.tsx',
      'screens/host/HostListingDetailScreen.tsx',
      'screens/host/MyListingsScreen.tsx',
    ]) {
      expect(read(file), file).not.toContain('outreach_unlocked_at');
    }
    const svc = read('services/listingService.ts');
    expect(svc).not.toContain("'outreach_unlocked_at'");
    expect(svc).not.toContain("select('is_rented, outreach_unlocked_at')");
    const webMy = read('screens/web/WebMyListingsScreen.tsx');
    expect(webMy).toContain('Could not mark as rented');
    expect(webMy).toContain('setError(msg)');
    expect(webMy).toContain('rented_date: null');
  });

  it('2. WebRoommateDetailScreen imports notifySidebarRefresh', () => {
    const src = read('screens/web/WebRoommateDetailScreen.tsx');
    expect(src).toMatch(/import\s*\{[^}]*notifySidebarRefresh[^}]*\}\s*from\s*['"]\.\.\/\.\.\/utils\/sidebarRefresh['"]/);
    expect(src).toContain('notifySidebarRefresh()');
  });

  it('3. WebCreateListing per-room discoverability & _listingCard label', () => {
    const wcl = read('screens/web/WebCreateListingScreen.tsx');
    expect(wcl).toContain('ROOMS_FOR_RENT_ENABLED');
    expect(wcl).toContain('price each open room separately');
    expect(wcl).toContain('web-rooms-for-rent-hint');
    const card = read('screens/web/host/_listingCard.tsx');
    // Batch 6 listing cards show beds, baths, views, and inquiries.
    expect(card).toContain('const meta = [beds, baths, viewsAllTimeLabel(views), inquiriesLabel(inquiries)]');
    expect(card).toContain('bedsLabelB6(p.bedrooms)');
    expect(card).toContain('<Text style={b.muted}>{meta}</Text>');
  });

  it('4. WebCreateListing address autocomplete race guard & stale coords clearing', () => {
    const wcl = read('screens/web/WebCreateListingScreen.tsx');
    expect(wcl).toContain('if (seq !== addrSeq.current) return;');
    expect(wcl).toContain('clearGeoCoords()');
    expect(wcl).toContain('regeocodeAddress(form.address, form.city, form.state)');
    expect(wcl).toContain("neighborhood: d.neighborhood || prev.neighborhood || ''");
    expect(wcl).toContain("city: d.city || ''");
  });

  it('5. parseLocalDate prevents UTC off-by-1 shift on YYYY-MM-DD', () => {
    const mar1 = parseLocalDate('2027-03-01');
    expect(mar1?.getFullYear()).toBe(2027);
    expect(mar1?.getMonth()).toBe(2);
    expect(mar1?.getDate()).toBe(1);
    const feb1 = parseLocalDate('2027-02-01T00:00:00.000Z');
    expect(feb1?.getMonth()).toBe(1);
    expect(feb1?.getDate()).toBe(1);
    expect(parseLocalDate('')).toBeNull();

    const prof = read('screens/web/WebProfileScreen.tsx');
    expect(prof).toContain('parseLocalDate(moveInRaw)');
    expect(prof).toContain('PrivateRNImage as Image');
    expect(prof).toContain('avatarLoadErr');
    expect(prof).toContain("roomPref === 'room' || roomPref === 'private'");
  });

  it('6. Onboarding refreshes AuthContext session so Get set up checklist stays fresh', () => {
    expect(read('screens/web/WebFirstProfileWizardScreen.tsx')).toContain('refreshAuthUser');
    expect(read('screens/web/WebRoommateOnboardingScreen.tsx')).toContain('refreshSession');
  });

  it('7. Onboarding step numbering excludes skipped steps dynamically', () => {
    const fpView = read('screens/web/firstProfile/FirstProfileWizardView.tsx');
    expect(fpView).toContain('hiddenStepIds');
    expect(fpView).toContain('visible.length');
    const rmOnb = read('screens/web/WebRoommateOnboardingScreen.tsx');
    expect(rmOnb).toContain('if (i !== step && isAnsweredStep(i)) return false;');
    expect(rmOnb).toContain("visibleIndex === 0 ? 'Exit' : 'Back'");
  });

  it('8. isInvalidAuthError detects stale refresh token / 401 / 42501', () => {
    expect(isInvalidAuthError({ status: 401, message: 'Unauthorized' })).toBe(true);
    expect(isInvalidAuthError({ code: '42501', message: 'permission denied for table users' })).toBe(true);
    expect(isInvalidAuthError({ code: 'refresh_token_not_found' })).toBe(true);
    expect(isInvalidAuthError({ message: 'Invalid Refresh Token: Refresh Token Not Found' })).toBe(true);
    expect(isInvalidAuthError({ message: 'JWT expired' })).toBe(true);
    expect(isInvalidAuthError({ code: '23505', message: 'duplicate key value' })).toBe(false);
    expect(isInvalidAuthError(null)).toBe(false);

    expect(read('contexts/AuthContext.tsx')).toContain('clearStaleSession');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('isInvalidAuthError(e)');
  });

  it('9. Under $2k pill syncs cleanly with Filters maxPrice & never raises a lower cap', () => {
    const onFrom2200 = toggleUnder2kState({ activeQuick: [], maxPrice: 2200, priorMaxPrice: null });
    expect(onFrom2200.activeQuick).toEqual([UNDER_2K_LABEL]);
    expect(onFrom2200.maxPrice).toBe(UNDER_2K_MAX);
    expect(onFrom2200.priorMaxPrice).toBe(2200);
    expect(formatExplorePriceChip(null, onFrom2200.maxPrice, onFrom2200.activeQuick)).toBeNull();

    const offRestored = toggleUnder2kState(onFrom2200);
    expect(offRestored.activeQuick).toEqual([]);
    expect(offRestored.maxPrice).toBe(2200);
    expect(offRestored.priorMaxPrice).toBeNull();

    const onFrom1800 = toggleUnder2kState({ activeQuick: [], maxPrice: 1800, priorMaxPrice: null });
    expect(onFrom1800.maxPrice).toBe(1800);
    expect(effectiveExploreMaxPrice(1800, [UNDER_2K_LABEL])).toBe(1800);
    expect(formatExplorePriceChip(null, 1800, [UNDER_2K_LABEL])).toBe('Up to $1,800');

    const offFrom1800 = toggleUnder2kState(onFrom1800);
    expect(offFrom1800.activeQuick).toEqual([]);
    expect(offFrom1800.maxPrice).toBe(1800);

    expect(syncQuickAfterModalApply([UNDER_2K_LABEL, 'Pet Friendly'], 2500)).toEqual(['Pet Friendly']);
    expect(syncQuickAfterModalApply([UNDER_2K_LABEL], 1500)).toEqual([UNDER_2K_LABEL]);
  });

  it('10. Minor UX & copy nits', () => {
    expect(safeInitials('[TEST] Closer H.')).toBe('CH');
    expect(firstNameOf('[TEST] Marketer Renter2')).toBe('Marketer');
    expect(previewFirstName('[TEST] Marketer Renter2')).toBe('Marketer');
    expect(previewFirstName('  Jane  Marie Doe ')).toBe('Jane');

    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('safeInitials(hostProfile?.name');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('Inquiry sent · View chat');
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('activeConv.listingTitle');
    expect(read('services/messageService.ts')).toContain('listingTitleById');
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain('!(isHostMode && (hostPaidPlan || hasHostPlan))');
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain('including this one');
    expect(read('screens/web/WebPrivacySecurityScreen.tsx')).toContain('Keeps this device signed in');
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).not.toContain('entire-apartment seekers');
    expect(read('components/MoneyField.tsx')).toContain("webVar('bg2')");
  });
});
