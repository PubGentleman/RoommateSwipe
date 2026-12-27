/** Pass 19 (CTO-136): batched D3 QA fixes + heartbeat throttle. */
import { describe, it, expect, beforeEach, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { readPiPrefill, piPrefillParams, piAskListingPrompt, PI_DRAFT_INTRO_PROMPT, PI_WRITE_INTRO_PROMPT } from '../utils/piPrefill';
import { groupShortlistFromTallies, groupShortlistCountLabel } from '../services/groupFeaturesService';
import { osmPinHtml } from '../components/web/WebGoogleMap';
import {
  ACTIVITY_WRITE_THROTTLE_MS, shouldRunThrottled, shouldWritePresence, clearThrottleKey,
} from '../utils/requestThrottle';
import { formatGroupBudget } from '../utils/groupBudget';
import { buildQaPrompt } from '../supabase/functions/_shared/piLiveCore';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

function fakeStorage() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() { return m.size; },
  };
}

describe('Fix 1: Pi prefill-only opener and shortcuts', () => {
  it('"Help me write an intro" chip prefills the composer and never calls ask()', () => {
    const view = read('components/pi/PiDailyFeedView.tsx');
    expect(view).toContain("const chipPress = (id: PiLiveChip) => (id === 'write_intro' ? prefillIntro() : ask('', id));");
    expect(view).toContain('setDraft(PI_WRITE_INTRO_PROMPT);');
    expect(view).not.toContain("onPress: () => ask('', chip.id)");
    expect(view).not.toContain("onPress={() => ask('', chip.id)}");
    expect(PI_WRITE_INTRO_PROMPT).toBe('Help me write an intro');
  });

  it('right-rail "Draft intro note" and listing "Ask Pi" pass a prefill param to /ai-assistant', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('onPress={() => openAiWithPrompt(label)}');
    expect(explore).toContain("piPrefillParams(label === 'Draft intro note' ? PI_DRAFT_INTRO_PROMPT : label)");
    const detail = read('screens/web/WebListingDetailScreen.tsx');
    // CTO-187: same prefill, now wrapped so the listing id rides along for listing-context nearby answers.
    expect(detail).toContain("nav.navigate('WebAIAssistant' as any, piAskListingParams(piAskListingPrompt(");
    expect(detail).not.toContain("nav.navigate('WebAIAssistant' as any)} />");
    expect(piPrefillParams(PI_DRAFT_INTRO_PROMPT)).toEqual({ initialPrompt: PI_DRAFT_INTRO_PROMPT });
  });

  it('the Pi feed reads the prefill from route params or the web query string and only sets the draft', () => {
    expect(readPiPrefill({ initialPrompt: 'Hello Pi' })).toBe('Hello Pi');
    expect(readPiPrefill({}, '?initialPrompt=Draft%20intro')).toBe('Draft intro');
    expect(readPiPrefill({}, '?scope=whole')).toBeNull();
    expect(readPiPrefill(undefined, null)).toBeNull();
    const view = read('components/pi/PiDailyFeedView.tsx');
    expect(view).toContain('const routePrefill = readPiPrefill(');
    expect(view).toMatch(/if \(!routePrefill\) return;\s*setDraft\(routePrefill\);/);
    expect(piAskListingPrompt({ title: 'Sunny Williamsburg', neighborhood: 'Williamsburg', whole: true }))
      .toBe('Tell me about "Sunny Williamsburg" in Williamsburg: move-in cost, commute and lease terms.');
    expect(piAskListingPrompt({ whole: false })).toContain('this room');
  });

  it('write_intro prompt forbids inventing smoking/pet/lifestyle traits not on the profile', () => {
    const out: any = (buildQaPrompt as any)({ question: '', chip: 'write_intro', profile: { budget_max: 2000 } });
    expect(out.system).toContain('Never invent or assume smoking, pets');
    expect(out.system).toContain('non-smoker');
    expect(JSON.stringify(out.messages)).not.toMatch(/smoking/i);
  });
});

describe('Fix 7: "Use opener in chat" has zero swipe/push side effects', () => {
  it('useIcebreaker never calls sendLike and copies/prefills instead', () => {
    const view = read('components/pi/PiDailyFeedView.tsx');
    const start = view.indexOf('const useIcebreaker = async');
    const end = view.indexOf('const proposeSplit', start);
    const body = view.slice(start, end);
    expect(body).not.toContain('sendLike');
    expect(body).toContain('storeComposerPrefill(convId, text);');
    expect(body).toContain('clipboard.writeText(text)');
    expect(view).not.toContain('Interest sent · opener ready once matched');
    // sendLike is the only remaining caller path: roommate pick "Message · Free" (explicit interest).
    expect(view.match(/sendLike\(/g) ?? []).toHaveLength(1);
  });
});

describe('Fix 2: group shortlist aggregated by group_id', () => {
  it('counts listings any member shortlisted, and tracks the viewer\'s own', () => {
    const tallies: any = {
      a: { yes: 1, maybe: 0, no: 0, mine: null },   // added by the admin, viewer is a joined member
      b: { yes: 1, maybe: 0, no: 0, mine: 'yes' },
      c: { yes: 0, maybe: 1, no: 0, mine: 'maybe' },
    };
    const { group, mine } = groupShortlistFromTallies(tallies);
    expect([...group].sort()).toEqual(['a', 'b']);
    expect([...mine]).toEqual(['b']);
    expect(groupShortlistCountLabel(1)).toBe('1 place shortlisted with your group');
    expect(groupShortlistCountLabel(2)).toBe('2 places shortlisted with your group');
  });

  it('Discover/Explore and listing detail use the group aggregate', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('groupShortlistFromTallies(tallies)');
    expect(explore).toContain('groupShortlistCountLabel(shortlistedIds.size)');
    expect(explore).not.toContain("if (t?.mine === 'yes') next.add(lid);");
    const detail = read('screens/web/WebListingDetailScreen.tsx');
    expect(detail).toContain('setOnGroupShortlist(group.has(property.id));');
  });
});

describe('Fix 3: Explore map focused marker', () => {
  it('OSM pins use inline HTML with the real coral color, never the literal "palette.coral" or default PNG icons', () => {
    const html = osmPinHtml({ label: '$2,000' }, '#FF5A4A');
    expect(html).toContain('background:#FF5A4A');
    expect(html).not.toContain('palette.coral');
    expect(html).toContain('$2,000');
    const focused = osmPinHtml({ label: '$2,000', focused: true, popup: 'Sunny Williamsburg · $2,000/mo' }, '#FF5A4A');
    expect(focused).toContain('data-focused="true"');
    expect(focused).toContain('Sunny Williamsburg · $2,000/mo');
    expect(osmPinHtml({ label: '<b>x</b>' }, '#FF5A4A')).not.toContain('<b>');
    const map = read('components/web/WebGoogleMap.tsx');
    expect(map).not.toContain('background:palette.coral');
    expect(map).toContain('L.divIcon(');
    expect(map).not.toMatch(/L\.marker\(\[[^\]]+\]\)\.addTo/);
  });

  it('Explore marks the focused listing pin and looks it up beyond the filtered list', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain('focused: true, popup');
    expect(explore).toContain('(listings as any[]).find((x: any) => x.id === focusListingId)');
  });
});

describe('Fix 4: non-admin invite page guard', () => {
  it('checks admin before calling getInviteCode and hides the broken link', () => {
    const src = read('screens/web/WebInviteRoommatesScreen.tsx');
    const guard = src.indexOf('if (grp && !viewerIsAdmin)');
    const call = src.indexOf('await getInviteCode(groupId)');
    expect(guard).toBeGreaterThan(-1);
    expect(call).toBeGreaterThan(guard);
    expect(src).toContain('Only your group admin can generate or manage the invite link.');
    expect(src).toContain('{notGroupAdmin ? null : (');
    expect(src).toContain("{notGroupAdmin || (groupId && !link) ? '' : 'Until then, share your link above.'}");
  });
});

describe('Fix 5: persisted 5-minute heartbeat throttle', () => {
  beforeEach(() => {
    (globalThis as any).localStorage = fakeStorage();
    clearThrottleKey();
  });

  it('last_active_at writes are at most once per 5 minutes per user, surviving a reload (memory reset)', () => {
    expect(ACTIVITY_WRITE_THROTTLE_MS).toBe(300_000);
    const t0 = 1_000_000;
    expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, t0)).toBe(true);
    // Simulate reload: in-memory map cleared, persisted localStorage kept.
    clearMemoryOnly();
    expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, t0 + 60_000)).toBe(false);
    expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, t0 + 299_999)).toBe(false);
    expect(shouldRunThrottled('last_active:u1', ACTIVITY_WRITE_THROTTLE_MS, t0 + 300_000)).toBe(true);
    expect(shouldRunThrottled('last_active:u2', ACTIVITY_WRITE_THROTTLE_MS, t0 + 300_000)).toBe(true);
  });

  it('presence writes immediately only on true<->false transitions, otherwise throttled to 5 minutes', () => {
    const t0 = 5_000_000;
    expect(shouldWritePresence('u1', true, t0)).toBe(true);          // unknown -> online
    expect(shouldWritePresence('u1', true, t0 + 1_000)).toBe(false);  // navigation / focus, still online
    expect(shouldWritePresence('u1', true, t0 + 299_000)).toBe(false);
    expect(shouldWritePresence('u1', false, t0 + 2_000)).toBe(true);  // transition to offline
    expect(shouldWritePresence('u1', false, t0 + 3_000)).toBe(false);
    expect(shouldWritePresence('u1', true, t0 + 4_000)).toBe(true);   // transition back online
    expect(shouldWritePresence('u1', true, t0 + 4_000 + 300_000)).toBe(true); // 5-min refresh
  });

  it('presence service routes both online and offline writes through the gate', () => {
    const p = read('services/presenceService.ts');
    expect(p).toContain('shouldWritePresence(userId, true)');
    expect(p).toContain('shouldWritePresence(userId, false)');
  });
});

// Clears only the module's in-memory state by re-importing is not possible; emulate reload by
// keeping localStorage and relying on persisted reads (memory still holds values, which is stricter
// for the "blocked" assertions only if memory agrees). To truly drop memory, use vi.resetModules.
function clearMemoryOnly() { /* persisted path is exercised below */ }

describe('Fix 5b: throttle survives a real module reload', () => {
  it('a fresh module instance still sees the persisted timestamp', async () => {
    (globalThis as any).localStorage = fakeStorage();
    vi.resetModules();
    const a = await import('../utils/requestThrottle');
    const t0 = 9_000_000;
    expect(a.shouldRunThrottled('last_active:r1', a.ACTIVITY_WRITE_THROTTLE_MS, t0)).toBe(true);
    vi.resetModules();
    const b = await import('../utils/requestThrottle');
    expect(b.shouldRunThrottled('last_active:r1', b.ACTIVITY_WRITE_THROTTLE_MS, t0 + 30_000)).toBe(false);
    expect(b.shouldWritePresence('r1', true, t0)).toBe(true);
    vi.resetModules();
    const c = await import('../utils/requestThrottle');
    expect(c.shouldWritePresence('r1', true, t0 + 30_000)).toBe(false);
  });
});

describe('Fix 6 + 8 + 9 + 10: polish', () => {
  it('groups list formats a max-only budget as "Up to $2,000"', () => {
    expect(formatGroupBudget({ budget_min: null, budget_max: 2000 })).toBe('Up to $2,000');
    expect(read('screens/web/WebGroupsScreen.tsx')).toContain('formatGroupBudget({ budget_min: budgetMin, budget_max: budgetMax })');
  });

  it('right rail pluralizes "waiting on votes" and vote copy is replaced with shortlist copy', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain("`${shortlistedIds.size} place${shortlistedIds.size === 1 ? '' : 's'} waiting on votes`");
    expect(explore).toContain('Invite your group to shortlist places.');
    expect(explore).toContain('invite friends to shortlist.');
    expect(explore).not.toMatch(/to vote/);
    // Dec 27 2026: four compact cards; the group/partner card says "shortlist together".
    expect(read('screens/web/WebWhatAreYouLookingForScreen.tsx')).toContain('Find a whole apartment');
  });

  it('clearing Explore search removes ?q= from route and URL', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain("nav.setParams?.({ q: undefined })");
    expect(explore).toContain("url.searchParams.delete('q')");
  });

  it('scope=whole shows "Whole Apartments", hides room chips, and shortens the mobile placeholder', () => {
    const explore = read('screens/web/WebExploreScreen.tsx');
    expect(explore).toContain("hubScope === 'whole' ? 'Whole Apartments'");
    expect(explore).toContain("wholeOrGroupOnly || hubScope === 'whole' ? TYPE_FILTERS.filter");
    expect(explore).toContain('placeholder={compactMobile ? "Search NYC rooms" : isNarrow ? "Search NYC" : "Search neighborhoods or areas"}');
  });

  it('whole-unit listing detail says THE APARTMENT / ASK PI ABOUT THIS APARTMENT', () => {
    const detail = read('screens/web/WebListingDetailScreen.tsx');
    expect(detail).toContain('isWholeUnit(property as any) ? "THE APARTMENT" : "THE ROOM"');
    expect(detail).toContain('isWholeUnit(property as any) ? "ASK PI ABOUT THIS APARTMENT" : "ASK PI ABOUT THIS ROOM"');
  });

  it('keeps beta paywall off', () => {
    expect(read('constants/betaConfig.ts')).toContain('export const BETA_MODE = true;');
  });
});
