import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  SIGNUP_TOP_LEVEL_ROLES,
  HOST_LISTING_ROLES,
  storedHostTypeForRole,
  listingRoleFromSettings,
  settingsWithListingRole,
  hostRoleAlreadyChosen,
  isNonExemptHostRole,
} from '../utils/signupHostRoles';
import { hostTypeBadgeLabel } from '../utils/cardHostIdentity';
import { hostGenderPreferenceAllowed } from '../supabase/functions/_shared/matching/housingRules';
import { isLiveInHostListing } from '../supabase/functions/_shared/liveInHost';
import { listingQualifiesForLiveInGender, isIndividualHostAccount } from '../utils/liveInHostGenderAccess';
import { renterCardForHost } from '../supabase/functions/_shared/matching/housingRules';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

describe('signup: two top-level roles', () => {
  it('offers exactly Looking for a Place and Listing a Place', () => {
    expect(SIGNUP_TOP_LEVEL_ROLES.map((r) => r.key)).toEqual(['renter', 'host']);
    expect(SIGNUP_TOP_LEVEL_ROLES.map((r) => r.title)).toEqual(['Looking for a Place', 'Listing a Place']);
  });
  it('web and native signup both use the shared two-choice metadata and no longer list Agent / Company', () => {
    const web = read('screens/web/WebSignUpScreen.tsx');
    const native = read('screens/auth/SignUpFlow.tsx');
    expect(web).toContain('SIGNUP_TOP_LEVEL_ROLES');
    expect(native).toContain('SIGNUP_TOP_LEVEL_ROLES');
    expect(web).not.toContain("title: 'Agent'");
    expect(web).not.toContain("title: 'Company'");
    expect(native).not.toContain("label: 'Agent'");
    expect(native).not.toContain("label: 'Company'");
  });
  it('keeps the official social sign-up buttons on web signup', () => {
    expect(read('screens/web/WebSignUpScreen.tsx')).toContain('<SocialAuthButtons mode="signup"');
  });
});

describe('host onboarding: four host roles', () => {
  it('defines the four roles with 1-to-1 badges', () => {
    expect(HOST_LISTING_ROLES.map((r) => r.key)).toEqual(['live_in_host', 'landlord', 'agent', 'company']);
    expect(HOST_LISTING_ROLES.map((r) => r.title)).toEqual(['Live-in Host', 'Landlord / Owner', 'Licensed Agent', 'Management Company']);
    expect(HOST_LISTING_ROLES.map((r) => r.badge)).toEqual(['Live-in Host', 'Landlord', 'Agent', 'Company']);
  });
  it('stores Live-in Host and Landlord as host_type individual (DB CHECK allows individual | agent | company only)', () => {
    expect(storedHostTypeForRole('live_in_host')).toBe('individual');
    expect(storedHostTypeForRole('landlord')).toBe('individual');
    expect(storedHostTypeForRole('agent')).toBe('agent');
    expect(storedHostTypeForRole('company')).toBe('company');
  });
  it('remembers the role in privacy_settings without dropping other keys', () => {
    const merged = settingsWithListingRole({ profileVisible: true }, 'landlord');
    expect(merged).toEqual({ profileVisible: true, listing_role: 'landlord' });
    expect(listingRoleFromSettings(merged)).toBe('landlord');
    expect(listingRoleFromSettings({ listing_role: 'bogus' })).toBeNull();
    expect(listingRoleFromSettings(null)).toBeNull();
  });
  it('asks a new host once, and never re-asks agent / company or previously locked hosts', () => {
    expect(hostRoleAlreadyChosen({ hostType: 'individual' })).toBe(false);
    expect(hostRoleAlreadyChosen({ hostType: 'individual', privacySettings: { listing_role: 'landlord' } })).toBe(true);
    expect(hostRoleAlreadyChosen({ hostType: 'agent' })).toBe(true);
    expect(hostRoleAlreadyChosen({ hostType: 'company' })).toBe(true);
    expect(hostRoleAlreadyChosen({ hostType: 'individual', hostTypeLockedAt: '2026-12-01T00:00:00Z' })).toBe(true);
  });
  it('web and native host onboarding share the same four-role metadata, and the plan gate shows the picker', () => {
    expect(read('screens/web/WebHostOnboardingScreen.tsx')).toContain('HOST_LISTING_ROLES');
    expect(read('screens/host/onboarding/HostTypeSelectScreen.tsx')).toContain('HOST_LISTING_ROLES');
    expect(read('navigation/RootNavigator.tsx')).toContain("step === 'plan' && user.role === 'host' && !hostRoleAlreadyChosen(user as any)");
  });
});

describe('card badge: 1-to-1 mapping for all six states', () => {
  it('maps agent, broker, company, landlord, live-in host and plain host', () => {
    expect(hostTypeBadgeLabel('agent', false)).toBe('Agent');
    expect(hostTypeBadgeLabel('broker', true)).toBe('Broker');
    expect(hostTypeBadgeLabel('company', false)).toBe('Company');
    expect(hostTypeBadgeLabel('landlord', false)).toBe('Landlord');
    expect(hostTypeBadgeLabel('individual', true)).toBe('Live-in Host');
    expect(hostTypeBadgeLabel('individual', false)).toBe('Host');
    expect(hostTypeBadgeLabel('host', false)).toBe('Host');
    expect(hostTypeBadgeLabel('', null)).toBe('Host');
    expect(hostTypeBadgeLabel(null, false)).toBe('Host');
  });
  it('never labels agent / company / landlord as Live-in Host even if host_lives_in is true', () => {
    expect(hostTypeBadgeLabel('agent', true)).toBe('Agent');
    expect(hostTypeBadgeLabel('company', true)).toBe('Company');
    expect(hostTypeBadgeLabel('landlord', true)).toBe('Landlord');
  });
});

describe('Fair Housing: landlord / agent / broker / company are non-exempt', () => {
  const liveInRoom = { roomType: 'room', hostLivesIn: true, notPubliclyAssistedAttested: true };
  it('only an individual (live-in) host on an attested shared room may use a gender preference', () => {
    expect(hostGenderPreferenceAllowed({ ...liveInRoom, hostType: 'individual' })).toBe(true);
    for (const ht of ['landlord', 'agent', 'broker', 'company']) {
      expect(hostGenderPreferenceAllowed({ ...liveInRoom, hostType: ht }), ht).toBe(false);
      expect(isNonExemptHostRole(ht), ht).toBe(true);
    }
    expect(isNonExemptHostRole('individual')).toBe(false);
    expect(isNonExemptHostRole('individual', 'landlord')).toBe(true);
  });
  it('live-in host listing detection excludes landlord, agent, broker and company', () => {
    const l = { host_lives_in: true, room_type: 'shared_room' };
    expect(isLiveInHostListing({ ...l, host_type: 'individual' })).toBe(true);
    for (const ht of ['landlord', 'agent', 'broker', 'company']) {
      expect(isLiveInHostListing({ ...l, host_type: ht }), ht).toBe(false);
    }
  });
  it('gender access for hosts: landlord / agent / broker / company accounts never qualify', () => {
    const listing = { room_type: 'room', host_lives_in: true, not_publicly_assisted_attested_at: '2026-12-01' };
    expect(listingQualifiesForLiveInGender(listing, { role: 'host', hostType: 'individual' })).toBe(true);
    for (const ht of ['landlord', 'agent', 'broker', 'company']) {
      expect(isIndividualHostAccount({ role: 'host', hostType: ht }), ht).toBe(false);
      expect(listingQualifiesForLiveInGender(listing, { role: 'host', hostType: ht }), ht).toBe(false);
    }
  });
  it('non-exempt renter cards never carry age, gender or occupation', () => {
    const renter = { id: 'r1', age: 29, gender: 'woman', occupation: 'Nurse', budget_max: 2000, photos: [] };
    const card = renterCardForHost(renter, false) as Record<string, unknown>;
    expect(card.age).toBeUndefined();
    expect(card.gender).toBeUndefined();
    expect(card.occupation).toBeUndefined();
  });
});
