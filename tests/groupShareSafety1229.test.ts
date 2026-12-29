import { describe, it, expect, vi, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

const mocks = vi.hoisted(() => ({
  myUserResult: { data: { id: 'u1', privacy_settings: {} as Record<string, any> } as { id: string; privacy_settings: Record<string, any> } | null, error: null as any },
  updatedPayloads: [] as any[],
  memberRows: [{ id: 'gm-1', status: 'active' }] as any[],
  memberError: null as any,
  listingRows: [] as any[],
}));

vi.mock('react-native', () => ({ Platform: { OS: 'web' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: vi.fn(async () => null), setItem: vi.fn(async () => {}) },
}));
vi.mock('../lib/publicColumns', () => ({
  fetchMyUserRow: vi.fn(async () => mocks.myUserResult),
}));
vi.mock('../services/groupService', () => ({
  getMyGroups: vi.fn(async () => []),
  sendGroupMessage: vi.fn(async () => null),
}));
vi.mock('../services/savedListingService', () => ({
  getSavedListingIds: vi.fn(async () => []),
}));
vi.mock('../services/moderationService', () => ({
  getBlockedUserIds: vi.fn(async () => []),
}));
vi.mock('../utils/storage', () => ({
  StorageService: { getSavedProperties: vi.fn(async () => []) },
}));
vi.mock('../lib/supabase', () => ({
  supabase: {
    from: vi.fn((table: string) => {
      if (table === 'users') {
        return {
          update: vi.fn((payload: any) => {
            mocks.updatedPayloads.push(payload);
            return { eq: vi.fn(async () => ({ error: null })) };
          }),
        };
      }
      if (table === 'group_members') {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(() => chain),
          limit: vi.fn(async () => ({ data: mocks.memberRows, error: mocks.memberError })),
        };
        return chain;
      }
      if (table === 'listings') {
        const chain: any = {
          select: vi.fn(() => chain),
          in: vi.fn(async () => ({ data: mocks.listingRows, error: null })),
        };
        return chain;
      }
      if (table === 'blocked_users') {
        const chain: any = {
          select: vi.fn(() => chain),
          eq: vi.fn(async () => ({ data: [], error: null })),
        };
        return chain;
      }
      return { select: vi.fn(() => ({ eq: vi.fn(async () => ({ data: [], error: null })) })) };
    }),
  },
}));

import { setShareAllLikes, isActiveGroupMember, fetchSharedListings } from '../services/groupListingShareService';
import { availabilityOf } from '../utils/groupListingShare';

const read = (p: string) => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');

beforeEach(() => {
  mocks.myUserResult = { data: { id: 'u1', privacy_settings: {} }, error: null };
  mocks.updatedPayloads = [];
  mocks.memberRows = [{ id: 'gm-1', status: 'active' }];
  mocks.memberError = null;
  mocks.listingRows = [];
});

describe('Step 1(a): privacy_settings merge for Share all my likes', () => {
  it('merges group_share_all_likes with existing privacy_settings without overwriting other keys', async () => {
    mocks.myUserResult = {
      data: {
        id: 'u1',
        privacy_settings: {
          show_online_status: false,
          hide_age: true,
          group_save_last_target: 'g2',
          group_share_all_likes: { g2: true },
        },
      },
      error: null,
    };
    await setShareAllLikes('u1', 'g1', true);
    expect(mocks.updatedPayloads).toHaveLength(1);
    expect(mocks.updatedPayloads[0]).toEqual({
      privacy_settings: {
        show_online_status: false,
        hide_age: true,
        group_save_last_target: 'g2',
        group_share_all_likes: { g2: true, g1: true },
      },
    });
  });

  it('refuses to overwrite privacy_settings when reading the current row fails or returns null', async () => {
    mocks.myUserResult = { data: null, error: { message: 'network failure' } };
    await expect(setShareAllLikes('u1', 'g1', true)).rejects.toThrow('network failure');
    expect(mocks.updatedPayloads).toHaveLength(0);

    mocks.myUserResult = { data: null, error: null };
    await expect(setShareAllLikes('u1', 'g1', false)).rejects.toThrow('Could not load privacy settings.');
    expect(mocks.updatedPayloads).toHaveLength(0);
  });
});

describe('Step 1(b): shared listing card membership and availability guards', () => {
  it('isActiveGroupMember returns true only for active members and false for non-members or missing ids', async () => {
    expect(await isActiveGroupMember('g1', 'u1')).toBe(true);
    mocks.memberRows = [];
    expect(await isActiveGroupMember('g1', 'outsider')).toBe(false);
    expect(await isActiveGroupMember(null, 'u1')).toBe(false);
    expect(await isActiveGroupMember('g1', null)).toBe(false);
  });

  it('GroupListingMessageCard enforces active group membership before rendering', () => {
    const src = read('components/groupShare/GroupListingMessageCard.tsx');
    expect(src).toContain('isActiveGroupMember(groupId, viewerId)');
    expect(src).toContain("state === 'forbidden'");
    expect(src).toContain('This listing is no longer available.');
  });

  it('marks active visible listings as available and deleted, paused, inactive, or hidden listings as unavailable', async () => {
    expect(availabilityOf({ id: '1', is_active: true, is_paused: false, is_rented: false, is_archived: false })).toBe('available');
    expect(availabilityOf(null)).toBe('missing');
    expect(availabilityOf({ id: '2', is_active: true, is_paused: true })).toBe('unavailable');
    expect(availabilityOf({ id: '3', is_active: false })).toBe('unavailable');
    expect(availabilityOf({ id: '4', is_active: true, is_rented: true })).toBe('unavailable');
    expect(availabilityOf({ id: '5', is_active: true, is_archived: true })).toBe('unavailable');
    expect(availabilityOf({ id: '6', is_active: true, deleted_at: '2026-12-28T00:00:00Z' })).toBe('unavailable');
    expect(availabilityOf({ id: '7', is_active: true, is_visible: false })).toBe('unavailable');

    mocks.listingRows = [{ id: 'paused-1', title: 'Paused Apt', is_active: true, is_paused: true, is_rented: false, is_archived: false }];
    const fetched = await fetchSharedListings(['paused-1', 'deleted-1'], 'u1');
    expect(fetched['paused-1']?.availability).toBe('unavailable');
    expect(fetched['deleted-1']).toBeUndefined();
  });
});
