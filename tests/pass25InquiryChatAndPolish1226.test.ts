import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  isUuid,
  isLocalInterestConvId,
  matchIdFromConvId,
  RENTER_INTEREST_CARDS_SELECT,
  mapRemoteInterestCard,
  formatRenterBudgetSnapshot,
  shouldShowUpgradeBanner,
  reconcileInquiryConversations,
} from '../utils/inquiryChatSync';

const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8');

describe('Pass 25 — inquiry-chat sync, loadInterestCards columns, and listing detail polish', () => {
  const M_ID = '4e09fbf2-6582-4875-9221-012933a7ae02';
  const RENTER_ID = '376e256d-4e11-4c17-962c-004b80f54469';
  const HOST_ID = 'dc27bcd4-52c1-4e6a-9abd-7e5779cbc5b7';
  const LISTING_ID = '0bb44595-c50e-44b9-99f3-a4d28db733c8';

  it('identifies UUIDs and local conv-interest ids', () => {
    expect(isUuid(M_ID)).toBe(true);
    expect(isUuid('conv-interest-123')).toBe(false);
    expect(isUuid(null)).toBe(false);
    expect(isLocalInterestConvId('conv-interest-abc')).toBe(true);
    expect(isLocalInterestConvId(`conv_${M_ID}`)).toBe(false);
    expect(matchIdFromConvId(`conv_${M_ID}`)).toBe(M_ID);
    expect(matchIdFromConvId(M_ID)).toBe(M_ID);
    expect(matchIdFromConvId('conv-interest-abc')).toBeNull();
  });

  it('uses live public.interest_cards column names and maps rows cleanly', () => {
    expect(RENTER_INTEREST_CARDS_SELECT).toBe(
      'id, sender_id, recipient_id, listing_id, action, status, personal_note, created_at'
    );
    expect(RENTER_INTEREST_CARDS_SELECT).not.toContain('renter_id');
    expect(RENTER_INTEREST_CARDS_SELECT).not.toContain('host_id');
    expect(RENTER_INTEREST_CARDS_SELECT).not.toContain('is_super_interest');

    const card = mapRemoteInterestCard(
      {
        id: 'card-1',
        sender_id: RENTER_ID,
        recipient_id: HOST_ID,
        listing_id: LISTING_ID,
        action: 'super_interest',
        status: 'pending',
        personal_note: 'Hi Wade!',
        created_at: '2026-12-26T22:37:22.777Z',
      },
      { id: RENTER_ID, name: 'Iris X.', profilePicture: 'https://example.com/iris.jpg' },
      {
        id: 'local-1',
        renterId: RENTER_ID,
        renterName: 'Iris X.',
        renterPhoto: '',
        hostId: HOST_ID,
        propertyId: LISTING_ID,
        propertyTitle: 'Williamsburg Room',
        compatibilityScore: 88,
        budgetRange: '$1,800/mo',
        moveInDate: '2027-02-01',
        lifestyleTags: ['Clean'],
        personalNote: 'old',
        status: 'pending',
        isSuperInterest: false,
        createdAt: '2026-12-26T00:00:00.000Z',
      }
    );

    expect(card).toMatchObject({
      id: 'card-1',
      renterId: RENTER_ID,
      hostId: HOST_ID,
      propertyId: LISTING_ID,
      propertyTitle: 'Williamsburg Room',
      personalNote: 'Hi Wade!',
      status: 'pending',
      isSuperInterest: true,
    });
  });

  it('maps regular like action as non-super interest and drops rows missing listing_id', () => {
    expect(
      mapRemoteInterestCard(
        { id: 'c2', sender_id: RENTER_ID, recipient_id: HOST_ID, listing_id: null, action: 'like', status: 'pending' },
        { id: RENTER_ID }
      )
    ).toBeNull();

    const mapped = mapRemoteInterestCard(
      { id: 'c3', sender_id: RENTER_ID, recipient_id: HOST_ID, listing_id: LISTING_ID, action: 'like', status: 'accepted', personal_note: null },
      { id: RENTER_ID }
    );
    expect(mapped?.isSuperInterest).toBe(false);
    expect(mapped?.status).toBe('accepted');
    expect(mapped?.personalNote).toBe('');
  });

  it('reconciles dead local conv-interest threads into real Supabase conv_<matchId> threads', () => {
    const { merged, replacedLocalIds } = reconcileInquiryConversations(
      [
        {
          id: `conv_${M_ID}`,
          participant: { id: HOST_ID, name: 'Wade X.' },
          lastMessage: 'Hello',
          timestamp: '2026-12-26T22:40:00Z',
          unread: 0,
          messages: [],
          matchType: 'cold',
        },
        {
          id: 'conv-interest-interest_123',
          participant: { id: HOST_ID, name: 'Wade X.' },
          hostId: HOST_ID,
          hostName: 'Wade X.',
          propertyId: LISTING_ID,
          listingTitle: 'Williamsburg Room',
          listingPrice: 1800,
          isInquiryThread: true,
          inquiryStatus: 'pending',
          inquiryId: 'card-1',
          lastMessage: 'Interest sent — awaiting response',
          timestamp: '2026-12-26T22:37:00Z',
          unread: 0,
          messages: [],
        },
        {
          id: 'conv-interest-offline-other',
          participant: { id: 'other-host', name: 'Other H.' },
          hostId: 'other-host',
          propertyId: 'other-listing',
          isInquiryThread: true,
          lastMessage: 'Offline pending',
          timestamp: '2026-12-26T22:00:00Z',
          unread: 0,
          messages: [],
        },
      ],
      RENTER_ID
    );

    expect(replacedLocalIds).toEqual(['conv-interest-interest_123']);
    expect(merged).toHaveLength(2);
    const synced = merged.find((c) => c.id === `conv_${M_ID}`);
    expect(synced).toMatchObject({
      matchId: M_ID,
      isInquiryThread: true,
      inquiryStatus: 'pending',
      listingId: LISTING_ID,
      propertyId: LISTING_ID,
      listingTitle: 'Williamsburg Room',
      listingPrice: 1800,
      hostId: HOST_ID,
      inquiryId: 'card-1',
    });
    expect(merged.some((c) => c.id === 'conv-interest-offline-other')).toBe(true);
  });

  it('formats renter budget snapshots with $ currency and never leaks 10001 sentinel', () => {
    expect(formatRenterBudgetSnapshot(null)).toBe('Not set');
    expect(formatRenterBudgetSnapshot({ budget: 0 })).toBe('Not set');
    expect(formatRenterBudgetSnapshot({ budget: 10001 })).toBe('No limit');
    expect(formatRenterBudgetSnapshot({ budgetMax: 10001 })).toBe('No limit');
    expect(formatRenterBudgetSnapshot({ budget: 1800 })).toBe('$1,800/mo');
    expect(formatRenterBudgetSnapshot({ budgetMin: 1200, budgetMax: 1800 })).toBe('$1,200–$1,800/mo');
    expect(formatRenterBudgetSnapshot({ budgetMin: 1500, budgetMax: 10001 })).toBe('From $1,500/mo');
    expect(formatRenterBudgetSnapshot({ budget: 2000, budgetNoLimit: true })).toBe('No limit');
  });

  it('hides upgrade/Super Interest pricing banners during BETA_MODE', () => {
    expect(shouldShowUpgradeBanner(true, true)).toBe(false);
    expect(shouldShowUpgradeBanner(true, false)).toBe(true);
    expect(shouldShowUpgradeBanner(false, false)).toBe(false);
  });

  it('wires all fixes into ExploreScreen, MessagesScreen, ChatScreen, and MyInterestsScreen', () => {
    const explore = read('screens/renter/ExploreScreen.tsx');
    expect(explore).toContain('RENTER_INTEREST_CARDS_SELECT');
    expect(explore).toContain(".eq('sender_id', user.id)");
    expect(explore).not.toContain(".eq('renter_id', user.id)");
    expect(explore).toContain('startListingInquiry(user.id, matchHostId, selectedProperty.id)');
    expect(explore).toContain('shouldShowUpgradeBanner(isBasic, BETA_MODE)');
    expect(explore).toContain('formatRenterBudgetSnapshot(user?.profileData)');
    expect(explore).toContain('setShowPropertyDetail(false);');
    expect(explore).not.toContain("bottom: 160,");

    const messages = read('screens/shared/MessagesScreen.tsx');
    expect(messages).toContain('reconcileInquiryConversations(existingConversations, user.id)');
    expect(messages).toContain('startListingInquiry(user.id, hostId, listingId)');

    const chat = read('screens/shared/ChatScreen.tsx');
    expect(chat).toContain('if (isUuid(activeMatchId))');
    expect(chat).toContain('setResolvedMatchId(upgradedId)');

    const myInterests = read('screens/shared/MyInterestsScreen.tsx');
    expect(myInterests).toContain('startListingInquiry(user.id, card.hostId, card.propertyId)');
  });
});
