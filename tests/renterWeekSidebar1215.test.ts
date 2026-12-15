/** Renter "This week" sidebar box (Dec 15 2026): stats mapping and counting. */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  countHostReplies, countLikedYou, countNewRoommateMatches, likedYouLocked, renterThisWeekStats, weekAgoIso,
} from '../utils/sidebarStats';

const NOW = new Date('2026-12-15T05:00:00Z').getTime();
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

describe('renterThisWeekStats', () => {
  it('maps the four rows to real renter web routes', () => {
    const rows = renterThisWeekStats({ newMatches: 1, likedYou: 3, unreadMessages: 0, hostReplies: 2 });
    expect(rows.map((r) => [r.key, r.label, r.value, r.route])).toEqual([
      ['matches', 'New roommate matches (7 days)', '1', 'WebMessages'],
      ['likedYou', 'People who liked you', '3', 'WebWhoLikedMe'],
      ['messages', 'Unread messages', '0', 'WebMessages'],
      ['hostReplies', "Host replies to I'm Interested", '2', 'WebMessages'],
    ]);
  });

  it('shows a dash for a failed or loading source, never a made-up number', () => {
    const rows = renterThisWeekStats({ newMatches: null, likedYou: null, unreadMessages: null, hostReplies: null });
    expect(rows.every((r) => r.value === '\u2013')).toBe(true);
  });

  it('routes exist in the root web navigator', () => {
    const nav = readFileSync('navigation/RootNavigator.tsx', 'utf8');
    for (const r of renterThisWeekStats({ newMatches: 0, likedYou: 0, unreadMessages: 0, hostReplies: 0 })) {
      expect(nav).toContain(`name="${r.route}"`);
    }
  });

  it('marks liked-you as locked only when asked; the count is unchanged', () => {
    const open = renterThisWeekStats({ newMatches: 0, likedYou: 4, unreadMessages: 0, hostReplies: 0 });
    const locked = renterThisWeekStats({ newMatches: 0, likedYou: 4, unreadMessages: 0, hostReplies: 0 }, { likedYouLocked: true });
    expect(open[1].locked).toBe(false);
    expect(locked[1].locked).toBe(true);
    expect(locked[1].value).toBe('4');
  });
});

describe('likedYouLocked', () => {
  it('is unlocked while the paywall is off or access is unknown', () => {
    expect(likedYouLocked(null)).toBe(false);
    expect(likedYouLocked({ gated: false, tier: 'free' })).toBe(false);
  });
  it('locks Free and Plus, not Elite, when the paywall is on', () => {
    expect(likedYouLocked({ gated: true, tier: 'free' })).toBe(true);
    expect(likedYouLocked({ gated: true, tier: 'plus' })).toBe(true);
    expect(likedYouLocked({ gated: true, tier: 'elite' })).toBe(false);
  });
});

describe('countNewRoommateMatches', () => {
  it('counts mutual and super interest matches from the last 7 days only', () => {
    expect(countNewRoommateMatches([
      { match_type: 'mutual', status: 'matched', created_at: daysAgo(1) },
      { match_type: 'super_interest', status: 'matched', created_at: daysAgo(6) },
      { match_type: null, status: 'matched', created_at: daysAgo(2) },
      { match_type: 'mutual', status: 'matched', created_at: daysAgo(8) },
    ], NOW)).toBe(3);
  });
  it('does not count cold host-contact threads, unmatched rows or support threads', () => {
    expect(countNewRoommateMatches([
      { match_type: 'cold', status: 'matched', created_at: daysAgo(1) },
      { match_type: 'mutual', status: 'unmatched', created_at: daysAgo(1) },
      { match_type: 'mutual', status: 'matched', created_at: daysAgo(1), is_support_thread: true },
    ], NOW)).toBe(0);
    expect(countNewRoommateMatches(null, NOW)).toBe(0);
  });
  it('weekAgoIso is 7 days before now', () => {
    expect(weekAgoIso(NOW)).toBe(daysAgo(7));
  });
});

describe('countLikedYou', () => {
  it('counts likes and Super Interests sent to me', () => {
    expect(countLikedYou([{ action: 'like' }, { action: 'super_interest' }, { action: 'pass' }])).toBe(2);
    expect(countLikedYou(undefined)).toBe(0);
  });
});

describe('countHostReplies', () => {
  it('counts a host answer on my listing interest card within the week', () => {
    expect(countHostReplies({
      sentCards: [
        { recipient_id: 'h1', listing_id: 'l1', status: 'accepted', responded_at: daysAgo(2) },
        { recipient_id: 'h2', listing_id: 'l2', status: 'passed', responded_at: daysAgo(9) },
        { recipient_id: 'h3', listing_id: 'l3', status: 'pending', responded_at: null },
      ],
    }, NOW)).toBe(1);
  });

  it('ignores roommate-to-roommate likes, but counts a card sent to a host account', () => {
    expect(countHostReplies({
      sentCards: [
        { recipient_id: 'r1', listing_id: null, status: 'accepted', responded_at: daysAgo(1) },
        { recipient_id: 'h9', listing_id: null, status: 'accepted', responded_at: daysAgo(1) },
      ],
      hostRecipientIds: ['h9'],
    }, NOW)).toBe(1);
  });

  it('counts host messages in listing inquiry groups and 1:1 contact threads, not my own', () => {
    expect(countHostReplies({
      inquiryThreads: [{ id: 'g1', host_id: 'h1', listing_id: 'l1' }, { id: 'g2', host_id: 'h2', listing_id: 'l2' }],
      groupMessages: [
        { group_id: 'g1', sender_id: 'h1', created_at: daysAgo(1) },
        { group_id: 'g1', sender_id: 'h1', created_at: daysAgo(3) },
        { group_id: 'g2', sender_id: 'me', created_at: daysAgo(1) },
      ],
      coldThreads: [{ id: 'm1', hostId: 'h5', listingId: 'l5' }],
      coldMessages: [
        { match_id: 'm1', sender_id: 'me', created_at: daysAgo(1) },
        { match_id: 'm1', sender_id: 'h5', created_at: daysAgo(1) },
      ],
    }, NOW)).toBe(2);
  });

  it('counts the same host + listing once across sources', () => {
    expect(countHostReplies({
      sentCards: [{ recipient_id: 'h1', listing_id: 'l1', status: 'accepted', responded_at: daysAgo(1) }],
      inquiryThreads: [{ id: 'g1', host_id: 'h1', listing_id: 'l1' }],
      groupMessages: [{ group_id: 'g1', sender_id: 'h1', created_at: daysAgo(1) }],
      apartmentInquiries: [{ listing_id: 'l1', other_id: 'h1', status: 'replied', replied_at: daysAgo(1) }],
    }, NOW)).toBe(1);
  });

  it('counts whole-apartment inquiries the host replied to, not ones still sent or viewed', () => {
    expect(countHostReplies({
      apartmentInquiries: [
        { listingId: 'a1', otherId: 'h1', status: 'tour_scheduled', repliedAt: daysAgo(1) },
        { listingId: 'a2', otherId: 'h2', status: 'declined', updatedAt: daysAgo(2) },
        { listingId: 'a3', otherId: 'h3', status: 'viewed', repliedAt: null },
        { listingId: 'a4', otherId: 'h4', status: 'replied', repliedAt: daysAgo(10) },
      ],
    }, NOW)).toBe(2);
  });
});

describe('sidebar wiring', () => {
  it('renders the renter This week card in renter mode', () => {
    const src = readFileSync('components/web/SidebarPanel.tsx', 'utf8');
    expect(src).toContain('sidebar-renter-this-week');
    expect(src).toContain('loadRenterWeek(user.id)');
    expect(src).toContain('peekRenterWeekCache(user?.id)');
  });
});
