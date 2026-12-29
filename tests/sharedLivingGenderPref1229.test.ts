import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import {
  RENTER_GENDER_PREF_LABEL,
  RENTER_GENDER_PREF_HELPER,
  GENDER_PREF_CHIP_LABELS,
  getGenderPrefChips,
  LISTING_TYPE_ROOM_IN_HOST_HOME,
  LISTING_TYPE_ROOM_IN_HOST_HOME_LABEL,
  HOST_SHARED_HOME_PREF_SECTION,
  LIVE_IN_ATTESTATION_TEXT,
  LIVE_IN_ATTESTATION_VERSION,
  HOST_SHARED_HOME_PREF_HELPER,
  HOST_SHARED_HOME_FOOTNOTE,
  REPORT_REASON_HOST_NOT_LIVE_IN,
  decodeGenderPrefToChips,
  encodeChipsToGenderPref,
  toggleGenderPrefChip,
  formatGenderPrefSelection,
  formatSharedHomePreferenceChip,
  isEligibleSharedHomeListing,
} from '../constants/sharedLivingGenderPref';
import {
  GENDER_FIELD,
  getGenderFieldOptions,
  GENDER_PRIVACY_LINE,
  GENDER_TERMS_LINE,
  GENDER_TERMS_HARASSMENT_LINE,
} from '../constants/genderFieldCopy';
import { LISTING_REPORT_REASONS } from '../constants/reportBlock';
import { mapListingToProperty } from '../services/listingService';
import { mapToWebListing } from '../screens/web/_listings';
import { hostGenderPreferenceAllowed, gatedTenantGenderPreference } from '../supabase/functions/_shared/matching/housingRules.ts';
import { genderPreferenceAllows } from '../supabase/functions/_shared/matching/deck.ts';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('CTO-223: Legal verbatim strings', () => {
  it('renter control strings match Legal spec verbatim', () => {
    expect(RENTER_GENDER_PREF_LABEL).toBe('Roommate gender preference (optional)');
    expect(GENDER_PREF_CHIP_LABELS).toEqual({
      any: 'Open to anyone',
      woman: 'Women',
      man: 'Men',
      nonbinary: 'Nonbinary people',
    });
    expect(RENTER_GENDER_PREF_HELPER).toBe(
      "Applies only to roommates and to rooms in a home where the host lives. If you choose a preference, you won't see people who haven't shared a gender, and they won't see you. Gender is self-reported, and we don't verify it. Skipping means no preference."
    );
  });

  it('live-in host listing strings match Legal spec verbatim', () => {
    expect(LISTING_TYPE_ROOM_IN_HOST_HOME).toBe('room_in_host_home');
    expect(LISTING_TYPE_ROOM_IN_HOST_HOME_LABEL).toBe('Room in a home I live in');
    expect(HOST_SHARED_HOME_PREF_SECTION).toBe('Shared home preference (optional)');
    expect(LIVE_IN_ATTESTATION_TEXT).toBe(
      "I live in this home, and the room shares a kitchen, bathroom or other living space with me. This isn't publicly assisted housing, such as NYCHA, Mitchell-Lama or a building with a tax exemption like 421-a."
    );
    expect(HOST_SHARED_HOME_PREF_HELPER).toBe(
      "Allowed only because you share your home. You can't state a preference about anything else, such as age, race, religion, family, disability or source of income."
    );
    expect(HOST_SHARED_HOME_FOOTNOTE).toBe(
      'The host lives here and shares the home. Gender preferences are allowed only for shared homes.'
    );
  });

  it('Privacy Policy and Terms match Legal spec verbatim across constants and all 6 HTML files', () => {
    const expectedPrivacy =
      'Gender is optional and self-reported, and we do not verify it. If you add it, other people using the app may be able to see it. We use it for roommate matching, including roommate gender preferences, and for rooms in a home where the host lives and chooses a shared home preference. We do not use it for any other listings, and we do not send it to analytics, advertising partners or AI services.';
    const expectedTerms =
      "Gender preferences are allowed only for roommates and for rooms in a home the host lives in and shares. They're chosen by users, and Rhome does not endorse or encourage them. Hosts who don't live in the home can't use them.";

    expect(GENDER_PRIVACY_LINE).toBe(expectedPrivacy);
    expect(GENDER_PRIVACY_LINE).not.toContain('We do not use it for listings');
    expect(GENDER_TERMS_LINE).toBe(expectedTerms);
    expect(GENDER_TERMS_HARASSMENT_LINE).toBe(
      'Harassing or discriminating against someone because they are trans or Non-binary breaches these Terms.'
    );

    for (const f of ['privacy.html', 'web/privacy.html', 'static-pages/privacy.html']) {
      expect(read(f), f).toContain(expectedPrivacy);
      expect(read(f), f).not.toContain('We do not use it for listings');
    }
    for (const f of ['terms.html', 'web/terms.html', 'static-pages/terms.html']) {
      expect(read(f), f).toContain('Gender preferences are allowed only for roommates and for rooms in a home the host lives in and shares.');
      expect(read(f), f).toContain(GENDER_TERMS_HARASSMENT_LINE);
    }
  });
});

describe('CTO-223: Nonbinary flag & separation from Open to anyone', () => {
  it('shows Nonbinary self-gender and Nonbinary people chip when gender_nonbinary_enabled is ON, hides both when OFF', () => {
    expect(getGenderFieldOptions(true).map((o) => o.label)).toEqual(['Female', 'Male', 'Nonbinary', 'Prefer not to say']);
    expect(getGenderFieldOptions(false).map((o) => o.label)).toEqual(['Female', 'Male', 'Prefer not to say']);
    expect(getGenderPrefChips(true).map((c) => c.label)).toEqual(['Open to anyone', 'Women', 'Men', 'Nonbinary people']);
    expect(getGenderPrefChips(false).map((c) => c.label)).toEqual(['Open to anyone', 'Women', 'Men']);
  });

  it('keeps self-gender Nonbinary strictly separate from preference Open to anyone', () => {
    const selfLabels = GENDER_FIELD.options.map((o) => o.label);
    expect(selfLabels).toContain('Nonbinary');
    expect(selfLabels).not.toContain('Open to anyone');
    expect(GENDER_PREF_CHIP_LABELS.any).toBe('Open to anyone');
    expect(GENDER_PREF_CHIP_LABELS.nonbinary).toBe('Nonbinary people');
  });

  it('multi-select chip encoding/decoding handles all combinations cleanly', () => {
    expect(toggleGenderPrefChip('any', 'woman', true)).toBe('female_only');
    expect(toggleGenderPrefChip('female_only', 'nonbinary', true)).toBe('women_and_nonbinary');
    expect(toggleGenderPrefChip('women_and_nonbinary', 'man', true)).toBe('any'); // all 3 = Open to anyone
    expect(toggleGenderPrefChip('male_only', 'nonbinary', true)).toBe('men_and_nonbinary');
    expect(toggleGenderPrefChip('female_only', 'man', true)).toBe('women_and_men');
    expect(toggleGenderPrefChip('female_only', 'man', false)).toBe('any'); // all 2 when nonbinary OFF = Open to anyone
    expect(toggleGenderPrefChip('women_and_nonbinary', 'any', true)).toBe('any');
    expect(decodeGenderPrefToChips('men_and_nonbinary', true)).toEqual(['man', 'nonbinary']);
    expect(encodeChipsToGenderPref(['woman', 'nonbinary'], true)).toBe('women_and_nonbinary');
    expect(formatGenderPrefSelection('female_only', true)).toBe('Women');
    expect(formatGenderPrefSelection('women_and_nonbinary', true)).toBe('Women, Nonbinary people');
  });

  it('genderPreferenceAllows enforces reciprocal matching for all multi-select options', () => {
    expect(genderPreferenceAllows('men_and_nonbinary', 'man', 'man')).toBe(true);
    expect(genderPreferenceAllows('men_and_nonbinary', 'man', 'nonbinary')).toBe(true);
    expect(genderPreferenceAllows('men_and_nonbinary', 'man', 'woman')).toBe(false);
    expect(genderPreferenceAllows('women_and_men', 'woman', 'man')).toBe(true);
    expect(genderPreferenceAllows('women_and_men', 'woman', 'nonbinary')).toBe(false);
    expect(genderPreferenceAllows('female_only', 'woman', undefined)).toBeNull();
    expect(genderPreferenceAllows('female_only', 'woman', 'prefer_not_to_say')).toBeNull();
  });
});

describe('CTO-223: Fair Housing proof — NEVER on non-live-in listings, whole units, or AI', () => {
  it('public chip renders ONLY when listing_type = room_in_host_home AND live_in_attested = true AND not suspended', () => {
    expect(
      formatSharedHomePreferenceChip({
        listingType: 'room_in_host_home',
        liveInAttested: true,
        hostLivesIn: true,
        liveInPrefSuspended: false,
        preferredTenantGender: 'female_only',
      })
    ).toBe("Shared home · Host's preference: Women");

    // Non-live-in room -> null
    expect(
      formatSharedHomePreferenceChip({
        listingType: 'room',
        liveInAttested: true,
        hostLivesIn: false,
        preferredTenantGender: 'female_only',
      })
    ).toBeNull();

    // Whole unit -> null
    expect(
      formatSharedHomePreferenceChip({
        listingType: 'entire_apartment',
        liveInAttested: true,
        hostLivesIn: true,
        preferredTenantGender: 'female_only',
      })
    ).toBeNull();

    // Unattested room_in_host_home -> null
    expect(
      formatSharedHomePreferenceChip({
        listingType: 'room_in_host_home',
        liveInAttested: false,
        hostLivesIn: true,
        preferredTenantGender: 'female_only',
      })
    ).toBeNull();

    // Suspended by report -> null
    expect(
      formatSharedHomePreferenceChip({
        listingType: 'room_in_host_home',
        liveInAttested: true,
        hostLivesIn: true,
        liveInPrefSuspended: true,
        preferredTenantGender: 'female_only',
      })
    ).toBeNull();
  });

  it('mapListingToProperty and mapToWebListing strip preference from all non-live-in or unattested listings', () => {
    const nonLiveIn = {
      id: 'l-nonlivein',
      host_id: 'h1',
      title: '2BR in Astoria',
      rent: 2800,
      room_type: 'entire',
      listing_type: 'entire_apartment',
      host_lives_in: false,
      live_in_attested: false,
      preferred_tenant_gender: 'female_only',
      is_active: true,
    };
    const p1 = mapListingToProperty(nonLiveIn);
    const w1 = mapToWebListing(nonLiveIn);
    expect(p1.sharedHomeGenderPref).toBeUndefined();
    expect(w1.sharedHomeGenderPref).toBeUndefined();
    expect(isEligibleSharedHomeListing(nonLiveIn)).toBe(false);

    const eligible = {
      id: 'l-livein',
      host_id: 'h2',
      title: 'Room in my Crown Heights home',
      rent: 1350,
      room_type: 'room',
      listing_type: 'room_in_host_home',
      host_lives_in: true,
      live_in_attested: true,
      live_in_pref_suspended: false,
      preferred_tenant_gender: 'female_only',
      is_active: true,
    };
    const p2 = mapListingToProperty(eligible);
    const w2 = mapToWebListing(eligible);
    expect(p2.sharedHomeGenderPref).toBe('female_only');
    expect(w2.sharedHomeGenderPref).toBe('female_only');
    expect(isEligibleSharedHomeListing(eligible)).toBe(true);
  });

  it('non-individual hosts (landlord, agent, company) are always forced to any by housingRules', () => {
    for (const hostType of ['landlord', 'agent', 'company']) {
      expect(
        hostGenderPreferenceAllowed({
          listingType: 'room_in_host_home',
          roomType: 'room',
          hostLivesIn: true,
          hostType,
          liveInAttested: true,
        })
      ).toBe(false);
      expect(
        gatedTenantGenderPreference(
          { listingType: 'room_in_host_home', roomType: 'room', hostLivesIn: true, hostType, liveInAttested: true },
          'female_only'
        )
      ).toBe('any');
    }
  });

  it('no AI Edge Function or Pi service sends gender or gender preference to AI payloads', () => {
    const aiFiles = [
      'supabase/functions/ai-match-assistant/index.ts',
      'supabase/functions/explain-match/index.ts',
      'supabase/functions/ai-ask-about-profile/index.ts',
      'supabase/functions/pi-host-matchmaker/index.ts',
      'services/piMatchingService.ts',
    ];
    for (const f of aiFiles) {
      const src = read(f);
      expect(src, f).not.toMatch(/preferred_tenant_gender|sharedHomeGenderPref|household_gender_preference|live_in_attested/);
    }
  });

  it('report reason host_does_not_live_here is wired and migration clears preference pending staff review', () => {
    expect(LISTING_REPORT_REASONS.map((r) => r.id)).toContain(REPORT_REASON_HOST_NOT_LIVE_IN);
    const mig = read('supabase/migrations/20261229180000_shared_living_gender_pref.sql');
    expect(mig).toContain("listing_type = 'room_in_host_home'");
    expect(mig).toContain('live_in_attested is true');
    expect(mig).toContain('live_in_attestation_logs');
    expect(mig).toContain('trg_reports_clear_live_in_pref');
    expect(mig).toContain("'host_does_not_live_here'");
    expect(mig).toContain("'gender_nonbinary_enabled'");
    expect(LIVE_IN_ATTESTATION_VERSION).toBe('2026-12-29.v1');
    const rb = read('supabase/migrations/rollbacks/20261229180000_shared_living_gender_pref.rollback.sql');
    expect(rb).toContain('DROP TABLE IF EXISTS public.live_in_attestation_logs');
    expect(rb).toContain('DROP FUNCTION IF EXISTS public.filter_host_deck_candidates');
  });
});
