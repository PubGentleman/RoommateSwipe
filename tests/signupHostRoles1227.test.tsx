import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

import {
  isHostListingRoleComingSoon,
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
  it('stores all four roles 1-to-1: Live-in Host -> individual, Landlord / Owner -> landlord, Agent -> agent, Company -> company', () => {
    expect(storedHostTypeForRole('live_in_host')).toBe('individual');
    expect(storedHostTypeForRole('landlord')).toBe('landlord');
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
    expect(hostRoleAlreadyChosen({ hostType: 'landlord' })).toBe(true);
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

describe('migration 20261227130000: landlord allowed, agent / company legal hold kept (not applied to prod)', () => {
  const mig = read('supabase/migrations/20261227130000_add_landlord_and_enable_agent_company_host_roles.sql');
  const rb = read('supabase/migrations/rollbacks/20261227130000_add_landlord_and_enable_agent_company_host_roles.rollback.sql');
  it('allows landlord on users and groups host_type checks', () => {
    expect(mig).toMatch(/users_host_type_check[\s\S]*'individual'::text, 'landlord'::text, 'agent'::text, 'company'::text/);
    expect(mig).toMatch(/groups_host_type_check[\s\S]*'landlord'::text/);
  });
  it('set_my_host_setup accepts landlord, KEEPS the Dec 2 legal hold, keeps auth / lock / business-email / search_path checks', () => {
    expect(mig).toContain("p_host_type not in ('individual', 'landlord', 'company', 'agent')");
    expect(mig).toContain('Agent and company accounts are not available yet.');
    expect(mig).toContain("p_host_type in ('agent', 'company')")
    for (const keep of ['Not authenticated', 'This account is scheduled for removal.', 'This account type cannot be changed here.', 'Invalid account type.', 'Invalid license status.', 'Your host type is locked.', 'Agent and company accounts require a business email address.', "set search_path to ''", 'security definer', 'for update']) {
      expect(mig, keep).toContain(keep);
    }
  });
  it('rollback restores the old checks and the legal hold', () => {
    expect(rb).toContain("array['individual'::text, 'agent'::text, 'company'::text]");
    expect(rb).toContain('Agent and company accounts are not available yet.');
    expect(rb).not.toContain("'landlord'::text");
  });
  it('client saves Landlord as landlord and treats landlord as already chosen', () => {
    expect(read('services/accountSetupService.ts')).toContain("'individual' | 'landlord' | 'company' | 'agent'");
    expect(read('screens/web/WebHostOnboardingScreen.tsx')).toContain("savedHt === 'landlord'");
  });
});

describe('Agent / Company stay Coming soon in host onboarding (legal hold kept)', () => {
  it('marks only Licensed Agent and Management Company as coming soon', () => {
    expect(HOST_LISTING_ROLES.filter((r) => r.comingSoon).map((r) => r.key)).toEqual(['agent', 'company']);
    expect(isHostListingRoleComingSoon('agent')).toBe(true);
    expect(isHostListingRoleComingSoon('company')).toBe(true);
    expect(isHostListingRoleComingSoon('landlord')).toBe(false);
    expect(isHostListingRoleComingSoon('live_in_host')).toBe(false);
  });
  it('native/web gate picker and web host onboarding show the Coming soon badge and block selecting those roles', () => {
    const native = read('screens/host/onboarding/HostTypeSelectScreen.tsx');
    const web = read('screens/web/WebHostOnboardingScreen.tsx');
    // Dec 27 2026: the role cards moved into the shared Option 2 picker used by the native/web gate screen.
    const picker = read('components/host/HostRolePicker.tsx');
    expect(native).toContain('HostRolePicker');
    expect(picker).toContain('HOST_ROLE_COMING_SOON_LABEL');
    expect(picker).toContain('disabled={soon}');
    expect(native).toContain('isHostListingRoleComingSoon(selected)');
    expect(web).toContain('<HostRolePicker');
    expect(web).toContain('onSelect={(role) => { if (!isHostListingRoleComingSoon(role)) set({ hostType: role }); }}');
    expect(web).toContain('isHostListingRoleComingSoon(s.hostType)');
  });
});
