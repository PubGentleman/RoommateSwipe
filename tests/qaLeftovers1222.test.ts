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

  it('Browse Renters listing picker prints one dollar sign', () => {
    const src = read('screens/web/host/WebHostBrowseRentersScreen.tsx');
    expect(src).not.toContain("${'$'}");
    expect(src).toContain("{'$'}{(l.price || 0).toLocaleString()}/mo");
  });

  it('contact-host threads without a card are added to inquiries, applications and recent activity', () => {
    const contacts = [
      { listingId: 'L1', renterId: 'R1' },
      { listingId: 'L1', renterId: 'R2' },
    ];
    expect(contactsWithoutCard(contacts, [{ listing_id: 'L1', sender_id: 'R1' }])).toEqual([{ listingId: 'L1', renterId: 'R2' }]);
    for (const f of ['screens/web/WebHostInquiriesScreen.tsx', 'screens/web/WebApplicationsScreen.tsx', 'screens/web/WebHostDashboardScreen.tsx']) {
      expect(read(f)).toContain('fetchHostListingContacts(');
    }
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
