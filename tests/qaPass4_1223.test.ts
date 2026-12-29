import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import {
  UNDER_2K_LABEL,
  UNDER_2K_MAX,
  effectiveExploreMaxPrice,
  toggleUnder2kChip,
  formatExplorePriceChip,
  syncQuickAfterModalApply,
} from '../utils/explorePriceFilter';

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, '..', rel), 'utf8');

describe('QA Pass 4 real bug fixes (Dec 23 2026)', () => {
  it('1. Under $2k chip never mutates user maxPrice and strictly excludes $2,000', () => {
    // No saved cap
    expect(effectiveExploreMaxPrice(null, [])).toBeNull();
    expect(toggleUnder2kChip([])).toEqual([UNDER_2K_LABEL]);
    expect(effectiveExploreMaxPrice(null, [UNDER_2K_LABEL])).toBe(UNDER_2K_MAX);
    expect(UNDER_2K_MAX).toBe(1999);
    expect(toggleUnder2kChip([UNDER_2K_LABEL])).toEqual([]);

    // User cap $2,200 stays $2,200 across ON -> reload -> OFF
    const saved2200 = 2200;
    const onWith2200 = toggleUnder2kChip(['Pet Friendly']);
    expect(onWith2200).toEqual(['Pet Friendly', UNDER_2K_LABEL]);
    expect(effectiveExploreMaxPrice(saved2200, onWith2200)).toBe(1999);
    expect(formatExplorePriceChip(null, saved2200, onWith2200)).toBeNull();
    const offWith2200 = toggleUnder2kChip(onWith2200);
    expect(offWith2200).toEqual(['Pet Friendly']); // other quick filters preserved
    expect(effectiveExploreMaxPrice(saved2200, offWith2200)).toBe(2200);
    expect(formatExplorePriceChip(null, saved2200, offWith2200)).toBe('Up to $2,200');

    // User cap $1,800 stays $1,800 across OFF -> ON (never raised to $1,999)
    const saved1800 = 1800;
    expect(effectiveExploreMaxPrice(saved1800, [UNDER_2K_LABEL])).toBe(1800);
    expect(formatExplorePriceChip(null, saved1800, [UNDER_2K_LABEL])).toBe('Up to $1,800');
    expect(effectiveExploreMaxPrice(saved1800, [])).toBe(1800);
    expect(formatExplorePriceChip(1000, 2200, [UNDER_2K_LABEL])).toBe('$1,000 - $1,999');

    // Explicitly applying >= 2000 in Filters modal clears Under $2k
    expect(syncQuickAfterModalApply([UNDER_2K_LABEL, 'No Fee'], 2200)).toEqual(['No Fee']);

    // WebExploreScreen wires non-destructive chip + strict < 2000 + activeQuick dep
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('toggleUnder2kChip(arr)');
    expect(explore).not.toContain('priorMaxBeforeUnder2k');
    expect(explore).toContain('f.maxPrice < 2000');
    expect(explore).toContain('}, [advanced, activeQuick, activeType, standaloneScope, embedded, hubScope, wholeOrGroupOnly, phraseFilters, search, compactMobile]);');
    // 08-filters (Dec 29): Under $2k chip removed; price comes from the shared Places filters.
    expect(explore).toContain('filterPlacesRows(list, webListingToPlacesRow, pf');
    // Saved search uses effMax only (does not get overwritten by raw advanced.maxPrice)
    const buildSaved = explore.slice(explore.indexOf('const buildSavedFilters'), explore.indexOf('if (effMax != null)'));
    expect(buildSaved).not.toContain('f.maxPrice = advanced.maxPrice');
  });

  it('2. /messages and /WebChat immediately clear unread badge and refresh sidebar', () => {
    const msgs = read('screens/web/WebMessagesScreen.tsx');
    // loadConversations never restores unreadCount on the currently open thread
    expect(msgs).toContain('const openId = activeMatchRef.current;');
    expect(msgs).toContain('openId && r.matchId === openId && r.unreadCount');
    // 1:1 thread open and incoming message clear unreadCount in conversations state
    const oneToOne = msgs.slice(msgs.indexOf('const threadId = activeMatchId;'), msgs.indexOf('useEffect(() => {\n    if (messages.length > 0'));
    expect(oneToOne).toContain('markMessagesAsRead(user.id, threadId)');
    expect(oneToOne.match(/unreadCount: 0/g)?.length).toBeGreaterThanOrEqual(3);
    expect(oneToOne.match(/notifySidebarRefresh()/g)?.length).toBeGreaterThanOrEqual(2);

    const chat = read('screens/web/WebChatScreen.tsx');
    expect(chat).toContain("import { notifySidebarRefresh } from '../../utils/sidebarRefresh'");
    expect(chat).toContain('markMessagesAsRead(user.id, matchId).then(() => notifySidebarRefresh())');

    const svc = read('services/messageService.ts');
    expect(svc).toContain(".or('read.eq.false,read.is.null')");
  });

  it('3. send-push-notification is push-only for match/interest_accepted (no duplicate nameless row)', () => {
    const fn = read('supabase/functions/send-push-notification/index.ts');
    const draft = read('supabase/drafts/fixes/functions/send-push-notification/index.ts');
    expect(draft).toBe(fn);
    expect(fn).toContain("if (payload.type === 'interest_accepted' || payload.type === 'match')");
    const matchBlock = fn.slice(
      fn.indexOf("if (payload.type === 'interest_accepted' || payload.type === 'match')"),
      fn.indexOf('// ---------- webhook branch'),
    );
    expect(matchBlock.slice(0, matchBlock.indexOf('} else {'))).toContain('sendPushToUser(');
    expect(matchBlock.slice(0, matchBlock.indexOf('} else {'))).not.toContain('notifyUser(');
    // interest_received keeps anonymous pre-match wording
    expect(fn).toContain("interest_received: { title: 'Someone likes you!', body: 'Open Rhome to see who sent you interest' }");
  });

  it('4. Web icon font is preloaded at startup and /assets/* cached immutable', () => {
    const app = read('App.tsx');
    expect(app).toContain('import * as Font from "expo-font"');
    expect(app).toContain('Font.loadAsync(Feather.font)');
    const headers = read('public/_headers');
    expect(headers).toContain('/assets/*');
    expect(headers).toContain('Cache-Control: public, max-age=31536000, immutable');
  });

  it('5. HostApartmentInquiries hides empty-state hint when other inquiries exist', () => {
    const comp = read('components/wholeApartment/HostApartmentInquiries.tsx');
    expect(comp).toContain('hasOtherInquiries?: boolean');
    expect(comp).toContain('open.length === 0 && !hasOtherInquiries');
    expect(read('screens/web/WebHostInquiriesScreen.tsx')).toContain('hasOtherInquiries=');
    expect(read('screens/host/HostInquiriesScreen.tsx')).toContain('hasOtherInquiries={allCount > 0}');
  });

  it('6. 1:1 WebChat Send button uses proper button semantics and disabled state', () => {
    const chat = read('screens/web/WebChatScreen.tsx');
    expect(chat).toContain("import { a11yState } from '../../utils/a11y'");
    const sendIdx = chat.indexOf('onPress={send}');
    const sendBlock = chat.slice(sendIdx, sendIdx + 360);
    expect(sendBlock).toContain('accessibilityRole="button"');
    expect(sendBlock).toContain('accessibilityLabel="Send"');
    expect(sendBlock).toContain('testID="chat-send"');
    expect(sendBlock).toContain('a11yState({ disabled: !draft.trim() || sending, busy: sending })');
  });

  it('7. SidebarPanel initializes renterUnread from cache, sequences fetches, and skips duplicate mount focus', () => {
    const sb = read('components/web/SidebarPanel.tsx');
    expect(sb).toContain('useState<number | null>(cachedRenterWeek?.unreadMessages ?? null)');
    expect(sb).toContain('focusSeenRef');
    expect(sb).toContain('hostReqRef');
    expect(sb).toContain('renterReqRef');
    expect(sb).toContain('reqId !== renterReqRef.current');
    expect(sb).toContain('reqId !== hostReqRef.current');
  });
});
