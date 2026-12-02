import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

type Call = { table: string; op: string; payload?: any; filter?: any };
const calls: Call[] = [];
let failTable: string | null = null;
let updatedRows: any[] = [{ user_id: 'u1' }];
vi.mock('../lib/supabase', () => {
  const from = (table: string) => {
    const rec: any = { table };
    const done = () => ({ data: failTable === table ? null : updatedRows, error: failTable === table ? { message: `boom ${table}` } : null });
    const q: any = {
      update: (payload: any) => { rec.op = 'update'; rec.payload = payload; return q; },
      insert: (payload: any) => { rec.op = 'insert'; rec.payload = payload; calls.push({ ...rec }); return { select: () => ({ maybeSingle: async () => ({ data: { user_id: 'u1' }, error: null }) }) }; },
      select: () => q,
      eq: (c: string, v: any) => { rec.filter = [c, v]; return q; },
      then: (res: any) => { calls.push({ ...rec }); return Promise.resolve(done()).then(res); },
    };
    return q;
  };
  return { supabase: { from }, isSupabaseConfigured: true };
});

import { buildSignupUserUpdates, buildSignupProfileUpdates, saveSignupChoices, saveSignupPhoto } from '../services/signupPhotoService';

const renter = { accountType: 'renter', city: 'Brooklyn', locationState: 'NY', locationNeighborhood: 'Park Slope', locationLat: 40.67, locationLng: -73.98, renterIntent: 'looking', renterListingPref: 'rooms' };
const USERS_COLS = ['avatar_url', 'city', 'state', 'neighborhood', 'apartment_search_type', 'listing_type_preference'];

beforeEach(() => { calls.length = 0; failTable = null; updatedRows = [{ user_id: 'u1' }]; });

describe('SignUpFlow saves only columns that exist (bug: users.photos / borough / lat / lng)', () => {
  it('users update never names photos, borough, lat or lng', () => {
    const u = buildSignupUserUpdates(renter);
    expect(Object.keys(u).sort()).toEqual(['apartment_search_type', 'city', 'listing_type_preference', 'neighborhood', 'state']);
    for (const k of Object.keys(u)) expect(USERS_COLS).toContain(k);
  });
  it('lat/lng go to profiles.coordinates for renters only', () => {
    expect(buildSignupProfileUpdates(renter).coordinates).toEqual({ lat: 40.67, lng: -73.98 });
    expect(buildSignupProfileUpdates({ ...renter, accountType: 'agent' })).toEqual({});
    expect(buildSignupProfileUpdates({ ...renter, locationLat: undefined }).coordinates).toBeUndefined();
    expect(buildSignupProfileUpdates({ ...renter, locationLat: NaN }).coordinates).toBeUndefined();
  });
  it('hosts only get their location on users', () => {
    expect(buildSignupUserUpdates({ accountType: 'agent', city: 'Queens', locationState: 'NY' })).toEqual({ city: 'Queens', state: 'NY' });
  });
  it('saveSignupChoices writes users then the profile row', async () => {
    expect(await saveSignupChoices('u1', renter)).toBeNull();
    expect(calls.map((c) => `${c.table}.${c.op}`)).toEqual(['users.update', 'profiles.update']);
    expect(calls[1].payload.coordinates).toEqual({ lat: 40.67, lng: -73.98 });
  });
  it('the sign-up photo goes to users.avatar_url and, for a renter, profiles.photos', async () => {
    expect(await saveSignupPhoto('u1', 'https://x/y.jpg?v=1', true)).toBeNull();
    expect(calls[0]).toMatchObject({ table: 'users', op: 'update', payload: { avatar_url: 'https://x/y.jpg?v=1' } });
    expect(calls[0].payload).not.toHaveProperty('photos');
    expect(calls[1]).toMatchObject({ table: 'profiles', op: 'update', payload: { photos: ['https://x/y.jpg?v=1'] } });
  });
  it('a host photo is only the avatar', async () => {
    await saveSignupPhoto('u1', 'https://x/y.jpg', false);
    expect(calls.map((c) => c.table)).toEqual(['users']);
  });
  it('a renter without a profiles row yet gets one (update matches nothing, so insert)', async () => {
    updatedRows = [];
    await saveSignupPhoto('u1', 'https://x/y.jpg', true);
    expect(calls.map((c) => `${c.table}.${c.op}`)).toEqual(['users.update', 'profiles.update', 'profiles.insert']);
    expect(calls[2].payload).toEqual({ user_id: 'u1', photos: ['https://x/y.jpg'] });
  });
  it('errors are returned, not thrown', async () => {
    failTable = 'users';
    expect(await saveSignupPhoto('u1', 'https://x/y.jpg', false)).toBe('boom users');
  });
  it('SignUpFlow no longer writes users.photos or users.borough/lat/lng', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '../screens/auth/SignUpFlow.tsx'), 'utf8');
    expect(src).not.toMatch(/photos:\s*\[photoUrl\]/);
    expect(src).not.toMatch(/userUpdates\.(borough|lat|lng)/);
    expect(src).toContain('saveSignupPhoto(');
    expect(src).toContain('saveSignupChoices(');
  });
});
