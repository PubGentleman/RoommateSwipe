/** Web Matches list fix (Dec 15 2026): map getConversations rows ({ matchId, participant, ... }). */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { mapMatchConversation, mapMatchConversations } from '../utils/matchesList';
import { renterThisWeekStats } from '../utils/sidebarStats';

const ME = 'me';
// Shape returned by getConversations (services/messageService.ts).
const row = {
  matchId: 'm1',
  matchType: 'mutual',
  compatibilityScore: 100,
  participant: { id: 'u2', display_name: 'CTO Test R.', avatar_url: 'https://example.com/p.jpg', city: 'New York' },
  lastMessage: 'Hi Renter Two!',
  lastMessageAt: '2026-12-15T04:40:44Z',
  unreadCount: 2,
};

describe('mapMatchConversation', () => {
  it('reads matchId and participant from getConversations rows', () => {
    expect(mapMatchConversation(row, ME)).toEqual({
      id: 'm1', otherId: 'u2', name: 'CTO Test R.', initials: 'CR', photo: 'https://example.com/p.jpg',
      last: 'Hi Renter Two!', lastAt: '2026-12-15T04:40:44Z', unread: 2, hasMessages: true, matchType: 'mutual',
    });
  });

  it('marks a match with no messages as a new match', () => {
    const r = mapMatchConversation({ ...row, lastMessage: null }, ME)!;
    expect(r.hasMessages).toBe(false);
    expect(r.last).toBe('');
  });

  it('has no photo when the other person has none (initials fallback)', () => {
    const r = mapMatchConversation({ ...row, participant: { id: 'u2', display_name: 'Sam K.' } }, ME)!;
    expect(r.photo).toBeNull();
    expect(r.initials).toBe('SK');
  });

  it('still accepts the older raw matches shape', () => {
    const r = mapMatchConversation({
      id: 'm2', user_id_1: 'u3', user_id_2: ME, user1: { id: 'u3', display_name: 'Ann B.' }, user2: { id: ME },
      last_message: { content: 'yo', created_at: '2026-12-14T00:00:00Z' }, unread_count: 1,
    }, ME)!;
    expect([r.id, r.otherId, r.name, r.last, r.unread, r.hasMessages]).toEqual(['m2', 'u3', 'Ann B.', 'yo', 1, true]);
  });

  it('drops rows without an id and handles empty input', () => {
    expect(mapMatchConversation({ participant: {} }, ME)).toBeNull();
    expect(mapMatchConversations(null, ME)).toEqual([]);
    expect(mapMatchConversations([row, {}], ME).map((r) => r.id)).toEqual(['m1']);
  });
});

describe('sidebar', () => {
  it('New matches opens the Matches list again, with a short label', () => {
    const r = renterThisWeekStats({ newMatches: 1, likedYou: 0, unreadMessages: 0, hostReplies: 0 })[0];
    expect([r.label, r.route]).toEqual(['New matches', 'WebMatchesList']);
  });
  it('the Matches list page uses the shared mapper and opens the chat by match id', () => {
    const src = readFileSync('screens/web/WebMatchesListScreen.tsx', 'utf8');
    expect(src).toContain('mapMatchConversations(');
    expect(src).toContain("nav.navigate('WebChat' as any, { matchId })");
    expect(src).not.toContain('id: m.id');
  });
});
