/**
 * Host roommate profile ("Show my roommate profile" for hosts in renter mode; Errol, Dec 14 2026).
 * Pure rules, the service with a mocked Supabase, the deck tag, and source guardrails for the server-side changes.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const state = vi.hoisted(() => ({
  userRow: null as any,
  userErr: null as any,
  profileRow: null as any,
  listings: [] as any[],
  rpcCalls: [] as { fn: string; args: any }[],
  rpcResult: { data: true, error: null } as any,
  updates: [] as any[],
}));

vi.mock('../lib/supabase', () => {
  const builder = (table: string) => {
    const q: any = {};
    for (const m of ['select', 'eq', 'neq', 'in', 'or', 'order', 'limit']) q[m] = () => q;
    q.then = (res: any) => Promise.resolve({ data: table === 'listings' ? state.listings : [], error: null }).then(res);
    return q;
  };
  return {
    supabase: {
      from: (t: string) => builder(t),
      rpc: (fn: string, args: any) => { state.rpcCalls.push({ fn, args }); return Promise.resolve(state.rpcResult); },
    },
  };
});
vi.mock('../lib/publicColumns', () => ({
  fetchMyUserRow: async () => ({ data: state.userRow, error: state.userErr }),
  fetchMyProfileRow: async () => ({ data: state.profileRow, error: null }),
}));
vi.mock('../services/listingService', () => ({
  updateListing: async (id: string, updates: any, userId?: string) => { state.updates.push({ id, updates, userId }); return { id }; },
}));

import {
  ROOMMATE_CANDIDATE_OR_FILTER, applyRoommateCandidateRoles, isRoommateCandidateRole, isAlsoHosting, excludeOwnListings,
  shouldShowHostLivesInTip, HOST_LIVES_IN_TIP, liveListingIds, roommateProfileMissingSteps, countsAsRenterForRoommateGates,
  hostRoommateServerEnabled, isNotAppliedYetError,
} from '../supabase/functions/_shared/hostRoommate';
import { HOST_ROOMMATE_PROFILE_ENABLED } from '../supabase/functions/_shared/featureFlags.ts';
import {
  loadHostRoommateState, setMyRoommateProfileVisible, pauseMyLiveListings, shouldRenderHostRoommateSwitch, pendingKey,
} from '../services/hostRoommateService';

const ROOT = path.resolve(__dirname, '..');
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const COMPLETE_PROFILE = { photos: ['p.jpg'], budget_max: 1800, preferred_neighborhoods: ['Bushwick'], cleanliness: 'tidy' };

beforeEach(() => {
  state.userRow = null; state.userErr = null; state.profileRow = null; state.listings = [];
  state.rpcCalls = []; state.rpcResult = { data: true, error: null }; state.updates = [];
});

describe('rollout switch', () => {
  it('ships OFF until draft 191 is applied', () => {
    expect(HOST_ROOMMATE_PROFILE_ENABLED).toBe(false);
  });
  it('Edge Functions can be turned on by env only with the exact string true', () => {
    expect(hostRoommateServerEnabled(false, undefined)).toBe(false);
    expect(hostRoommateServerEnabled(false, 'yes')).toBe(false);
    expect(hostRoommateServerEnabled(false, 'TRUE')).toBe(true);
    expect(hostRoommateServerEnabled(true, null)).toBe(true);
  });
});

describe('who is a roommate candidate', () => {
  it('renters always; hosts only when opted in and the switch is on; never agents or companies', () => {
    expect(isRoommateCandidateRole({ role: 'renter' }, false)).toBe(true);
    expect(isRoommateCandidateRole({ role: 'renter' }, true)).toBe(true);
    expect(isRoommateCandidateRole({ role: 'host', roommate_profile_visible: true }, false)).toBe(false);
    expect(isRoommateCandidateRole({ role: 'host', roommate_profile_visible: true }, true)).toBe(true);
    expect(isRoommateCandidateRole({ role: 'host', roommate_profile_visible: false }, true)).toBe(false);
    expect(isRoommateCandidateRole({ role: 'host' }, true)).toBe(false);
    expect(isRoommateCandidateRole({ role: 'agent', roommate_profile_visible: true }, true)).toBe(false);
    expect(isRoommateCandidateRole({ role: 'company', roommate_profile_visible: true }, true)).toBe(false);
    expect(isRoommateCandidateRole(null, true)).toBe(false);
  });

  it('the query helper keeps role = renter while off and uses the OR filter while on', () => {
    const rec = () => {
      const calls: [string, any[]][] = [];
      const q: any = { eq: (...a: any[]) => { calls.push(['eq', a]); return q; }, or: (...a: any[]) => { calls.push(['or', a]); return q; } };
      return { q, calls };
    };
    const off = rec(); applyRoommateCandidateRoles(off.q, false);
    expect(off.calls).toEqual([['eq', ['role', 'renter']]]);
    const on = rec(); applyRoommateCandidateRoles(on.q, true);
    expect(on.calls).toEqual([['or', [ROOMMATE_CANDIDATE_OR_FILTER]]]);
    expect(ROOMMATE_CANDIDATE_OR_FILTER).toBe('role.eq.renter,and(role.eq.host,roommate_profile_visible.is.true)');
  });
});

describe('"Also hosting" tag', () => {
  it('shows for a host on a deck row, never for renters, and an explicit false hides it', () => {
    expect(isAlsoHosting({ role: 'host' })).toBe(true);
    expect(isAlsoHosting({ role: 'host', roommate_profile_visible: true })).toBe(true);
    expect(isAlsoHosting({ role: 'host', roommate_profile_visible: false })).toBe(false);
    expect(isAlsoHosting({ role: 'renter' })).toBe(false);
    expect(isAlsoHosting(undefined)).toBe(false);
  });
  it('the deck item, web card and phone card carry it', () => {
    expect(read('services/discoverService.ts')).toMatch(/also_hosting: isAlsoHosting\(r\.item\)/);
    const web = read('screens/web/WebRoommatesScreen.tsx');
    expect(web).toMatch(/alsoHosting: p\.also_hosting === true/);
    expect(web).toMatch(/>Also hosting</);
    const ios = read('screens/renter/RoommatesScreen.tsx');
    expect(ios).toMatch(/alsoHosting: p\.also_hosting === true/);
    expect(ios).toMatch(/>Also hosting</);
  });
});

describe('own listings are never suggested back', () => {
  it('drops listings owned by the viewer or any group member, keeps the rest', () => {
    const ls = [{ id: 'a', host_id: 'me' }, { id: 'b', host_id: 'x' }, { id: 'c', hostId: 'friend' }, { id: 'd', host_id: null }];
    expect(excludeOwnListings(ls, ['me']).map((l) => l.id)).toEqual(['b', 'c', 'd']);
    expect(excludeOwnListings(ls, ['me', 'friend']).map((l) => l.id)).toEqual(['b', 'd']);
    expect(excludeOwnListings(ls, []).map((l) => l.id)).toEqual(['a', 'b', 'c', 'd']);
    expect(excludeOwnListings(ls, [null, undefined]).length).toBe(4);
  });
  it('Explore (web + phone), Pi listing picks, For You and group suggestions exclude them', () => {
    expect(read('services/listingService.ts')).toMatch(/if \(filters\?\.excludeHostId\) q = q\.neq\('host_id', filters\.excludeHostId\)/);
    expect(read('screens/renter/ExploreScreen.tsx')).toMatch(/excludeHostId: user\?\.id/);
    expect(read('screens/web/WebExploreScreen.tsx')).toMatch(/useWebListings\(\{ excludeHostId:/);
    expect(read('screens/web/_listings.ts')).toMatch(/getListings\(\{ pageSize: 50, excludeHostId \}\)/);
    const ai = read('supabase/functions/ai-match-assistant/index.ts');
    expect(ai).toMatch(/getNearbyListings\(supabase, profile, user\.id\)/);
    expect(ai).toMatch(/query = query\.neq\('host_id', userId\)/);
    expect(read('supabase/functions/ai-assistant/index.ts')).toMatch(/query = query\.neq\('host_id', userId\)/);
    expect(read('services/recommendationService.ts').match(/host_id === userId/g)?.length).toBe(2);
    expect(read('services/groupFeaturesService.ts')).toMatch(/memberHostIds\.has\(String\(x\.l\.host_id\)\)/);
    expect(read('screens/renter/GroupApartmentSuggestionsScreen.tsx')).toMatch(/excludeOwnListings\(/);
    expect(read('supabase/functions/match-groups-to-listings/index.ts')).toMatch(/if \(memberIds\.includes\(listing\.host_id\)\) continue;/);
  });
});

describe('switch rules', () => {
  it('tip only when a non-archived listing says the host lives there', () => {
    expect(shouldShowHostLivesInTip([{ host_lives_in: true }])).toBe(true);
    expect(shouldShowHostLivesInTip([{ host_lives_in: true, is_archived: true }])).toBe(false);
    expect(shouldShowHostLivesInTip([{ host_lives_in: false }, { host_lives_in: null }])).toBe(false);
    expect(shouldShowHostLivesInTip([])).toBe(false);
    expect(HOST_LIVES_IN_TIP).toBe("Your listing already finds you roommates. Turn this on only if you're also looking for a new place.");
  });
  it('"Pause my listing" touches live listings only', () => {
    expect(liveListingIds([
      { id: 'live' }, { id: 'live2', is_active: true }, { id: 'paused', is_paused: true }, { id: 'rented', is_rented: true },
      { id: 'arch', is_archived: true }, { id: 'draft', is_active: false },
    ])).toEqual(['live', 'live2']);
  });
  it('lists what the roommate profile still needs', () => {
    expect(roommateProfileMissingSteps(null)).toEqual(['photo', 'budget', 'neighborhoods', 'lifestyle']);
    expect(roommateProfileMissingSteps(COMPLETE_PROFILE)).toEqual([]);
    expect(roommateProfileMissingSteps({ ...COMPLETE_PROFILE, photos: [] }, 'https://x/avatar.png')).toEqual([]);
    expect(roommateProfileMissingSteps({ ...COMPLETE_PROFILE, budget_max: 0, cleanliness: '' })).toEqual(['budget', 'lifestyle']);
  });
  it('shows only to host accounts in renter mode, and only when the switch is on', () => {
    expect(shouldRenderHostRoommateSwitch({ role: 'host', activeMode: 'renter' }, true)).toBe(true);
    expect(shouldRenderHostRoommateSwitch({ role: 'host', activeMode: 'host' }, true)).toBe(false);
    expect(shouldRenderHostRoommateSwitch({ role: 'host', activeMode: 'renter' }, false)).toBe(false);
    expect(shouldRenderHostRoommateSwitch({ role: 'renter', activeMode: 'renter' }, true)).toBe(false);
    expect(shouldRenderHostRoommateSwitch({ role: 'host', hostType: 'agent', activeMode: 'renter' }, true)).toBe(false);
    expect(shouldRenderHostRoommateSwitch({ role: 'host', hostType: 'company', activeMode: 'renter' }, true)).toBe(false);
    expect(shouldRenderHostRoommateSwitch(null, true)).toBe(false);
  });
});

describe('paywall hook (renter plans branch)', () => {
  it('an opted-in host counts as a renter for roommate gates; a host who did not opt in does not', () => {
    expect(countsAsRenterForRoommateGates({ role: 'renter' })).toBe(true);
    expect(countsAsRenterForRoommateGates({ role: 'host', roommateProfileVisible: true })).toBe(true);
    expect(countsAsRenterForRoommateGates({ role: 'host', roommate_profile_visible: true })).toBe(true);
    expect(countsAsRenterForRoommateGates({ role: 'host' })).toBe(false);
    expect(countsAsRenterForRoommateGates({ role: 'agent', roommateProfileVisible: true })).toBe(false);
    expect(countsAsRenterForRoommateGates(null)).toBe(false);
  });
});

describe('hostRoommateService', () => {
  it('hidden while the switch is off (no server calls needed)', async () => {
    const s = await loadHostRoommateState('u1', false);
    expect(s.available).toBe(false);
  });
  it('hidden when the column does not exist yet (draft 191 not applied)', async () => {
    state.userRow = { id: 'u1', role: 'host' };
    const s = await loadHostRoommateState('u1', true);
    expect(s.available).toBe(false);
  });
  it('hidden for a renter account', async () => {
    state.userRow = { id: 'u1', role: 'renter', roommate_profile_visible: false };
    expect((await loadHostRoommateState('u1', true)).available).toBe(false);
  });
  it('a host: OFF by default, missing steps, live listings and the lives-in tip', async () => {
    state.userRow = { id: 'u1', role: 'host', roommate_profile_visible: false };
    state.profileRow = { photos: [] };
    state.listings = [{ id: 'l1', host_lives_in: true }, { id: 'l2', is_paused: true }];
    const s = await loadHostRoommateState('u1', true);
    expect(s).toMatchObject({ available: true, visible: false, liveListingIds: ['l1'], showLivesInTip: true });
    expect(s.missing).toContain('photo');
  });
  it('a host who opted in with a complete profile', async () => {
    state.userRow = { id: 'u1', role: 'host', roommate_profile_visible: true };
    state.profileRow = COMPLETE_PROFILE;
    const s = await loadHostRoommateState('u1', true);
    expect(s).toMatchObject({ available: true, visible: true, missing: [], showLivesInTip: false });
  });
  it('writes only through the RPC, both ways', async () => {
    await setMyRoommateProfileVisible(true);
    await setMyRoommateProfileVisible(false);
    expect(state.rpcCalls).toEqual([
      { fn: 'set_my_roommate_profile_visible', args: { p_visible: true } },
      { fn: 'set_my_roommate_profile_visible', args: { p_visible: false } },
    ]);
  });
  it('a missing RPC reads as "not available yet"; other errors pass through', async () => {
    state.rpcResult = { data: null, error: { code: 'PGRST202', message: 'Could not find the function' } };
    await expect(setMyRoommateProfileVisible(true)).rejects.toThrow('This setting is not available yet.');
    state.rpcResult = { data: null, error: { code: '42501', message: 'only_hosts_can_enable_roommate_profile' } };
    await expect(setMyRoommateProfileVisible(true)).rejects.toThrow('only_hosts_can_enable_roommate_profile');
    expect(isNotAppliedYetError({ code: '42703', message: 'column users.roommate_profile_visible does not exist' })).toBe(true);
    expect(isNotAppliedYetError({ code: '23505', message: 'dup' })).toBe(false);
  });
  it('pausing uses the existing pause (is_paused + is_active) on each live listing, scoped to the host', async () => {
    const n = await pauseMyLiveListings('u1', ['l1', 'l2']);
    expect(n).toBe(2);
    expect(state.updates).toEqual([
      { id: 'l1', updates: { is_paused: true, is_active: true }, userId: 'u1' },
      { id: 'l2', updates: { is_paused: true, is_active: true }, userId: 'u1' },
    ]);
  });
  it('the questionnaire hand-off key is per user', () => {
    expect(pendingKey('abc')).toBe('@rhome/host_roommate_pending:abc');
  });
});

describe('server side: candidate queries and Edge Functions', () => {
  it('the Roommates deck and group suggestions use the shared rule (no bare role = renter left)', () => {
    const d = read('services/discoverService.ts');
    expect(d).toMatch(/applyRoommateCandidateRoles\(supabase[\s\S]*?HOST_ROOMMATE_PROFILE_ENABLED\)/);
    expect(d).not.toMatch(/\.eq\('role', 'renter'\)/);
    const g = read('utils/groupSuggestions.ts');
    expect(g).toMatch(/HOST_ROOMMATE_PROFILE_ENABLED \? ROOMMATE_CANDIDATE_OR_FILTER : 'role\.eq\.renter'/);
  });
  it.each(['calculate-match-scores', 'pi-auto-assemble', 'notify-new-matches'])('%s includes opted-in hosts', (fn) => {
    const src = read(`supabase/functions/${fn}/index.ts`);
    expect(src).toMatch(/applyRoommateCandidateRoles\(/);
    // Dec 23 2026 flag rollout (Errol approved via CTO): calculate-match-scores and pi-auto-assemble force HOST_RM_ON on
    // (`true || hostRoommateServerEnabled(...)`), matching the live deployed functions. notify-new-matches keeps the env check.
    expect(src).toMatch(/HOST_RM_ON = (?:true \|\| )?hostRoommateServerEnabled\(HOST_ROOMMATE_PROFILE_ENABLED/);
    if (fn !== 'notify-new-matches') expect(src).toContain('const HOST_RM_ON = true || hostRoommateServerEnabled(');
    else expect(src).not.toContain('const HOST_RM_ON = true ||');
    expect(src).not.toMatch(/\.eq\('role', 'renter'\)/);
  });
  it('host-side screens are unchanged (Browse renters stays renters only)', () => {
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    expect(read('components/host/HostRoommatesDeckD3.tsx')).toMatch(/\.eq\('role', 'renter'\)/);
    expect(read('components/host/HostRoommatesDeckD3.tsx')).not.toContain("roommate_profile_visible");
    expect(read('supabase/functions/pi-host-matchmaker/index.ts')).toMatch(/\.eq\('role', 'renter'\)/);
  });
});

describe('draft 191 migration (proposed, not applied)', () => {
  const file = 'supabase/drafts/191_host_roommate_profile_APPLIED_IN_PROD.sql';
  const sql = read(file);
  it('lives in drafts, not migrations', () => {
    expect(fs.existsSync(path.join(ROOT, file))).toBe(true);
    expect(fs.readdirSync(path.join(ROOT, 'supabase/migrations')).some((f) => /roommate_profile_visible|host_roommate/.test(f))).toBe(false);
    expect(fs.existsSync(path.join(ROOT, 'supabase/drafts/191_host_roommate_profile.rollback.sql'))).toBe(true);
  });
  it('adds the opt-in OFF by default, readable but not client-writable', () => {
    expect(sql).toMatch(/add column if not exists roommate_profile_visible boolean not null default false/);
    expect(sql).toMatch(/grant select \(roommate_profile_visible\) on public\.users to authenticated/);
    expect(sql).toMatch(/revoke update \(roommate_profile_visible\) on public\.users from authenticated, anon/);
    expect(sql).not.toMatch(/grant update \(roommate_profile_visible\)/);
  });
  it('the setter is own-row, hosts-only for ON, and not callable by anon', () => {
    expect(sql).toMatch(/create or replace function public\.set_my_roommate_profile_visible\(p_visible boolean\)/);
    expect(sql).toMatch(/security definer/);
    expect(sql).toMatch(/where id = me;/);
    expect(sql).toMatch(/only_hosts_can_enable_roommate_profile/);
    expect(sql).toMatch(/revoke all on function public\.set_my_roommate_profile_visible\(boolean\) from public, anon/);
  });
  it('both roommate RPCs use one candidate rule and no longer hard-code renters', () => {
    expect(sql).toMatch(/select p_role = 'renter' or \(p_role = 'host' and coalesce\(p_visible, false\)\)/);
    const frc = sql.slice(sql.indexOf('FUNCTION public.filter_roommate_candidates'), sql.indexOf('FUNCTION public.roommate_pet_flags'));
    expect(frc).toMatch(/private\.is_roommate_candidate\(u\.role, u\.roommate_profile_visible\)/);
    expect(frc).not.toMatch(/u\.role = 'renter'/);
    const pet = sql.slice(sql.indexOf('FUNCTION public.roommate_pet_flags'));
    expect(pet).toMatch(/private\.is_roommate_candidate\(me\.role, me\.roommate_profile_visible\)/);
    expect(pet).toMatch(/private\.is_roommate_candidate\(u\.role, u\.roommate_profile_visible\)/);
    expect(pet).not.toMatch(/role = 'renter'/);
  });
});
