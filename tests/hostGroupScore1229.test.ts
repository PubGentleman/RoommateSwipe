import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { hostGroupScoreLabel, type HostGroupScore } from '../services/hostGroupScoreService';
import { fromDbRow, scoreMatch } from '../supabase/functions/_shared/matching';
import { householdProfile, isLiveInHostListing } from '../supabase/functions/_shared/liveInHost';
import { filterAndOrderGroupsForDeck } from '../utils/hostGroupSwipeD3';

const root = path.join(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const migration = read('supabase/migrations/20261229180000_host_group_scores.sql');
const deck = read('components/host/HostGroupsDeckD3.tsx');

const fit = (over: Partial<HostGroupScore> = {}): HostGroupScore => ({ groupId: 'g', score: 82, kind: 'listing_fit', listingId: 'l1', ...over });

describe('host group score badge labels', () => {
  it('labels listing fit and Pi Match', () => {
    expect(hostGroupScoreLabel(fit(), false, null)).toBe('82% Listing fit');
    expect(hostGroupScoreLabel(fit({ kind: 'pi', score: 78 }), false, 'Live-in room')).toBe('78% Pi Match');
  });
  it('names the best-fit listing when All my listings is selected', () => {
    expect(hostGroupScoreLabel(fit(), true, 'Bushwick 2BR')).toBe('82% Listing fit · Best fit: Bushwick 2BR');
  });
  it('shows no badge when there is no score', () => {
    expect(hostGroupScoreLabel(null, true, 'Bushwick 2BR')).toBeNull();
    expect(hostGroupScoreLabel(undefined, false, null)).toBeNull();
  });
});

describe('Pi lifestyle reference (existing scoreHousehold logic)', () => {
  const tags = ['qm:smoking:no','qm:chores:split_equally','qm:social:friendly','qm:wfhSchedule:hybrid','qm:cookingHabits:daily_cook','qm:dishesRule:same_day','qm:sharedEssentials:split_all','qm:thermostatVibe:balanced','qm:bathroomRoutine:average','qm:shoesInside:shoes_off','qm:partnerStays:rarely','qm:hostingFriends:dinners','qm:commonAreaAudio:low_volume','qm:alcohol420:social_drinks','qm:commonAreaStyle:cozy'];
  const tags2 = tags.map((t) => t.replace('qm:cookingHabits:daily_cook', 'qm:cookingHabits:rarely').replace('qm:hostingFriends:dinners', 'qm:hostingFriends:love_hosting'));
  const host = { preferred_neighborhoods: ['Williamsburg'], budget_max: 2000, sleep_schedule: 'early', cleanliness: 4, noise_tolerance: 2, guest_policy: 'rarely', smoking: false, pets: 'no_pets', dealbreakers: tags };
  const m1 = { ...host, budget_max: 1600 };
  const m2 = { preferred_neighborhoods: ['Bushwick'], budget_max: 1500, sleep_schedule: 'late', cleanliness: 2, noise_tolerance: 4, guest_policy: 'frequently', smoking: true, pets: 'have_pets', dealbreakers: tags2 };
  const pi = (a: any, b: any) => scoreMatch(householdProfile(fromDbRow({ id: 'a' }, a)), householdProfile(fromDbRow({ id: 'b' }, b))).score;

  it('scores the fixture pair the same way the SQL port does (100 and 56, average 78)', () => {
    expect(pi(host, m1)).toBe(100);
    expect(pi(host, m2)).toBe(56);
    expect(Math.round((pi(host, m1) + pi(host, m2)) / 2)).toBe(78);
  });

  it('protected fields on the rows never change the Pi lifestyle score', () => {
    const base = pi(host, m2);
    const changed = pi(
      { ...host, gender: 'male', age: 60, birthday: '1966-01-01', zodiac_sign: 'capricorn', occupation: 'Nurse' },
      { ...m2, gender: 'nonbinary', age: 19, birthday: '2007-01-01', zodiac_sign: 'aries', occupation: 'Student' },
    );
    expect(changed).toBe(base);
  });

  it('live-in rule matches the existing helper', () => {
    expect(isLiveInHostListing({ host_lives_in: true, room_type: 'room', host_type: 'individual' })).toBe(true);
    expect(isLiveInHostListing({ host_lives_in: true, room_type: 'room', host_type: 'landlord' })).toBe(false);
    expect(isLiveInHostListing({ host_lives_in: false, room_type: 'room', host_type: 'individual' })).toBe(false);
    expect(migration).toContain("lower(btrim(p_host_type)) in ('individual', 'live_in_host')");
    expect(migration).not.toContain("coalesce(p_host_type, 'individual')");
  });
});

describe('migration: server-side, additive, Fair Housing safe', () => {
  const fitFn = migration.slice(migration.indexOf('function private.hgs_listing_fit'), migration.indexOf('function private.hgs_pi_group'));
  const lifestyleFn = migration.slice(migration.indexOf('function private.hgs_lifestyle'), migration.indexOf('function private.hgs_habit_sim'));

  it('is additive only', () => {
    expect(migration).not.toMatch(/\b(drop|alter|truncate|delete|update)\b\s+(table|from|public)/i);
    expect(migration).not.toMatch(/create or replace function (?!private\.hgs_|public\.host_group_scores)/i);
  });

  it('listing fit reads only budget, move-in, rooms and area (no protected traits, no lifestyle)', () => {
    for (const bad of ['gender', 'age', 'birthday', 'zodiac', 'occupation', 'what_i_do', 'race', 'religio', 'income', 'family', 'sleep_schedule', 'cleanliness', 'smoking', 'dealbreakers', 'interests']) {
      expect(fitFn.toLowerCase(), bad).not.toMatch(new RegExp('\\b' + bad.replace('.', '\\.')));
    }
    for (const good of ['budget_max', 'move_in_date', 'rooms_available', 'preferred_neighborhoods']) expect(fitFn).toContain(good);
  });

  it('Pi lifestyle never reads gender, age, birthday, zodiac or occupation', () => {
    for (const bad of ['gender', '.age', 'birthday', 'zodiac', 'occupation', 'what_i_do']) {
      expect(lifestyleFn.toLowerCase(), bad).not.toMatch(new RegExp('\\b' + bad.replace('.', '\\.')));
    }
  });

  it('requires 12 answered Pi Matchmaker questions on both sides', () => {
    expect(migration).toContain("coalesce((h->>'answered')::int, 0) < 12");
    expect(migration).toContain("coalesce((mp->>'answered')::int, 0) < 12");
  });

  it('uses current members for room fit', () => {
    expect(migration).toContain('if members <= rooms then s_rooms := 1;');
  });

  it('is host-only, own listings only, security definer, not executable by anon', () => {
    expect(migration).toContain('security definer');
    expect(migration).toContain('l.host_id = v_uid');
    expect(migration).toContain('revoke all on function public.host_group_scores(uuid) from public, anon;');
  });
});

describe('deck badge', () => {
  it('renders the server label in the coral pill and drops the old client piMatchScore pill', () => {
    expect(deck).toContain('match={currentScore ? currentScore.score : null}');
    expect(deck).toContain('groupScores.get(currentGroup.id)');
    expect(deck).toContain('hostGroupScoreLabel(');
    expect(deck).not.toContain('currentGroup.piMatchScore > 0');
  });

  it('does not feed scores into deck ordering', () => {
    const order = read('utils/hostGroupSwipeD3.ts');
    expect(order).not.toContain('groupScores');
    expect(deck).not.toMatch(/sort\([^)]*groupScores/);
    const groups: any[] = [
      { id: 'a', piMatchScore: 0 },
      { id: 'b', piMatchScore: 0 },
    ];
    const listings: any[] = [{ id: 'l', isActive: true, openRooms: 3 }];
    const out = filterAndOrderGroupsForDeck(groups as any, listings as any, 'all', true, new Set(), new Set());
    expect(out.map((g) => g.id)).toEqual(['a', 'b']);
  });

  it('adds no Fair Housing disclaimer boxes', () => {
    const added = deck.split('\n').filter((l) => /fair housing/i.test(l));
    expect(added.length).toBe(0);
  });
});
