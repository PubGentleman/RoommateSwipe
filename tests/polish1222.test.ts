import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { completenessFromRows, petsAnsweredInRow, smokingAnswerInRow } from '../utils/firstProfileWizard';
import { matchedRoommateIds, pickerGroups, pickerRowState } from '../utils/matchedRoommatePicker';


const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

describe('app.json iOS location permission', () => {
  it('has NSLocationWhenInUseUsageDescription', () => {
    const j = JSON.parse(read('app.json'));
    expect(j.expo.ios.infoPlist.NSLocationWhenInUseUsageDescription).toMatch(/location/i);
  });
});

describe('host_group_outreach migration', () => {
  it('is additive, enables RLS and scopes rows to the host / group members', () => {
    const sql = read('supabase/migrations/20261223034015_host_group_outreach.sql');
    expect(sql).toMatch(/create table if not exists public\.host_group_outreach/);
    expect(sql).toMatch(/enable row level security/);
    expect(sql).toMatch(/host_id = \(select auth\.uid\(\)\)/);
    expect(sql).toMatch(/is_group_member\(group_id\)/);
    expect(sql).not.toMatch(/drop table|truncate/i);
    for (const c of ['host_id', 'group_id', 'listing_id', 'message', 'sent_at']) expect(sql).toContain(c);
  });
  it('keeps the client missing-table fallback', () => {
    const src = read('services/hostOutreachService.ts');
    expect(src).toContain("error.code === 'PGRST205'");
    expect(src).toContain('outreachTableMissing');
  });
});

describe('Explore filters panel', () => {
  it('uses the theme surface (opaque in light and dark) instead of hardcoded white', () => {
    const src = read('screens/web/WebExploreScreen.tsx');
    const panel = src.slice(src.indexOf('  panel: {'), src.indexOf('  header: {', src.indexOf('  panel: {')));
    expect(panel).toContain('backgroundColor: C.bg');
    expect(panel).not.toContain('#FFFFFF');
  });
});

describe('% fit info', () => {
  it('explains budget, neighborhoods, move-in date and lifestyle', () => {
    const src = read('components/ApartmentFitRow.tsx');
    expect(src).toContain('fit-info-button');
    expect(src).toMatch(/budget, preferred neighborhoods, move-in date and lifestyle/);
  });
});

describe('profile completeness from saved rows', () => {
  const user = { full_name: 'Test Renter', bio: 'A tidy and friendly roommate looking for a place.', city: 'New York', avatar_url: null };
  const base = { photos: ['https://x/p.png'], cleanliness: 4, noise_tolerance: 3, sleep_schedule: 'normal', guests: 'sometimes', smoking: false };
  it('counts a saved legacy pet answer and boolean smoking=false (RENTER2-like row: only interests missing)', () => {
    const r = completenessFromRows(user, { ...base, interests: null, pets: 'no_pets' });
    expect(r.pct).toBe(89);
    expect(r.missing).toEqual(['3+ interests']);
  });
  it('does not count a pet answer flagged for review', () => {
    expect(petsAnsweredInRow({ pets: 'no_pets', pets_needs_review: true })).toBe(false);
    expect(petsAnsweredInRow({ pets: null })).toBe(false);
    expect(petsAnsweredInRow({ has_pets: false, pets_okay: 'yes', pet_allergy: false })).toBe(true);
  });
  it('counts preferred neighborhoods as where you want to live when city is blank', () => {
    const r = completenessFromRows({ ...user, city: null, preferred_neighborhoods: ['Bushwick'] }, { ...base, pets: 'no_pets', interests: ['a', 'b', 'c'] });
    expect(r.missing).not.toContain('Where you want to live');
    expect(r.pct).toBe(100);
  });
  it('uses users.avatar_url when profiles.photos is empty', () => {
    const r = completenessFromRows({ ...user, avatar_url: 'https://x/a.png' }, { ...base, photos: [], pets: 'no_pets', interests: ['a', 'b', 'c'] });
    expect(r.missing).not.toContain('A photo');
  });
  it('smoking boolean handling', () => {
    expect(smokingAnswerInRow(false)).toBe('no');
    expect(smokingAnswerInRow(null)).toBe('');
  });
  it('profile page shows the completion bar', () => {
    expect(read('components/profile/D3ProfileAndSettingsView.tsx')).toContain('profile-completion-pct');
  });
});

describe('matched roommate picker', () => {
  const me = 'me';
  it('keeps only mutual roommate matches', () => {
    const ids = matchedRoommateIds([
      { id: '1', user_id_1: 'me', user_id_2: 'a', status: 'matched', listing_id: null },
      { id: '2', user_id_1: 'b', user_id_2: 'me', status: 'matched', listing_id: 'L1' },
      { id: '3', user_id_1: 'me', user_id_2: 'c', status: 'pending' },
      { id: '4', user_id_1: 'd', user_id_2: 'me', status: 'matched', is_support_thread: true },
      { id: '5', user_id_1: 'a', user_id_2: 'me', status: 'matched' },
    ], me);
    expect(ids).toEqual(['a']);
  });
  it('lists admin groups first and skips archived / inquiry groups', () => {
    const g = pickerGroups([
      { id: 'g1', name: 'Member group', members: [{ user_id: 'me', role: 'member', status: 'active' }] },
      { id: 'g2', name: 'Admin group', members: [{ user_id: 'me', role: 'admin', status: 'active' }] },
      { id: 'g3', name: 'Old', is_archived: true, members: [{ user_id: 'me', role: 'admin', status: 'active' }] },
      { id: 'g4', name: 'Inquiry', type: 'listing_inquiry', members: [{ user_id: 'me', role: 'admin', status: 'active' }] },
    ] as any, me);
    expect(g.map((x) => x.id)).toEqual(['g2', 'g1']);
  });
  it('row states', () => {
    expect(pickerRowState({ inGroup: true, invited: false, isAdmin: true })).toBe('in_group');
    expect(pickerRowState({ inGroup: false, invited: true, isAdmin: true })).toBe('invited');
    expect(pickerRowState({ inGroup: false, invited: false, isAdmin: false })).toBe('suggest');
    expect(pickerRowState({ inGroup: false, invited: false, isAdmin: true })).toBe('invite');
  });
  it('screen renders the picker with an empty state', () => {
    const src = read('screens/web/WebInviteRoommatesScreen.tsx');
    expect(src).toContain('matched-roommate-picker');
    expect(src).toContain('matched-roommate-empty');
  });
});
