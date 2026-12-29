import { getLegalPathAliases } from '../utils/legalRoutes';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { resolveRedirectTarget } from '../utils/pendingRedirect';
import { withTimeout } from '../utils/asyncHelpers';
import {
  ACCOUNT_DELETED_NOTICE_KEY,
  clearAccountDeletedNotice,
  consumeAccountDeletedNotice,
  peekAccountDeletedNotice,
  storeAccountDeletedNotice,
} from '../utils/postDeleteNotice';
import { resetUrlAfterCrossTabSignOut, type CrossTabNavLike, type CrossTabWindowLike } from '../utils/crossTabSignOutUrl';
import { notifySidebarUnread, subscribeSidebarUnread } from '../utils/sidebarRefresh';
import {
  applyUnreadToSidebarCache,
  decrementSidebarUnreadCache,
  peekHostWeekCache,
  peekRenterWeekCache,
  rememberHostWeek,
  rememberRenterWeek,
} from '../services/sidebarService';
import { extendRepersistGuard, forceLocalSignOut } from '../utils/authSignOut';

const read = (p: string) => fs.readFileSync(path.resolve(__dirname, '..', p), 'utf8');

function makeStore(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    m,
    get length() { return m.size; },
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
  };
}

describe('Pass 13 Round 2 Bug #1: bare /group/:id maps to WebGroupInfo', () => {
  it('rewrites /group/:id (with/without trailing slash and query) to /group/:id/info in App.tsx', () => {
    const app = read('App.tsx');
    expect(app).toContain("const groupMatch = rawPathname.match(/^\\/group\\/([^/]+)\\/?$/i);");
    expect(app).toContain("normalized = '/group/' + groupMatch[1] + '/info' + query;");
    // Round 1 aliases preserved
    // Aliases now come from utils/legalRoutes (single source), spread into App.tsx.
    expect(app).toContain('...getLegalPathAliases(Platform.OS)');
    expect(getLegalPathAliases('web')['/privacy-policy']).toBe('/privacy');
    expect(getLegalPathAliases('web')['/terms-of-service']).toBe('/terms');
  });

  it('resolves bare /group/:id pending redirects to WebGroupInfo with both id and groupId params', () => {
    expect(resolveRedirectTarget('/group/91079282-6f3a-421f-a773-176f8e38fb36')).toEqual({
      screen: 'WebGroupInfo',
      params: { id: '91079282-6f3a-421f-a773-176f8e38fb36', groupId: '91079282-6f3a-421f-a773-176f8e38fb36' },
    });
    expect(resolveRedirectTarget('/group/abc/')).toEqual({
      screen: 'WebGroupInfo',
      params: { id: 'abc', groupId: 'abc' },
    });
    expect(resolveRedirectTarget('/group/abc/info')).toEqual({
      screen: 'WebGroupInfo',
      params: { id: 'abc' },
    });
  });
});

describe('Pass 13 Round 2 Bug #2: /messages cancellable per-source timeouts + dedupe + stale-request guard', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('withTimeout clears its timer when the promise settles before timeout', async () => {
    vi.useFakeTimers();
    const clearSpy = vi.spyOn(globalThis, 'clearTimeout');
    const result = await withTimeout(Promise.resolve('ok'), 15000, 'Loading conversations');
    expect(result).toBe('ok');
    expect(clearSpy).toHaveBeenCalled();
  });

  it('withTimeout rejects with a clear timeout message if a promise hangs', async () => {
    vi.useFakeTimers();
    const p = withTimeout(new Promise(() => { /* hang */ }), 1000, 'Loading conversations');
    vi.advanceTimersByTime(1000);
    await expect(p).rejects.toThrow('Loading conversations timed out after 1000ms');
  });

  it('WebMessagesScreen removes the leaked 10s Promise.race and guards stale requests', () => {
    const src = read('screens/web/WebMessagesScreen.tsx');
    expect(src).not.toContain("new Error('Request timed out')");
    expect(src).toContain('const convReqRef = useRef(0);');
    expect(src).toContain('const isStale = () => !mountedRef.current || reqId !== convReqRef.current;');
    expect(src).toContain("withTimeout(getConversations(user.id), 15000, 'Loading conversations')");
    expect(src).toContain("withTimeout(getGroupConversations(user.id), 12000, 'Group conversations').catch(");
    expect(src).toContain("withTimeout(getHostConversations(user.id), 12000, 'Host conversations').catch(");
  });

  it('messageService deduplicates concurrent inbox reads and caps unbounded message queries', () => {
    const src = read('services/messageService.ts');
    expect(src).toContain('dedupeInflight(inflightDirect, userId');
    expect(src).toContain('dedupeInflight(inflightHost, hostId');
    expect(src).toContain('dedupeInflight(inflightGroups, userId');
    expect(src).toContain('if (matchesError) throw matchesError;');
    expect(src).toContain('.limit(1000)');
  });
});

describe('Pass 13 Round 2 Bug #3 & #9: host/renter sidebar unread accuracy, realtime & instant clear', () => {
  it('legacyUnread checks error and includes read IS NULL to match markMessagesAsRead', () => {
    const src = read('services/renterEliteService.ts');
    expect(src).toContain(".or('read.eq.false,read.is.null')");
    expect(src).toContain('if (error) throw error;');
  });

  it('sidebar cache helpers and unread pub/sub update both host and renter immediately', () => {
    const uid = 'u-sidebar-test-1224';
    rememberHostWeek(uid, { activeListings: 1, listingLimit: 5, newApplications: 0, unreadMessages: 2, listingViews: 10, viewsDays: 7 });
    rememberRenterWeek(uid, { newMatches: 1, likedYou: 0, unreadMessages: 2, hostReplies: 0 });
    expect(decrementSidebarUnreadCache(uid, 1)).toBe(1);
    expect(peekHostWeekCache(uid)?.unreadMessages).toBe(1);
    expect(peekRenterWeekCache(uid)?.unreadMessages).toBe(1);
    applyUnreadToSidebarCache(uid, 0);
    expect(peekHostWeekCache(uid)?.unreadMessages).toBe(0);
    expect(peekRenterWeekCache(uid)?.unreadMessages).toBe(0);

    const seen: Array<[string, number]> = [];
    const unsub = subscribeSidebarUnread((id, count) => seen.push([id, count]));
    notifySidebarUnread(uid, 0);
    notifySidebarUnread(uid, -3);
    unsub();
    expect(seen).toEqual([[uid, 0], [uid, 0]]);
  });

  it('SidebarPanel resolves host/renter unread independently, listens for instant updates & tab focus', () => {
    const sb = read('components/web/SidebarPanel.tsx');
    expect(sb).toContain('loadHostUnread(user.id)');
    expect(sb).toContain('subscribeSidebarUnread(');
    expect(sb).toContain("window.addEventListener('focus', onFocus)");
    const nc = read('contexts/NotificationContext.tsx');
    expect(nc).toContain("table: 'messages'");
    expect(nc).toContain("table: 'group_messages'");
    expect(nc).toContain('notifySidebarRefresh()');
    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain('syncSidebarUnreadFromRows(next)');
    expect(wm).toContain('notifySidebarUnread(user.id, total)');
  });
});

describe('Pass 13 Round 2 Bug #4: live group invite card refreshes member count on focus/visibility', () => {
  it('WebGroupInviteCard includes cardRefreshTick in getGroupCard effect deps', () => {
    const src = read('screens/web/_groupInvite.tsx');
    expect(src).toContain('cardRefreshTick');
    expect(src).toContain("window.addEventListener('focus', bump)");
    expect(src).toContain('[groupId, viewerId, isInvitee, status, cardRefreshTick]');
  });
});

describe('Pass 13 Round 2 Bug #5: post-delete stays on /login + manual sign-out escapes Members only', () => {
  const g = globalThis as any;
  let saved: Record<string, any> = {};

  beforeEach(() => {
    saved = { window: g.window, localStorage: g.localStorage, sessionStorage: g.sessionStorage, fetch: g.fetch, url: process.env.EXPO_PUBLIC_SUPABASE_URL };
    const ls = makeStore();
    const ss = makeStore();
    g.localStorage = ls;
    g.sessionStorage = ss;
    g.window = { localStorage: ls, sessionStorage: ss, location: { pathname: '/login', search: '', hash: '' }, history: { replaceState: vi.fn() } };
    process.env.EXPO_PUBLIC_SUPABASE_URL = 'https://example.supabase.co';
    clearAccountDeletedNotice();
  });

  afterEach(() => {
    for (const k of ['window', 'localStorage', 'sessionStorage', 'fetch']) {
      if (saved[k] === undefined) delete g[k]; else g[k] = saved[k];
    }
    if (saved.url === undefined) delete process.env.EXPO_PUBLIC_SUPABASE_URL; else process.env.EXPO_PUBLIC_SUPABASE_URL = saved.url;
    vi.restoreAllMocks();
  });

  it('peekAccountDeletedNotice does not consume the banner; clearAccountDeletedNotice removes it', () => {
    const msg = storeAccountDeletedNotice(new Date('2026-12-24T20:00:00Z'));
    expect(peekAccountDeletedNotice()).toBe(msg);
    expect(peekAccountDeletedNotice()).toBe(msg);
    expect(consumeAccountDeletedNotice()).toBe(msg);
    expect(peekAccountDeletedNotice()).toBeNull();
    storeAccountDeletedNotice(new Date('2026-12-24T20:00:00Z'));
    expect(peekAccountDeletedNotice()).not.toBeNull();
    clearAccountDeletedNotice();
    expect(peekAccountDeletedNotice()).toBeNull();
    expect(ACCOUNT_DELETED_NOTICE_KEY).toBe('rhome.account_deleted_notice');
  });

  it('forceLocalSignOut sends keepalive remote revoke and extendRepersistGuard blocks stale re-writes', async () => {
    const key = 'sb-example-auth-token';
    const tok = ['eyJhbGciOiJIUzI1NiJ9', Buffer.from(JSON.stringify({ sub: 'u1', exp: 9999999999 })).toString('base64url'), 'sig'].join('.');
    g.localStorage.setItem(key, JSON.stringify({ access_token: tok, user: { id: 'u1' } }));
    const fetchMock = vi.fn(async () => ({ ok: true, status: 204 }));
    g.fetch = fetchMock;
    const auth = { signOut: vi.fn(async () => ({ error: null })) };
    await forceLocalSignOut(auth, { supabaseUrl: 'https://example.supabase.co' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((fetchMock.mock.calls[0] as any)[1]?.keepalive).toBe(true);
    expect(g.localStorage.getItem(key)).toBeNull();

    // Extended guard prevents an in-flight refresh from re-persisting before reload completes.
    extendRepersistGuard('https://example.supabase.co', 5000);
    g.localStorage.setItem(key, JSON.stringify({ access_token: tok, user: { id: 'u1' } }));
    expect(g.localStorage.getItem(key)).toBeNull();
  });

  it('resetUrlAfterCrossTabSignOut supports explicit targetRoute/targetPath for manual sign-out to /login', () => {
    const navCalls: any[] = [];
    const queue: Array<() => void> = [];
    let current = 'WebPrivacySecurity';
    const nav: CrossTabNavLike = {
      isReady: () => true,
      getRootState: () => ({ routeNames: ['WebHome', 'Login', 'WebPrivacySecurity'] }),
      getCurrentRoute: () => ({ name: current }),
      reset: (s) => { navCalls.push(s); current = s.routes[0].name; },
    };
    const win: CrossTabWindowLike = {
      location: { pathname: '/settings/privacy-security', search: '', hash: '' },
      history: {
        replaceState: (_d, _u, url) => { win.location.pathname = url; },
      },
    };
    resetUrlAfterCrossTabSignOut(nav, win, {
      targetRoute: 'Login',
      targetPath: '/login',
      settleMs: 100,
      intervalMs: 50,
      schedule: (fn) => { queue.push(fn); },
    });
    while (queue.length) queue.shift()!();
    expect(navCalls).toEqual([{ index: 0, routes: [{ name: 'Login' }] }]);
    expect(win.location.pathname).toBe('/login');
  });

  it('AuthContext guards loadUser when deleted notice exists and keeps endSignOut after setUser(null)', () => {
    const auth = read('contexts/AuthContext.tsx');
    expect(auth).toContain("if (Platform.OS === 'web' && peekAccountDeletedNotice())");
    expect(auth).toContain('clearAccountDeletedNotice();');
    expect(auth).toContain('extendRepersistGuard(undefined, 15000);');
    const delBlock = auth.slice(auth.indexOf('const softDeleteAccount'), auth.indexOf('const recoverDeletedAccount'));
    expect(delBlock.indexOf('setUser(null)')).toBeLessThan(delBlock.indexOf('} finally {\n      endSignOut();'));
    expect(read('hooks/useModeActions.ts')).toContain("targetRoute: 'Login'");
    expect(read('hooks/useModeActions.ts')).toContain("targetPath: '/login'");
  });
});

describe('Pass 13 Round 2 Bug #6, #7, #8: canonical match %, /my-interests alias + matched received cards, header truncation', () => {
  it('App.tsx aliases /my-interests to /profile/interests', () => {
    expect(read('App.tsx')).toContain("'/my-interests': '/profile/interests'");
  });

  it('WebMyInterestsScreen uses canonical matches.compatibility_score and keeps matched received cards visible', () => {
    const src = read('screens/web/WebMyInterestsScreen.tsx');
    expect(src).toContain(".select('id, user_id_1, user_id_2, compatibility_score')");
    expect(src).toContain('matchScoreByUser.get(oid)');
    expect(src).toContain("status: isMatched ? 'matched' : (c.status || 'pending')");
    expect(src).toContain('label="Open chat"');
    // Actionable buttons remain only for unmatched pending cards
    expect(src).toContain('label="Match back"');
  });

  it('WebMessagesScreen and WebChatScreen truncate long Listing headers without overlapping View profile', () => {
    const wm = read('screens/web/WebMessagesScreen.tsx');
    expect(wm).toContain("flex: 1, minWidth: 0, marginRight: isNarrow ? 2 : 10");
    expect(wm).toContain('testID="messages-listing-link"');
    expect(wm).toContain('numberOfLines={1} ellipsizeMode="tail"');
    expect(wm).toContain("flexDirection: 'row', gap: isNarrow ? 2 : 10, alignItems: 'center', flexShrink: 0 }}>\n                {isNarrow ? <AIFloatingButton");
    expect(wm).toContain("{activeConv.isGroup && activeConv.groupId ? (\n                  <Pressable");

    const wc = read('screens/web/WebChatScreen.tsx');
    expect(wc).toContain("flex: 1, minWidth: 0, marginRight: 8");
    expect(wc).toContain('testID="chat-listing-link"');
    expect(wc).toContain('numberOfLines={1} ellipsizeMode="tail"');
    expect(wc).toContain("flexDirection: 'row', alignItems: 'center', gap: isNarrow ? 2 : 8, flexShrink: 0");
  });
});
