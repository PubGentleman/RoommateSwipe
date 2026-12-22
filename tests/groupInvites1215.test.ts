// group-invites-1215: invite status / expiry / resend, group actions (admin add vs member suggest), ordering, fit + dealbreakers.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import {
  effectiveInviteStatus, canResendInvite, groupActionsFor, sortGroupsByActivity, dealbreakerNote, formatBudgetRange, formatMoveInMonth,
} from '../utils/groupInvite';
import { groupFitForViewer } from '../utils/groupFit';

const DAY = 86400000;
describe('invite expiry and resend', () => {
  const now = Date.parse('2026-12-22T12:00:00Z');
  it('pending under 7 days stays pending', () => {
    expect(effectiveInviteStatus({ status: 'pending', created_at: new Date(now - 6 * DAY).toISOString() }, now)).toBe('pending');
  });
  it('pending 7 days or older is expired', () => {
    expect(effectiveInviteStatus({ status: 'pending', created_at: new Date(now - 7 * DAY).toISOString() }, now)).toBe('expired');
  });
  it('cancelled rows stored as expired read as cancelled', () => {
    expect(effectiveInviteStatus({ status: 'expired', delivery_status: 'cancelled' }, now)).toBe('cancelled');
    expect(effectiveInviteStatus({ status: 'expired' }, now)).toBe('expired');
  });
  it('resend only after decline, expiry or cancel', () => {
    expect(canResendInvite('declined')).toBe(true);
    expect(canResendInvite('expired')).toBe(true);
    expect(canResendInvite('cancelled')).toBe(true);
    expect(canResendInvite('pending')).toBe(false);
    expect(canResendInvite('accepted')).toBe(false);
  });
});

describe('group actions', () => {
  const me = 'me';
  const g = (id: string, role: string, members: string[], extra: any = {}) => ({
    id, name: id, max_members: 4, members: [{ user_id: me, role, status: 'active' }, ...members.map((u) => ({ user_id: u, role: 'member', status: 'active' }))], ...extra,
  });
  it('admin groups with room are addable, member groups are suggestable', () => {
    const r = groupActionsFor([g('a', 'admin', ['x']), g('b', 'member', ['y'])] as any, me, 'them');
    expect(r.addable.map((x) => x.id)).toEqual(['a']);
    expect(r.suggestable.map((x) => x.id)).toEqual(['b']);
  });
  it('full groups, listing inquiries and groups the other person is in are excluded', () => {
    const r = groupActionsFor([
      g('full', 'admin', ['x', 'y', 'z']),
      g('inq', 'admin', [], { type: 'listing_inquiry' }),
      g('in', 'admin', ['them']),
    ] as any, me, 'them');
    expect(r.addable).toEqual([]);
  });
});

describe('ordering and card formatting', () => {
  it('most recently active first', () => {
    const rows = [
      { id: 'old', last_activity_at: '2026-12-01T00:00:00Z' },
      { id: 'new', last_activity_at: '2026-12-20T00:00:00Z' },
      { id: 'mid', created_at: '2026-12-10T00:00:00Z' },
    ];
    expect(sortGroupsByActivity(rows).map((r) => r.id)).toEqual(['new', 'mid', 'old']);
  });
  it('budget and move-in labels', () => {
    expect(formatBudgetRange(1200, 1800)).toBe('$1,200–$1,800');
    expect(formatBudgetRange(null, 1500)).toBe('up to $1,500');
    expect(formatMoveInMonth('2027-02-01')).toBe('Feb 2027');
  });
  it('dealbreaker note', () => {
    expect(dealbreakerNote(0)).toBeNull();
    expect(dealbreakerNote(1)).toBe('1 possible dealbreaker');
    expect(dealbreakerNote(2)).toBe('2 possible dealbreakers');
  });
});

describe('group fit', () => {
  it('leaves the viewer out and averages the rest', () => {
    const viewer: any = { id: 'me' };
    const f = groupFitForViewer(viewer, [{ id: 'me' }, { id: 'a' }, { id: 'b' }] as any, 'me');
    expect(f.members.map((m) => m.id)).toEqual(['a', 'b']);
    expect(f.overall).toBe(Math.round(f.members.reduce((s, m) => s + m.score, 0) / 2));
    expect(f.dealbreakers).toBe(f.members.filter((m) => m.dealbreaker).length);
  });
});

describe('wiring', () => {
  const rd = (p: string) => fs.readFileSync(p, 'utf8');
  it('join success screen shows display names', () => {
    const s = rd('screens/web/WebAcceptGroupInviteScreen.tsx');
    expect(s).toContain('displayNameOf(m?.user');
  });
  it('create group from chat invites the match instead of adding them directly', () => {
    const s = rd('screens/shared/CreateGroupScreen.tsx');
    expect(s).toContain('inviteToGroup(group.id, matchedUserId)');
    expect(s).not.toContain('addMemberToGroup(group.id, matchedUserId');
  });
  it('web and native chats render invite cards and add/create/suggest actions', () => {
    expect(rd('screens/web/WebMessagesScreen.tsx')).toContain('<WebGroupInviteCard');
    expect(rd('screens/shared/ChatScreen.tsx')).toContain('<NativeGroupInviteCard');
    for (const f of ['screens/web/_groupInvite.tsx', 'components/GroupInviteNative.tsx']) {
      const s = rd(f);
      expect(s).toContain('to my group');
      expect(s).toContain('Create a new group with');
      expect(s).toContain('Suggest');
    }
  });
});
