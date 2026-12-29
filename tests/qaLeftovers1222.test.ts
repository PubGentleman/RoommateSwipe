import d3Fs from 'fs';
import d3Path from 'path';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import { join } from 'path';
import { listingIdFromPath } from '../utils/listingPath';
import { contactsWithoutCard } from '../services/hostListingContacts';

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8');

describe('QA leftovers (Dec 22 2026)', () => {
  it('reads the listing id from a direct /listing/:id URL', () => {
    expect(listingIdFromPath('/listing/abc-123')).toBe('abc-123');
    expect(listingIdFromPath('/listing/abc-123/groups')).toBe('abc-123');
    expect(listingIdFromPath('/l/abc')).toBeUndefined();
    const src = read('components/RoleGate.tsx');
    expect(src).toContain("window.location.replace('/l/'");
  });

  it("D3 listing picker prints one dollar sign", () => {
    const file = (f: string) => d3Fs.readFileSync(d3Path.join(__dirname, '..', f), 'utf8');
    expect(file('screens/web/host/WebHostBrowseRentersScreen.tsx')).toContain('<HostRoommatesDeckD3');
    const src = file('components/host/HostRoommatesDeckD3.tsx');
    expect(src).toContain("rent: Number(l.rent ?? l.price ?? 0) || 0,");
    const pickerLine = src.split('\n').find((l) => l.includes('st.pickerMeta') && l.includes('l.rent')) || '';
    expect(pickerLine).toContain("l.rent > 0 ?");
    expect(pickerLine).toContain("'Price not set'");
    expect((pickerLine.match(/l\.rent/g) || []).length).toBe(2);
    expect(pickerLine.split('$').length - 1).toBe(2); // one literal dollar sign + one template interpolation
  });

  it('contact-host threads without a card are added to inquiries, applications and recent activity', () => {
    const contacts = [
      { listingId: 'L1', renterId: 'R1' },
      { listingId: 'L1', renterId: 'R2' },
    ];
    expect(contactsWithoutCard(contacts, [{ listing_id: 'L1', sender_id: 'R1' }])).toEqual([{ listingId: 'L1', renterId: 'R2' }]);
    for (const f of ['screens/web/WebHostInquiriesScreen.tsx', 'screens/web/WebApplicationsScreen.tsx', 'components/host/HostDashboardD3.tsx']) {
      expect(read(f)).toContain('fetchHostListingContacts(');
    }
    expect(read('screens/web/WebHostDashboardScreen.tsx')).toContain('<HostDashboardD3');
    const dash = read('components/host/HostDashboardD3.tsx');
    expect(dash).toContain('contactsWithoutCard(');
    expect(dash).toContain('navToMessages(inq.contactMatchId)');
  });

  it('inquiries empty state has a real apostrophe', () => {
    const src = read('screens/web/WebHostInquiriesScreen.tsx');
    expect(src).not.toContain('they&apos;ll');
    expect(src).toContain("they'll appear here.");
  });

  it('old notification dates are absolute, recent ones relative', () => {
    const src = read('screens/web/WebNotificationsScreen.tsx');
    expect(src).toContain("return new Date(t).toLocaleDateString('en-US');");
    expect(read('screens/web/WebNotificationsScreen.tsx')).not.toContain('{timeAgo(n.created_at)} ago');
  });
});
