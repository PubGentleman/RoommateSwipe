import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { calls, supabase } from './mocks/supabase';
import * as gs from '../services/groupService';
import { validateAndSanitize } from '../utils/inputValidation';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const rpcCalls = () => calls.filter((c) => c.rpc);

describe('Bug A: group creation accepts a numeric max_members', () => {
  beforeEach(() => { calls.length = 0; });

  it('allowedValues compares numbers and numeric strings the same way', () => {
    for (const v of [2, 3, 4, 5, 6, '4']) {
      expect(validateAndSanitize({ max_members: v }, ['max_members'], { max_members: { allowedValues: [2, 3, 4, 5, 6] } })).toEqual({ max_members: v });
    }
    expect(() => validateAndSanitize({ max_members: 7 }, ['max_members'], { max_members: { allowedValues: [2, 3, 4, 5, 6] } })).toThrow(/invalid value/);
    expect(() => validateAndSanitize({ max_members: '9' }, ['max_members'], { max_members: { allowedValues: [2, 3, 4, 5, 6] } })).toThrow(/invalid value/);
  });

  it('string allowed values still work', () => {
    expect(validateAndSanitize({ k: 'a' }, ['k'], { k: { allowedValues: ['a', 'b'] } })).toEqual({ k: 'a' });
    expect(() => validateAndSanitize({ k: 'c' }, ['k'], { k: { allowedValues: ['a', 'b'] } })).toThrow();
  });

  for (const size of [2, 3, 4, 5, 6]) {
    it('createGroup sends p_max_members ' + size + ' to create_group', async () => {
      await gs.createGroup('u1', { name: 'Crew', max_members: size } as any);
      const c = rpcCalls().find((x) => x.rpc === 'create_group');
      expect(c).toBeTruthy();
      expect(c.args.p_max_members).toBe(size);
    });
  }

  it('createGroup accepts max_members typed as text ("4") and sends a number', async () => {
    await gs.createGroup('u1', { name: 'Crew', max_members: '4' } as any);
    expect(rpcCalls().find((x) => x.rpc === 'create_group').args.p_max_members).toBe(4);
  });

  it('createGroup without max_members defaults to 4', async () => {
    await gs.createGroup('u1', { name: 'Crew' } as any);
    expect(rpcCalls().find((x) => x.rpc === 'create_group').args.p_max_members).toBe(4);
  });

  it('an out-of-range size is rejected with a friendly message, before any server call', async () => {
    await expect(gs.createGroup('u1', { name: 'Crew', max_members: 9 } as any)).rejects.toThrow('Choose a group size between 2 and 6 people.');
    expect(rpcCalls().some((x) => x.rpc === 'create_group')).toBe(false);
  });
});

describe('Bug A: friendly create-group errors', () => {
  it('maps raw validation text', () => {
    expect(gs.friendlyGroupCreateError({ message: 'max_members has invalid value' })).toBe('Choose a group size between 2 and 6 people.');
    expect(gs.friendlyGroupCreateError({ message: 'name is required' })).toBe('Please enter a group name.');
    expect(gs.friendlyGroupCreateError({ message: 'city has invalid format' })).toBe('Please check the group details and try again.');
  });
  it('keeps plain server messages the renter can act on', () => {
    expect(gs.friendlyGroupCreateError({ message: 'You can have up to 5 active groups.' })).toBe('You can have up to 5 active groups.');
    expect(gs.friendlyGroupCreateError({ message: 'Please verify your email to create or join groups.' })).toBe('Please verify your email to create or join groups.');
  });
  it('hides database, permission and network internals', () => {
    expect(gs.friendlyGroupCreateError({ message: 'new row violates row-level security policy for table "groups"', code: '42501' })).toBe(gs.GROUP_CREATE_FALLBACK_ERROR);
    expect(gs.friendlyGroupCreateError({ message: 'duplicate key value violates unique constraint "x"', code: '23505' })).toBe(gs.GROUP_CREATE_FALLBACK_ERROR);
    expect(gs.friendlyGroupCreateError({ message: 'Could not find the function public.create_group in the schema cache', code: 'PGRST202' })).toBe(gs.GROUP_CREATE_FALLBACK_ERROR);
    expect(gs.friendlyGroupCreateError(new TypeError('Failed to fetch'))).toMatch(/connection/);
    expect(gs.friendlyGroupCreateError({ message: 'Not authenticated', code: '28000' })).toMatch(/sign in/i);
    expect(gs.friendlyGroupCreateError({})).toBe(gs.GROUP_CREATE_FALLBACK_ERROR);
  });
  it('app and web create screens show the friendly message', () => {
    for (const f of ['screens/web/WebNewGroupScreen.tsx', 'screens/web/WebGroupSetupScreen.tsx', 'screens/shared/CreateGroupScreen.tsx']) {
      const s = read(f);
      expect(s).toContain('friendlyGroupCreateError(');
      expect(s).not.toMatch(/setError\(e\?\.message/);
      expect(s).not.toMatch(/message: supaError\?\.message/);
    }
  });
});

describe('Bug B: draft 194 keeps inquiry groups in sync with later joiners', () => {
  const draft = read('supabase/drafts/194_group_joiners_PROPOSED_NOT_APPLIED.sql');
  const rollback = read('supabase/drafts/194_group_joiners_PROPOSED_NOT_APPLIED.rollback.sql');
  it('adds an AFTER trigger on group_members for insert, delete and status updates', () => {
    expect(draft).toMatch(/CREATE TRIGGER sync_inquiry_members_on_group_members\s+AFTER INSERT OR DELETE OR UPDATE OF status/);
    expect(draft).toContain('ON public.group_members');
  });
  it('only touches open inquiry groups linked to the source group', () => {
    expect(draft).toContain("q.source_group_id = p_group");
    expect(draft).toContain("q.type = 'listing_inquiry'");
    expect(draft).toContain("coalesce(q.inquiry_status, 'pending') IN ('pending', 'accepted')");
    expect(draft).toContain('NOT coalesce(q.is_archived, false)');
  });
  it('never removes host rows and skips banned, restricted or deleted joiners', () => {
    expect(draft).toContain('NOT coalesce(im.is_host, false)');
    expect(draft).toContain('group_member_bans');
    expect(draft).toContain('account_restricted');
    expect(draft).toContain('is_deleted');
  });
  it('creates no new inquiries, so the 50/24h I\'m Interested limit is untouched', () => {
    expect(draft).not.toMatch(/insert\s+into\s+public\.(groups|interest_cards|apartment_inquiries)\b/i);
  });
  it('is security definer with an empty search_path and not callable by clients', () => {
    expect(draft.match(/SECURITY DEFINER\s+SET search_path = ''/g)?.length).toBe(2);
    expect(draft).toContain('REVOKE ALL ON FUNCTION private.sync_inquiry_members_for_group(uuid) FROM PUBLIC, anon, authenticated');
  });
  it('a sync failure never blocks the join or leave', () => {
    expect(draft).toMatch(/EXCEPTION WHEN OTHERS THEN/);
  });
  it('rollback drops the trigger and both functions', () => {
    expect(rollback).toContain('DROP TRIGGER IF EXISTS sync_inquiry_members_on_group_members ON public.group_members');
    expect(rollback).toContain('DROP FUNCTION IF EXISTS private.trg_sync_inquiry_members()');
    expect(rollback).toContain('DROP FUNCTION IF EXISTS private.sync_inquiry_members_for_group(uuid)');
  });
});
