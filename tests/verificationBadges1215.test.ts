import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { badgesFromStatus, isVerifiedStatus, statusFromBadgeRow } from '../utils/verificationBadges';
import { mockStatuses, badgeMockActive } from '../utils/verificationBadgeMock';
import { verifiedFilterAllowedForRenter, setVerifiedFilterGate } from '../utils/verifiedFilterGate';
import { PHONE_VERIFICATION_ACTIVE, SELFIE_CHECK_ACTIVE } from '../constants/verificationFlags';

const root = path.resolve(__dirname, '..');
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('verification badges 1215', () => {
  it('all check flags stay OFF by default', () => {
    expect(PHONE_VERIFICATION_ACTIVE).toBe(false);
    expect(SELFIE_CHECK_ACTIVE).toBe(false);
  });
  it('chips: Phone verified / ID verified, one per check; selfie only when matched', () => {
    expect(badgesFromStatus({ phone: true, id: true, selfie: false }).map((b) => b.label)).toEqual(['Phone verified', 'ID verified']);
    expect(badgesFromStatus({ phone: false, id: true, selfie: false }).map((b) => b.label)).toEqual(['ID verified']);
    expect(badgesFromStatus({ phone: false, id: false, selfie: false })).toEqual([]);
    expect(badgesFromStatus(undefined)).toEqual([]);
  });
  it('verified = phone OR id; only exact true counts', () => {
    expect(isVerifiedStatus({ phone: true, id: false, selfie: false })).toBe(true);
    expect(isVerifiedStatus({ phone: false, id: true, selfie: false })).toBe(true);
    expect(isVerifiedStatus({ phone: false, id: false, selfie: true })).toBe(false);
    expect(statusFromBadgeRow({ phone_verified: 'true', id_verified: 1 })).toEqual({ phone: false, id: false, selfie: false });
  });
  it('badge service reads only the server RPC, never users.verification', () => {
    const src = read('services/verificationBadgeService.ts');
    expect(src).toContain("rpc('get_verification_badges'");
    expect(src).not.toMatch(/from\('users'\)/);
    expect(src).not.toMatch(/verification\?\./);
    const sql = read('supabase/drafts/fixes/196_verification_badges_read.sql');
    expect(sql).toContain('private.phone_verifications');
    expect(sql).not.toMatch(/u\.verification/);
  });
  it('hosts see badges and the Verified renters only filter on browse + interested renters (web + app)', () => {
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    // D3 banned the copy "verified" on the host swipe deck.
    expect(read('components/host/HostRoommatesDeckD3.tsx')).not.toMatch(/VerifiedOnlyToggle|VerificationStatusChips/);
    for (const f of ['screens/host/BrowseRentersScreen.tsx', 'screens/web/WebHostInquiriesScreen.tsx', 'screens/host/HostInquiriesScreen.tsx']) {
      expect(read(f), f).toContain('VerifiedOnlyToggle');
      expect(read(f), f).toContain('isVerifiedStatus(verificationStatuses[');
      expect(read(f), f).toContain('VerificationStatusChips');
    }
    for (const f of ['screens/shared/GroupInfoScreen.tsx', 'screens/web/WebGroupInfoScreen.tsx', 'screens/shared/ChatScreen.tsx', 'screens/web/WebChatScreen.tsx', 'screens/host/RenterProfileDetailScreen.tsx', 'screens/web/WebRenterProfileDetailScreen.tsx']) {
      expect(read(f), f).toMatch(/Verification(StatusChips|BadgesFor)/);
    }
  });
  it('renter verified filter is wired on web and app, with an Elite hook', () => {
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('if (verifiedOnly && verifiedFilterAllowed && verificationStatuses[c.id]?.id !== true) return false;');
    expect(read('screens/web/WebRoommatesScreen.tsx')).toContain('idChecked={verificationStatuses[c.id]?.id === true}');
    expect(read('screens/renter/RoommatesScreen.tsx')).toContain('matchFilters.verifiedOnly');
    expect(read('components/RoommateFilterSheet.tsx')).toContain('verifiedFilterAllowedForRenter');
    expect(verifiedFilterAllowedForRenter()).toBe(true);
    setVerifiedFilterGate(() => false);
    expect(verifiedFilterAllowedForRenter()).toBe(false);
    setVerifiedFilterGate(null);
  });
  it('Get verified entry is hidden while checks are off; mock is localhost + dev only', () => {
    const src = read('components/verification/VerificationStatusBadges.tsx');
    expect(src).toContain('if (!checksOpen && !any) return null;');
    expect(src).toContain('{checksOpen ? (');
    expect(badgeMockActive()).toBe(false);
    const m = read('utils/verificationBadgeMock.ts');
    expect(m).toContain('!__DEV__');
    expect(m).toContain("host !== 'localhost'");
    expect(mockStatuses(['a2', 'a1', 'af'])).toEqual({ a2: { phone: true, id: true, selfie: false }, a1: { phone: false, id: false, selfie: false }, af: { phone: false, id: true, selfie: false } });
  });
});
