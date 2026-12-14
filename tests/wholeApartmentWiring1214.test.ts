import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { INTEREST_LIMIT_TEXT, isInterestLimitError, interestErrorText } from '../utils/interestLimit';
import { sortInquiriesBestFit, inquiryFitRank } from '../utils/wholeApartment';

const read = (f: string) => readFileSync(join(__dirname, '..', f), 'utf8');

describe('Whole-apartment wiring (CTO-55)', () => {
  it('hidden limit: generic text only, recognized by the server hint', () => {
    expect(INTEREST_LIMIT_TEXT).toBe("You've reached today's limit, try again tomorrow");
    expect(isInterestLimitError({ message: 'x', hint: 'rhome_interest_limit' })).toBe(true);
    expect(isInterestLimitError({ message: "You've reached today's limit, try again tomorrow" })).toBe(true);
    expect(isInterestLimitError({ message: 'Pick 1 to 3 times that work for you.' })).toBe(false);
    expect(interestErrorText({ hint: 'rhome_interest_limit', message: 'whatever' }, 'f')).toBe(INTEREST_LIMIT_TEXT);
    expect(interestErrorText({}, 'fallback')).toBe('fallback');
  });
  it('no visible renter cap or paywall around interests', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).not.toContain('isPlaceSeeker() ? 15 : 5');
    expect(auth).not.toMatch(/Daily limit reached\. Renters can buy/);
    const ex = read('screens/renter/ExploreScreen.tsx');
    expect(ex).not.toContain("setPaywallFeature('Unlimited Interests')");
    expect(read('screens/shared/PlansScreen.tsx')).not.toContain('15 interests per day');
    expect(read('services/listingInterestService.ts')).toContain('interestErrorText(error');
    expect(read('services/apartmentInquiryService.ts')).toContain("interestErrorText(error, 'Could not send.')");
  });
  it('server limit drafted (50 / rolling 24h, shared); 182 drops the live 20/day check from 161', () => {
    const d = read('supabase/drafts/fixes/182_hidden_interest_limit.sql');
    expect(d).toContain(">= 50");
    expect(d).toContain("interval '24 hours'");
    expect(d).toContain("hint = 'rhome_interest_limit'");
    expect(d).toContain('BEFORE INSERT ON public.interest_cards');
    expect(d).toContain('BEFORE INSERT ON public.apartment_inquiries');
    expect(read('supabase/drafts/fixes/182_hidden_interest_limit.rollback.sql')).toContain('DROP TRIGGER IF EXISTS interest_cards_hidden_limit');
    // 161 is live (Dec 7) and stays as applied; 182 replaces send_apartment_inquiry without the inline 20/day check,
    // and its rollback puts the live version back.
    expect(read('supabase/drafts/fixes/161_apartment_inquiries.sql')).toContain('v_recent >= 20');
    expect(d).toContain('CREATE OR REPLACE FUNCTION public.send_apartment_inquiry(');
    expect(d).not.toContain('v_recent >= 20');
    const rb = read('supabase/drafts/fixes/182_hidden_interest_limit.rollback.sql');
    expect(rb).toContain('CREATE OR REPLACE FUNCTION public.send_apartment_inquiry(');
    expect(rb).toContain('v_recent >= 20');
  });
  it('host inbox: best fit first (budget covers rent, then what they shared, then newest)', () => {
    const rows = [
      { id: 'low', rent: 3000, shared: { budget_max: 2000, move_in_date: 'x', household_size: 1, pets: 'none' }, createdAt: '2026-12-14T10:00:00Z' },
      { id: 'unknown', rent: 3000, shared: { move_in_date: 'x' }, createdAt: '2026-12-14T11:00:00Z' },
      { id: 'fit-old', rent: 3000, shared: { budget_max: 3200, move_in_date: 'x' }, createdAt: '2026-12-13T10:00:00Z' },
      { id: 'fit-new', rent: 3000, shared: { budget_max: 3200, move_in_date: 'x' }, createdAt: '2026-12-14T09:00:00Z' },
      { id: 'fit-more', rent: 3000, shared: { budget_max: 3500, move_in_date: 'x', household_size: 2, pets: 'cat' }, createdAt: '2026-12-12T09:00:00Z' },
    ];
    expect(sortInquiriesBestFit(rows).map((r) => r.id)).toEqual(['fit-more', 'fit-new', 'fit-old', 'unknown', 'low']);
    expect(inquiryFitRank({ shared: {}, rent: null })).toBe(14);
    expect(read('components/wholeApartment/HostApartmentInquiries.tsx')).toContain('sortInquiriesBestFit(scoped.filter');
  });
  it('components are wired into phone and web screens', () => {
    expect(read('screens/renter/ExploreScreen.tsx')).toContain('<ApartmentInquirySheet');
    expect(read('screens/web/WebListingDetailScreen.tsx')).toContain('<ApartmentInquirySheet');
    expect(read('screens/host/HostInquiriesScreen.tsx')).toContain('<HostApartmentInquiries');
    expect(read('screens/web/WebHostInquiriesScreen.tsx')).toContain('<HostApartmentInquiries');
    expect(read('screens/renter/MyApartmentsScreen.tsx')).toContain('<MyApartmentInquiries');
    expect(read('screens/web/WebMyApartmentsScreen.tsx')).toContain('<MyApartmentInquiries');
    expect(read('navigation/MessagesStackNavigator.tsx')).toContain('name="MyApartments"');
    expect(read('navigation/RootNavigator.tsx')).toContain('name="WebMyApartments"');
    expect(read('screens/web/_shell.tsx')).toContain('WHOLE_RENTER_WEB_NAV');
    expect(read('screens/shared/MessagesScreen.tsx')).toContain("navigate('MyApartments')");
  });
});
