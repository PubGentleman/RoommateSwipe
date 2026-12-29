import d3Fs from 'fs';
import d3Path from 'path';
// Phone app check, Dec 7 2026: regressions for the native screens fixed on branch native-fixes-1207.
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calls } from './mocks/supabase';
import { buildListingInterestRow, sendListingInterest } from '../services/listingInterestService';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('listing interest from the phone reaches the host', () => {
  beforeEach(() => { calls.length = 0; });
  it('builds the interest_cards row the host Inquiries screens read', () => {
    const row = buildListingInterestRow({ renterId: 'r', hostId: 'h', listingId: 'l', listingTitle: 'Room', note: ' hi ', compatibilityScore: 81.6, lifestyleTags: ['Clean'] });
    expect(row).toMatchObject({ sender_id: 'r', recipient_id: 'h', listing_id: 'l', action: 'like', status: 'pending', personal_note: 'hi', compatibility_score: 82, lifestyle_tags: ['Clean'] });
    for (const bad of ['renter_id', 'host_id', 'property_id', 'property_title', 'is_super_interest', 'id', 'created_at']) expect(row).not.toHaveProperty(bad);
  });
  it('inserts into interest_cards (not phone-only storage)', async () => {
    const r = await sendListingInterest({ renterId: 'r', hostId: 'h', listingId: 'l' });
    const ins = calls.find((c) => c.table === 'interest_cards' && c.op === 'insert');
    expect(ins?.args[0]).toMatchObject({ sender_id: 'r', recipient_id: 'h', listing_id: 'l', action: 'like' });
    expect(r.ok === false || typeof (r as any).cardId === 'string').toBe(true);
  });
  it('refuses your own listing and missing host without writing', async () => {
    expect((await sendListingInterest({ renterId: 'r', hostId: 'r', listingId: 'l' })).ok).toBe(false);
    expect((await sendListingInterest({ renterId: 'r', hostId: '', listingId: 'l' })).ok).toBe(false);
    expect(calls.filter((c) => c.op === 'insert')).toHaveLength(0);
  });
  it('ExploreScreen uses the service and no longer writes the old columns', () => {
    const s = read('screens/renter/ExploreScreen.tsx');
    expect(s).toContain('sendListingInterest(');
    expect(s).not.toMatch(/renter_id:\s*user\.id,\s*\n\s*host_id:/);
    expect(s).not.toContain('units_managed, license_number');
  });
});

describe('native screens only ask for columns that exist (live schema, Dec 7 2026)', () => {
  it('Browse renters: no profiles.bio / no_pets_allergy; own listings by host_id', () => {
    const s = read('screens/host/BrowseRentersScreen.tsx');
    const embed = s.slice(s.indexOf('profile:profiles('), s.indexOf(')', s.indexOf('profile:profiles(')));
    expect(embed).not.toMatch(/\bbio\b/);
    expect(embed).not.toMatch(/no_pets_allergy/);
    expect(s).not.toContain(".eq('created_by'");
  });
  it('listings are never filtered by created_by (the column is host_id)', () => {
    for (const f of ['screens/host/BrowseRentersScreen.tsx', 'screens/host/PiMatchedGroupsScreen.tsx', 'screens/host/AgentGroupBuilderScreen.tsx', 'screens/shared/DownloadDataScreen.tsx', 'services/reviewService.ts']) {
      const s = read(f);
      for (const m of s.matchAll(/from\('listings'\)[\s\S]{0,400}?;/g)) expect(m[0], f).not.toMatch(/\.eq\('created_by'/);
    }
  });
  it('Chat group header: named FKs, no is_admin / users.name / profile_picture / listings.status', () => {
    const s = read('screens/shared/ChatScreen.tsx');
    expect(s).toContain('listings!groups_listing_id_fkey');
    expect(s).toContain('users!group_members_user_id_fkey');
    expect(s).not.toContain("is_admin, users ( id, name, profile_picture");
  });
  it('Profile: search pause is read from and saved to profiles', () => {
    const s = read('screens/shared/ProfileScreen.tsx');
    expect(s).not.toMatch(/from\('users'\)\s*\.select\('search_paused/);
    expect(s).toContain('saveProfileRow(user!.id, { search_paused: true');
  });
  it('profile note save does not send the missing profile_note_updated_at column', () => {
    expect(read('contexts/AuthContext.tsx')).not.toMatch(/profile_note_updated_at:\s/);
  });
  it("host dashboard reads only existing inquiry and contact sources", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/host/HostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const s = file('components/host/HostDashboardD3.tsx');
    expect(s).not.toContain(".in('group_id', groupIds)");
    expect(s).not.toContain(".from('reviews')");
    expect(s).toContain(".select('id, first_name, display_name')");
    expect(s).toContain('getReceivedInterestCards(user.id)');
    expect(s).toContain('fetchHostListingContacts(user.id)');
    expect(file('navigation/HostTabNavigator.tsx')).toContain('unreadMessageCount');
  });
  it('deck asks for the most recently active renters first', () => {
    expect(read('services/discoverService.ts')).toContain("query.order('last_active_at', { ascending: false, nullsFirst: false }).limit(100)");
  });
  it('boost read selects only existing boosts columns', () => {
    expect(read('services/boostService.ts')).toContain(".select('id, user_id, is_active, expires_at, created_at, duration_hours')");
  });
});

describe('crash fixes', () => {
  it('Host analytics FunnelRow and renter-compatibility Avatar get theme from useTheme', () => {
    const a = read('screens/host/HostAnalyticsScreen.tsx');
    const fr = a.slice(a.indexOf('function FunnelRow('), a.indexOf('function FunnelRow(') + 600);
    expect(fr).toContain('const { theme } = useTheme();');
    const r = read('screens/host/RenterCompatibilityScreen.tsx');
    const av = r.slice(r.indexOf('const Avatar = ('), r.indexOf('const Avatar = (') + 400);
    expect(av).toContain('const { theme } = useTheme();');
  });
  it('recommendation cache write does not call .catch on a Postgrest builder', () => {
    expect(read('services/recommendationService.ts')).not.toMatch(/insert\(cacheRows\)\.catch/);
  });
  it('listing save failures and photo upload failures are shown, not hidden on the phone', () => {
    const s = read('screens/host/CreateEditListingScreen.tsx');
    expect(s).not.toContain("using local URI");
    expect(s).not.toMatch(/\} catch \{\n\s*const property: Property = \{\n\s*id: propertyId \|\| `prop_/);
    expect(s).toContain("title: isEditing ? 'Not saved' : 'Not posted'");
    const q = read('screens/shared/ProfileQuestionnaireScreen.tsx');
    expect(q).toContain('await uploadProfilePhoto(user!.id, localUri');
    expect(q).not.toMatch(/setPhotos\(prev => \[\.\.\.prev, (asset|manipulated)\.uri\]\)/);
  });
});
