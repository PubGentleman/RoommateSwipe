import { describe, it, expect, vi } from 'vitest';
import fs from 'fs';
import path from 'path';

vi.mock('../lib/supabase', () => ({ supabase: { rpc: vi.fn() } }));

import {
  INVITE_MONTHLY_CAPS, INVITE_NOTE_MAX, scrubInviteNote, inviteNotificationText, remainingLabel, daysLeft,
} from '../utils/inviteToApply';
import { isMissingRpc } from '../services/inviteToApplyService';

const root = path.resolve(__dirname, '..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');

describe('Invite to apply: catalog', () => {
  it('monthly caps: starter 10, pro 30, business unlimited, no plan 0 (same as draft 89)', () => {
    expect(INVITE_MONTHLY_CAPS.individual).toEqual({ none: 0, starter: 10, pro: 30, business: -1 });
    const sql = read('supabase/drafts/fixes/91_invite_to_apply.sql');
    expect(sql).toContain("WHEN 'starter' THEN 10 WHEN 'pro' THEN 30 WHEN 'business' THEN -1 ELSE 0 END");
    expect(sql).toContain("America/New_York");
    expect(INVITE_NOTE_MAX).toBe(300);
  });
  it('remaining label', () => {
    expect(remainingLabel(7, 10)).toBe('7 of 10 invites left this month');
    expect(remainingLabel(-1, -1)).toBe('Unlimited invites this month');
  });
});

describe('Invite to apply: note scrubbing', () => {
  it('removes phone numbers, emails, links and social handles', () => {
    const out = scrubInviteNote('Hi! Call 917 555 0142 or email me@example.com, see www.x.com/abc, instagram @jo_host. Loved your profile.');
    expect(out).not.toMatch(/917|example\.com|www\.|jo_host/);
    expect(out).toContain('Loved your profile.');
  });
  it('caps at 300 characters', () => {
    expect(scrubInviteNote('a'.repeat(400)).length).toBe(300);
  });
});

describe('Invite to apply: copy', () => {
  it('renter notification text', () => {
    expect(inviteNotificationText('Greenpoint', 1500)).toBe('A host invited you to apply to their room in Greenpoint, $1,500');
    expect(inviteNotificationText(null, null)).toBe('A host invited you to apply to their room in New York');
  });
  it('days left', () => {
    const now = Date.now();
    expect(daysLeft(new Date(now + 6.5 * 86_400_000).toISOString(), now)).toBe(7);
    expect(daysLeft(new Date(now - 1000).toISOString(), now)).toBe(0);
  });
  it('missing RPC detection', () => {
    expect(isMissingRpc({ code: 'PGRST202' })).toBe(true);
    expect(isMissingRpc({ message: 'Could not find the function public.send_invite' })).toBe(true);
    expect(isMissingRpc({ code: '42501' })).toBe(false);
  });
});

describe('Invite to apply: wiring', () => {
  it('host screens have the Invite to apply button', () => {
    expect(read('screens/web/WebInterestedUsersScreen.tsx')).toContain('<InviteToApplyButton');
    const inquiries = read('screens/web/WebHostInquiriesScreen.tsx');
    expect(inquiries).toContain('onPress={() => setInviteFor(i)}');
    expect(inquiries).toContain('<InviteToApplySheet');
    expect(inquiries).toContain('renterId={inviteFor.senderId}');
    expect(inquiries).toContain('defaultListingId={inviteFor.listingId ?? null}');
    expect(read('components/host/HostDashboardD3.tsx')).toContain('await sendInvite(inq.senderId, targetListingId);');
    const deck = read('components/host/HostRoommatesDeckD3.tsx');
    expect(read('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    expect(deck).toContain('await sendInvite(card.id, listing.id)');
    expect(deck.indexOf('if (isMutual) {')).toBeGreaterThan(-1);
    expect(deck.indexOf('await sendInvite(card.id, listing.id)')).toBeGreaterThan(deck.indexOf('if (isMutual) {'));
  });
  it('renter Messages and My Interests pin invites on top', () => {
    expect(read('screens/web/WebMessagesScreen.tsx')).toContain('<RenterInvitesPanel');
    expect(read('screens/web/WebMyInterestsScreen.tsx')).toContain('<RenterInvitesPanel');
  });
  it('settings has the renter opt-out; notifications route invite types', () => {
    expect(read('screens/web/WebSettingsScreen.tsx')).toContain('Invites to apply from hosts');
    const n = read('screens/web/WebNotificationsScreen.tsx');
    expect(n).toContain("host_invite: 'WebMessages'");
    expect(n).toContain("host_invite_accepted: 'WebMessages'");
  });
  it('draft 89 has rollback and always-aborting test; decline is silent for hosts', () => {
    const sql = read('supabase/drafts/fixes/91_invite_to_apply.sql');
    expect(fs.existsSync(path.join(root, 'supabase/drafts/fixes/91_invite_to_apply.rollback.sql'))).toBe(true);
    expect(fs.existsSync(path.join(root, 'supabase/drafts/fixes/91_invite_to_apply.test_always_aborts.sql'))).toBe(true);
    expect(sql).toContain("WHEN i.host_id = v_uid AND i.status IN ('declined', 'expired', 'pending') THEN 'sent'");
    expect(sql).toContain("interval '7 days'");
  });
});
