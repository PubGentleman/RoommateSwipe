import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ writes: [] as { op: string; row: any }[] }));

vi.mock('../lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      let written = false;
      const q: any = new Proxy({}, {
        get(_t, prop: string) {
          if (prop === 'then') {
            const data = table === 'users' ? { host_type: 'individual' }
              : written ? { id: 'listing-1' }
              : { id: 'listing-1', host_id: 'host-1', listing_type: 'room', room_type: 'room', host_lives_in: true, live_in_attested: true };
            return (resolve: any, reject: any) => Promise.resolve({ data, error: null }).then(resolve, reject);
          }
          if (prop === 'insert' || prop === 'update') return (row: any) => {
            written = true;
            state.writes.push({ op: prop, row });
            return q;
          };
          return () => q;
        },
      });
      return q;
    },
  },
}));
vi.mock('../services/listingWalkScore', () => ({ requestListingWalkScore: vi.fn(), updateTouchesLocation: () => false }));

import { createListing, updateListing, mapListingToProperty } from '../services/listingService';
import { formatSharedHomePreferenceChip, isEligibleSharedHomeListing } from '../constants/sharedLivingGenderPref';

describe('listing service persists live-in attestation and shared-home preference', () => {
  beforeEach(() => {
    state.writes = [];
    vi.spyOn(console, 'log').mockImplementation(() => {});
  });

  it.each([true, false])('create sends live_in_attested=%s and preferred_tenant_gender, dropping unknown fields', async (attested) => {
    await createListing('host-1', {
      title: 'Sunny room', room_type: 'room', listing_type: 'room_in_host_home',
      host_lives_in: true, live_in_attested: attested, preferred_tenant_gender: 'female_only',
      live_in_pref_suspended: false, not_an_allowed_field: 'drop',
    } as any);
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({
      op: 'insert',
      row: { host_id: 'host-1', listing_type: 'room', host_lives_in: true, live_in_attested: attested, preferred_tenant_gender: 'female_only' },
    });
    expect(state.writes[0].row).not.toHaveProperty('live_in_pref_suspended');
    expect(state.writes[0].row).not.toHaveProperty('not_an_allowed_field');
  });

  it.each([true, false])('update sends live_in_attested=%s and preferred_tenant_gender', async (attested) => {
    await updateListing('listing-1', {
      room_type: 'shared_room', listing_type: 'room_in_host_home',
      host_lives_in: true, live_in_attested: attested,
      preferred_tenant_gender: attested ? 'women_and_nonbinary' : 'any',
      live_in_pref_suspended: false,
    } as any, 'host-1');
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0]).toMatchObject({
      op: 'update',
      row: { listing_type: 'room', live_in_attested: attested, preferred_tenant_gender: attested ? 'women_and_nonbinary' : 'any' },
    });
    expect(state.writes[0].row).not.toHaveProperty('live_in_pref_suspended');
  });

  it('does not add attestation or preference to a partial update', async () => {
    await updateListing('listing-1', { title: 'Updated room' } as any, 'host-1');
    expect(state.writes).toHaveLength(1);
    expect(state.writes[0].row).not.toHaveProperty('live_in_attested');
    expect(state.writes[0].row).not.toHaveProperty('preferred_tenant_gender');
  });

  it('displays a saved preference only for an attested live-in room', () => {
    const base = { listing_type: 'room', room_type: 'room', host_lives_in: true, live_in_attested: true, live_in_pref_suspended: false, preferred_tenant_gender: 'female_only' };
    expect(isEligibleSharedHomeListing(base)).toBe(true);
    expect((mapListingToProperty(base) as any).sharedHomeGenderPref).toBe('female_only');
    expect(formatSharedHomePreferenceChip({ listingType: 'room', liveInAttested: true, hostLivesIn: true, preferredTenantGender: 'female_only' })).toContain('Shared home');
    for (const bad of [
      { ...base, live_in_attested: false },
      { ...base, host_lives_in: false },
      { ...base, listing_type: 'entire_apartment', room_type: 'entire' },
      { ...base, live_in_pref_suspended: true },
      { ...base, listing_type: 'unknown' },
    ]) {
      expect(isEligibleSharedHomeListing(bad)).toBe(false);
      expect((mapListingToProperty(bad) as any).sharedHomeGenderPref).toBeUndefined();
    }
  });
});
