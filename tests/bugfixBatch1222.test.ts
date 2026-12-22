// bugfix-batch-1222: referral links, per-room deposit save order, couple-aware group room counts, superseded invite cards.
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { normalizeReferralCode, referralCodeFromUrl } from '../utils/referralLink';
import { roomsFirstOnSave } from '../utils/roomsForRent';
import { getGroupRoomsNeeded, getGroupUnitCount } from '../utils/groupUtils';
import { supersededInviteCardIds, supersededInviteLabel } from '../utils/groupInvite';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('referral links', () => {
  it('normalizes codes', () => {
    expect(normalizeReferralCode('rhome-7k2q9a')).toBe('RHOME-7K2Q9A');
    expect(normalizeReferralCode('RHOME-7K2Q9A')).toBe('RHOME-7K2Q9A');
    expect(normalizeReferralCode('ABC')).toBeNull();
    expect(normalizeReferralCode(undefined)).toBeNull();
    expect(normalizeReferralCode('../x')).toBeNull();
  });
  it('reads the code from invite URLs and ?ref=', () => {
    expect(referralCodeFromUrl('https://rhomeapp.io/invite/RHOME-7K2Q9A')).toBe('RHOME-7K2Q9A');
    expect(referralCodeFromUrl('https://rhome-web-preview.pages.dev/invite/rhome-7k2q9a?x=1')).toBe('RHOME-7K2Q9A');
    expect(referralCodeFromUrl('rhome://invite/RHOME-7K2Q9A')).toBe('RHOME-7K2Q9A');
    expect(referralCodeFromUrl('https://rhomeapp.io/signup?ref=RHOME-7K2Q9A')).toBe('RHOME-7K2Q9A');
    expect(referralCodeFromUrl('https://rhomeapp.io/invite-roommates')).toBeNull();
  });
  it('web route /invite/:code exists and is public when signed out', () => {
    expect(read('App.tsx')).toContain("WebReferralInvite: 'invite/:code'");
    expect(read('navigation/signedOutRoutes.ts')).toContain("'WebReferralInvite'");
    const nav = read('navigation/RootNavigator.tsx');
    expect(nav.match(/name="WebReferralInvite"/g)?.length).toBe(2); // signed-out and signed-in stacks
  });
  it('the pending code is kept until the server answers, and claimed on sign-in', () => {
    const svc = read('services/referralService.ts');
    expect(svc).toContain('export async function claimPendingReferral');
    expect(svc).toContain('if (!session) return;');
    expect(read('contexts/AuthContext.tsx')).toContain("if (event === 'SIGNED_IN')");
  });
});

describe('per-room pricing: deposit + room rents in one save', () => {
  const base = { savedDepositMode: 'amount', savedDepositAmount: 1000 };
  it('raising room rents and the deposit together saves rooms first', () => {
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'amount', nextDepositAmount: 1400, savedRoomRents: [1000, 1100], nextRoomRents: [1400, 1500] })).toBe(true);
  });
  it('deposit within the saved cheapest room keeps the normal order', () => {
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'amount', nextDepositAmount: 900, savedRoomRents: [1000, 1100], nextRoomRents: [1400, 1500] })).toBe(false);
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'amount', nextDepositAmount: 1000, savedRoomRents: [1000, 1100], nextRoomRents: [1000, 1100] })).toBe(false);
  });
  it('lowering rooms and the deposit keeps listing-first (rooms first would break the saved-deposit check)', () => {
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'amount', nextDepositAmount: 800, savedRoomRents: [1000, 1100], nextRoomRents: [800, 900] })).toBe(false);
  });
  it('no saved rooms, or no set deposit: normal order', () => {
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'amount', nextDepositAmount: 1400, savedRoomRents: [], nextRoomRents: [1400] })).toBe(false);
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'none', nextDepositAmount: null, savedRoomRents: [1000], nextRoomRents: [1400] })).toBe(false);
  });
  it('a new room below the saved deposit cannot be fixed by reordering', () => {
    expect(roomsFirstOnSave({ ...base, nextDepositMode: 'amount', nextDepositAmount: 1200, savedRoomRents: [1000, 1300], nextRoomRents: [900, 1500] })).toBe(false);
  });
  it('both listing editors use the order helper', () => {
    for (const f of ['screens/web/WebCreateListingScreen.tsx', 'screens/host/CreateEditListingScreen.tsx']) {
      expect(read(f)).toContain('roomsFirstOnSave(');
      expect(read(f)).toContain('saveRoomsFirstIfNeeded(');
    }
  });
});

describe('group room counts for pairs (couples)', () => {
  it('two singles need two rooms', () => {
    expect(getGroupRoomsNeeded([{ id: 'a' }, { id: 'b' }])).toBe(2);
  });
  it('a pair where both are marked couple needs one room', () => {
    expect(getGroupRoomsNeeded([{ id: 'a', isCouple: true }, { id: 'b', isCouple: true }])).toBe(1);
  });
  it('a pair where only one member is marked couple needs one room (was 2)', () => {
    expect(getGroupRoomsNeeded([{ id: 'a', isCouple: true }, { id: 'b' }])).toBe(1);
    expect(getGroupRoomsNeeded([{ id: 'a', is_couple: true }, { id: 'b' }])).toBe(1);
  });
  it('partner links pair the right members', () => {
    expect(getGroupUnitCount([
      { id: 'a', isCouple: true, partnerUserId: 'b' }, { id: 'b' }, { id: 'c' },
    ])).toBe(2);
  });
  it('a couple whose partner is outside the group still needs one room, others their own', () => {
    expect(getGroupUnitCount([{ id: 'a', isCouple: true, partnerUserId: 'zzz' }, { id: 'b' }, { id: 'c' }])).toBe(3);
  });
  it('two couples need two rooms; couple + single = two rooms', () => {
    expect(getGroupUnitCount([{ isCouple: true }, { isCouple: true }, { isCouple: true }, { isCouple: true }])).toBe(2);
    expect(getGroupUnitCount([{ isCouple: true }, { isCouple: true }, {}])).toBe(2);
  });
  it('host members are not counted', () => {
    expect(getGroupUnitCount([{ isHost: true }, { id: 'a' }, { id: 'b' }])).toBe(2);
  });
});

describe('resent group invite cards', () => {
  const card = (id: string, inviteId: string, t: string) => ({ id, message_type: 'group_invite', metadata: { inviteId }, timestamp: t });
  it('older cards of the same invite are superseded, the newest is not', () => {
    const s = supersededInviteCardIds([
      card('m1', 'inv1', '2026-12-20T10:00:00Z'),
      { id: 't1', message_type: 'text', timestamp: '2026-12-20T11:00:00Z' },
      card('m2', 'inv1', '2026-12-21T10:00:00Z'),
      card('m3', 'inv2', '2026-12-21T12:00:00Z'),
    ]);
    expect([...s]).toEqual(['m1']);
  });
  it('a single card is never superseded', () => {
    expect(supersededInviteCardIds([card('m1', 'inv1', '2026-12-20T10:00:00Z')]).size).toBe(0);
  });
  it('label', () => {
    expect(supersededInviteLabel('pending')).toBe('Replaced by a newer invite');
    expect(supersededInviteLabel('declined')).toBe('Declined');
  });
  it('web and native cards accept the superseded flag', () => {
    expect(read('screens/web/_groupInvite.tsx')).toContain('superseded?: boolean;');
    expect(read('components/GroupInviteNative.tsx')).toContain('superseded?: boolean;');
  });
});
