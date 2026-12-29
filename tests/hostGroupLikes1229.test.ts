import fs from 'fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  rpc: vi.fn(),
  from: vi.fn(),
  store: new Map<string, string>(),
}));

vi.mock('../lib/supabase', () => ({ supabase: { rpc: m.rpc, from: m.from } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (k: string) => m.store.get(k) ?? null,
    setItem: async (k: string, v: string) => { m.store.set(k, v); },
    removeItem: async (k: string) => { m.store.delete(k); },
  },
}));

import { groupLikedListing, type GroupVoteMember } from '../utils/hostGroupMutual';
import { hostGroupLikesKey, likeHostGroup, loadHostGroupLikes } from '../services/hostGroupLikeService';

const members: GroupVoteMember[] = [
  { group_id: 'g1', user_id: 'a', status: 'active' },
  { group_id: 'g1', user_id: 'b', status: 'active' },
  { group_id: 'g1', user_id: 'c', status: 'active' },
  { group_id: 'g1', user_id: 'left', status: 'removed' },
  { group_id: 'g1', user_id: 'host', status: 'active', is_host: true },
];
const vote = (user_id: string, value: string, listing_id = 'l1', group_id = 'g1') =>
  ({ group_id, listing_id, user_id, vote: value });
const liked = (votes: ReturnType<typeof vote>[]) => groupLikedListing('g1', 'l1', 'host', votes, members);

describe('group liked listing rule', () => {
  it('counts an active member adding the exact listing to the group shortlist', () => {
    expect(liked([vote('a', 'yes')])).toBe(true);
    expect(liked([vote('a', 'yes'), vote('b', 'yes'), vote('c', 'no')])).toBe(true);
    expect(liked([vote('a', 'yes'), vote('b', 'maybe')])).toBe(true);
  });
  it('does not count another listing, another group, or no yes votes', () => {
    expect(liked([vote('a', 'yes', 'l2')])).toBe(false);
    expect(liked([vote('a', 'yes', 'l1', 'g2')])).toBe(false);
    expect(liked([vote('a', 'maybe'), vote('b', 'no')])).toBe(false);
    expect(liked([])).toBe(false);
  });
  it('does not count when no votes equal or exceed yes votes', () => {
    expect(liked([vote('a', 'yes'), vote('b', 'no')])).toBe(false);
    expect(liked([vote('a', 'yes'), vote('b', 'no'), vote('c', 'no')])).toBe(false);
  });
  it('ignores former members, outsiders and the host', () => {
    expect(liked([vote('left', 'yes'), vote('host', 'yes'), vote('outsider', 'yes')])).toBe(false);
    expect(liked([vote('a', 'yes'), vote('left', 'no'), vote('host', 'no')])).toBe(true);
  });
  it('uses the same live source in the migration', () => {
    const sql = fs.readFileSync('supabase/migrations/20261229160000_host_group_likes.sql', 'utf8');
    expect(sql).toContain('from public.group_apartment_votes v');
    expect(sql).toContain("count(*) filter (where v.vote = 'yes') > count(*) filter (where v.vote = 'no')");
    expect(sql).toContain('l.host_id = (select auth.uid())');
    expect(fs.readFileSync('components/host/HostGroupsDeckD3.tsx', 'utf8')).not.toContain('group_apartment_suggestions');
  });
});

const entry = { groupId: 'g1', listingId: 'l1', listingShortName: 'Listing', groupName: 'Group', createdAt: '2026-12-29T00:00:00Z' };
const ok = (data: any) => ({ data, error: null });
const fail = (code: string, message = code) => ({ data: null, error: { code, message } });

let available = true;
let likeResponse: any;
let stateResponse: any;

beforeEach(() => {
  m.store.clear();
  m.rpc.mockReset();
  m.from.mockReset();
  available = true;
  likeResponse = ok({ mutual: true, invite_sent: true });
  stateResponse = ok({ likes: [], group_liked: [] });
  m.rpc.mockImplementation(async (name: string) => {
    if (name === 'get_public_feature_flags') {
      return ok(available ? [{ key: 'host_group_likes_enabled', value: true }] : [{ key: 'paywall_enabled', value: false }]);
    }
    if (name === 'host_like_group') return likeResponse;
    if (name === 'host_group_likes_state') return stateResponse;
    throw new Error('unexpected rpc ' + name);
  });
});
const names = () => m.rpc.mock.calls.map((c) => c[0]);
const local = () => JSON.parse(m.store.get(hostGroupLikesKey('host')) || '[]');

describe('host group likes client', () => {
  it('calls host_like_group and uses the server mutual result', async () => {
    await expect(likeHostGroup('host', entry)).resolves.toEqual({ mutual: true, inviteSent: true, stored: 'server' });
    expect(m.rpc).toHaveBeenCalledWith('host_like_group', { group_id: 'g1', listing_id: 'l1' });
    expect(local()).toEqual([]);
    expect(m.from).not.toHaveBeenCalled();
  });

  it('does not create a local mutual result when the server says not mutual', async () => {
    likeResponse = ok({ mutual: false, invite_sent: false });
    await expect(likeHostGroup('host', entry, new Set(['g1::l1']))).resolves.toMatchObject({ mutual: false, stored: 'server' });
  });

  it('uses AsyncStorage before migration without requesting missing endpoints', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    available = false;
    await expect(loadHostGroupLikes('host')).resolves.toMatchObject({ available: false, likes: [] });
    await expect(likeHostGroup('host', entry)).resolves.toEqual({ mutual: false, inviteSent: false, stored: 'local' });
    await expect(loadHostGroupLikes('host')).resolves.toMatchObject({ available: false, likes: [entry] });
    expect(new Set(names())).toEqual(new Set(['get_public_feature_flags']));
    expect(m.from).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    error.mockRestore();
  });

  it.each(['PGRST202', '42883'])('falls back if the RPC disappears (%s)', async (code) => {
    likeResponse = fail(code);
    await expect(likeHostGroup('host', entry)).resolves.toMatchObject({ stored: 'local' });
    expect(local()).toEqual([entry]);
  });

  it.each(['42501', '23503', '08006'])('does not fall back for other errors (%s)', async (code) => {
    likeResponse = fail(code, 'rejected');
    await expect(likeHostGroup('host', entry)).rejects.toThrow('rejected');
    expect(local()).toEqual([]);
  });

  it('loads server likes and aggregate group interest', async () => {
    stateResponse = ok({
      likes: [{ group_id: 'g1', listing_id: 'l1', created_at: entry.createdAt, mutual: true }],
      group_liked: [{ group_id: 'g1', listing_id: 'l1' }],
    });
    const state = await loadHostGroupLikes('host', [{ id: 'l1', shortName: 'Listing' }]);
    expect(state.available).toBe(true);
    expect(state.likes).toEqual([{ ...entry, groupName: 'Group' }]);
    expect([...state.groupLikedPairs]).toEqual(['g1::l1']);
    expect([...state.mutualPairs]).toEqual(['g1::l1']);
    expect(m.from).not.toHaveBeenCalled();
  });

  it('uploads device-only likes once the migration exists', async () => {
    m.store.set(hostGroupLikesKey('host'), JSON.stringify([entry]));
    stateResponse = ok({ likes: [{ group_id: 'g1', listing_id: 'l1', created_at: entry.createdAt, mutual: true }], group_liked: [] });
    const state = await loadHostGroupLikes('host');
    expect(names()).toContain('host_like_group');
    expect(local()).toEqual([]);
    expect(state.mutualPairs.has('g1::l1')).toBe(true);
  });

  it('keeps all device-only likes if the RPC is missing during upload', async () => {
    const second = { ...entry, groupId: 'g2' };
    m.store.set(hostGroupLikesKey('host'), JSON.stringify([entry, second]));
    likeResponse = fail('PGRST202');
    stateResponse = fail('PGRST202');
    const state = await loadHostGroupLikes('host');
    expect(state.available).toBe(false);
    expect(local()).toEqual([entry, second]);
  });
});


describe('mutual-like invites to apply', () => {
  const sql = fs.readFileSync('supabase/migrations/20261229160000_host_group_likes.sql', 'utf8').split('-- ROLLBACK')[0];
  const fn = (name: string) => {
    const start = sql.indexOf('function ' + name + '(');
    expect(start).toBeGreaterThanOrEqual(0);
    const end = sql.indexOf('$$;', start);
    return sql.slice(start, end);
  };

  it('sends an invite for every mutual match without checking invite quota', () => {
    const sender = fn('private.send_mutual_host_group_invite');
    expect(sender).toContain('insert into public.host_group_invites');
    expect(sender).toContain('is_mutual_match');
    expect(sender).toContain('private.host_group_liked_listing');
    expect(sender).toContain('l.host_id = h.host_id');
    expect(sender).not.toMatch(/host_invite_quota|host_invites_used_month/);
    const complete = fn('private.complete_host_group_match');
    expect(complete).toContain('v_invited := private.send_mutual_host_group_invite(p_host_id, p_group_id, p_listing_id)');
    expect(complete).not.toContain('auth.uid() = p_host_id');
    expect(complete).not.toMatch(/exception\s+when/);
  });

  it('uses the same completion path from the host RPC and the later renter vote', () => {
    expect(fn('public.host_like_group')).toContain('private.complete_host_group_match');
    const trigger = fn('private.host_group_likes_on_vote');
    expect(trigger).toContain('private.complete_host_group_match');
    expect(trigger).not.toMatch(/exception\s+when/);
  });

  it('excludes mutual invites from quota and does not change manual invites or renter contact', () => {
    expect(fn('private.host_invites_used_month')).toContain('AND NOT i.is_mutual_match');
    expect(sql).not.toMatch(/create or replace function public\.send_host_group_invite/i);
    expect(sql).not.toMatch(/(alter|create)\s+(table|policy|trigger)\s+(if exists\s+)?(public\.)?(messages|conversations|interest_cards)\b/i);
    expect(sql).toContain('revoke all on function private.send_mutual_host_group_invite(uuid, uuid, uuid) from public, anon, authenticated, service_role');
  });
});
