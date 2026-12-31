import { describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import ts from 'typescript';
import { getProfileGateStatus } from '../utils/profileGate';
import { evaluateProfileGate, type GatedAction } from '../utils/webMatchingPrompts';
import { RENTER_PLAN_LIMITS } from '../constants/renterPlanLimits';
import { BETA_MODE } from '../constants/betaConfig';
import { keyboardSwipeAction } from '../utils/roommateSwipe';

const read = (f: string) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const low = (role = 'renter', over: Record<string, any> = {}) => ({
  id: 'viewer', role, emailVerified: true, photos: [], profileData: { preferences: {} }, ...over,
});
const card = { id: 'other', name: 'Other', match: 0, matchKnown: false };

// Run the actual screen handlers with mocked services, without rendering the whole app.
const parsed = new Map<string, ts.SourceFile>();
function extract(file: string, find: (node: ts.Node, sf: ts.SourceFile) => ts.Node | undefined, ctx: Record<string, any>): any {
  let sf = parsed.get(file);
  if (!sf) {
    sf = ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    parsed.set(file, sf);
  }
  let found: ts.Node | undefined;
  const visit = (n: ts.Node) => {
    if (!found) found = find(n, sf);
    if (!found) ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!found) throw new Error('Handler not found in ' + file);
  const code = ts.transpileModule('globalThis.result = (' + found.getText(sf) + ');', {
    compilerOptions: { target: ts.ScriptTarget.ES2020, jsx: ts.JsxEmit.Preserve },
  }).outputText;
  const context: any = { Set, ...ctx };
  context.useCallback = (fn: any) => fn;
  vm.runInNewContext(code, context);
  return context.result;
}
const variable = (file: string, name: string, ctx: Record<string, any>) =>
  extract(file, (n) => ts.isVariableDeclaration(n) && n.name.getText() === name ? n.initializer : undefined, ctx);
const attribute = (file: string, tag: string, name: string, ctx: Record<string, any>) =>
  extract(file, (n) => {
    if (ts.isJsxSelfClosingElement(n) && n.tagName.getText() === tag) {
      for (const p of n.attributes.properties) {
        if (ts.isJsxAttribute(p) && p.name.getText() === name && p.initializer && ts.isJsxExpression(p.initializer)) {
          return p.initializer.expression;
        }
      }
    }
    return undefined;
  }, ctx);

function setup(user: any = low()) {
  const modals: any[] = [];
  const ctx: Record<string, any> = {
    user, me: user, busy: false, setBusy: vi.fn(), userId: card.id, breakdown: null, sentAction: null, breakdownToScoreMap: () => undefined,
    currentProfile: card, isAnimatingSwipe: { value: false },
    gateStatus: getProfileGateStatus(user),
    setGateModal: (m: any) => { if (m) modals.push(m); },
    guardProfileGate: (action: GatedAction) => {
      const d = evaluateProfileGate(user, action);
      if (d.blocked) modals.push(d);
      return !d.blocked;
    },
    checkVerificationGate: (u: any) => ({ allowed: !!u?.emailVerified }),
    confirm: vi.fn(async () => false),
    recordQuickMatchSwipe: vi.fn(), persistPiSwipeSignal: vi.fn(),
    sendLike: vi.fn(async () => ({})), sendPass: vi.fn(async () => ({})),
    hide: vi.fn(), setHiddenIds: vi.fn(), setLikedIds: vi.fn(), likedIds: new Set(),
    setLastSwipe: vi.fn(), setSentAction: vi.fn(), notify: vi.fn(), notifySidebarRefresh: vi.fn(),
    markDone: vi.fn(), setSuperTarget: vi.fn(), setSuperComposerOpen: vi.fn(),
    swipingOutId: { current: null },
    Haptics: { impactAsync: vi.fn(), ImpactFeedbackStyle: { Medium: 'medium' } },
    setLastSwipedProfile: vi.fn(), nativeLastSwipedRef: { current: null },
    setNativePassedIds: vi.fn(), setNativeLikedIds: vi.fn(),
    translateX: {}, translateY: {}, rotation: {}, cardOpacity: {}, SCREEN_WIDTH: 390,
    withTiming: vi.fn(), runOnJS: (f: any) => f, advanceCard: vi.fn(), processSwipeAsync: vi.fn(),
    canSuperLike: vi.fn(() => ({ canSuperLike: true })), useSuperLike: vi.fn(), showAlert: vi.fn(),
  };
  return { ctx, modals };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('swiping without a profile-completeness requirement', () => {
  it.each(['renter', 'host', 'agent'])('allows %s users at every completion level', (role) => {
    for (const over of [{}, { profilePicture: 'p' }, { profilePicture: 'p', profileData: { city: 'New York' } },
      { profilePicture: 'p', profileData: { city: 'New York', bio: 'A bio that is long enough to count.' } }]) {
      const u = low(role, over);
      const status = getProfileGateStatus(u as any);
      expect(status.canSwipe).toBe(true);
      expect(evaluateProfileGate(u, 'swipe').blocked).toBe(false);
    }
  });

  it('keeps the signed-out profile status and all other profile gates unchanged', () => {
    expect(getProfileGateStatus(null).canSwipe).toBe(false);
    expect(getProfileGateStatus(low() as any)).toMatchObject({
      tier: 'bronze', canSave: false, canMessage: false, canJoinGroups: false,
      canSuperLike: false, canColdMessage: false, canAutoMatch: false, canBoost: false,
    });
    expect(evaluateProfileGate(low(), 'save_listing')).toMatchObject({ blocked: true, requiredTier: 'silver' });
    expect(evaluateProfileGate(low(), 'super_interest')).toMatchObject({ blocked: true, requiredTier: 'gold' });
  });

  it.each(['like', 'nope'] as const)('native %s works for a low-completion user', async (action) => {
    const { ctx, modals } = setup();
    await variable('screens/renter/RoommatesScreen.tsx', 'handleSwipeAction', ctx)(action);
    expect(ctx.processSwipeAsync).toHaveBeenCalledWith(action, card.id, 'viewer');
    expect(modals).toEqual([]);
  });

  it('native still requires sign-in and email verification and keeps the Super gate', async () => {
    const out = setup(null);
    await variable('screens/renter/RoommatesScreen.tsx', 'handleSwipeAction', out.ctx)('like');
    expect(out.ctx.processSwipeAsync).not.toHaveBeenCalled();

    const unverified = setup(low('renter', { emailVerified: false }));
    await variable('screens/renter/RoommatesScreen.tsx', 'handleSwipeAction', unverified.ctx)('like');
    expect(unverified.ctx.confirm).toHaveBeenCalled();
    expect(unverified.ctx.processSwipeAsync).not.toHaveBeenCalled();

    const sup = setup();
    await variable('screens/renter/RoommatesScreen.tsx', 'handleSwipeAction', sup.ctx)('superlike');
    expect(sup.ctx.processSwipeAsync).not.toHaveBeenCalled();
    expect(sup.modals).toEqual([{ visible: true, feature: 'Super messages', requiredTier: 'gold' }]);
  });

  it.each([['onPass', 'sendPass'], ['onLike', 'sendLike']])('web list %s works for a low-completion user', async (handler, service) => {
    const { ctx, modals } = setup();
    await variable('screens/web/WebRoommatesScreen.tsx', handler, ctx)(card);
    expect(ctx[service]).toHaveBeenCalledTimes(1);
    expect(modals).toEqual([]);

    const out = setup(null);
    await variable('screens/web/WebRoommatesScreen.tsx', handler, out.ctx)(card);
    expect(out.ctx[service]).not.toHaveBeenCalled();
  });

  it.each([['ArrowLeft', 'sendPass'], ['ArrowRight', 'sendLike']])('web deck keyboard %s works for a low-completion user', async (key, service) => {
    const { ctx, modals } = setup();
    const web = 'screens/web/WebRoommatesScreen.tsx';
    const deck = 'components/RoommateSwipeDeck.tsx';
    ctx.onPass = variable(web, 'onPass', ctx);
    ctx.onLike = variable(web, 'onLike', ctx);
    const deckCtx: Record<string, any> = {
      onPass: attribute(web, 'RoommateSwipeDeck', 'onPass', ctx),
      onConnect: attribute(web, 'RoommateSwipeDeck', 'onConnect', ctx),
      activeRef: { current: card }, blockedRef: { current: false }, flying: { current: false }, springBack: vi.fn(),
      dx: { setValue: vi.fn() }, setTimeout: vi.fn(), FLY_MS: 200, Easing: { out: () => null, cubic: null },
      Animated: { timing: () => ({ start: (done: () => void) => done() }) },
    };
    deckCtx.commitRef = { current: variable(deck, 'commit', deckCtx) };
    Object.assign(deckCtx, { keyboardSwipeAction });
    const keyHandler = variable(deck, 'onKey', deckCtx);
    keyHandler({ key, target: { tagName: 'BODY', getAttribute: () => null }, preventDefault: vi.fn() });
    await flush();
    expect(ctx.markDone).toHaveBeenCalledWith(card.id);
    expect(ctx[service]).toHaveBeenCalledTimes(1);
    expect(modals).toEqual([]);
  });

  it.each([['onPass', 'sendPass'], ['onConnect', 'sendLike']])('web deck drag and button %s works directly', async (name, service) => {
    const { ctx, modals } = setup();
    const web = 'screens/web/WebRoommatesScreen.tsx';
    ctx.onPass = variable(web, 'onPass', ctx);
    ctx.onLike = variable(web, 'onLike', ctx);
    attribute(web, 'RoommateSwipeDeck', name, ctx)(card);
    await flush();
    expect(ctx[service]).toHaveBeenCalledTimes(1);
    expect(modals).toEqual([]);
  });

  it('web profile detail allows liking and still gates Super messages', async () => {
    const { ctx, modals } = setup();
    const f = 'screens/web/WebRoommateDetailScreen.tsx';
    await variable(f, 'onLike', ctx)();
    expect(ctx.sendLike).toHaveBeenCalledTimes(1);
    expect(modals).toEqual([]);
    variable(f, 'onSuper', ctx)();
    variable('screens/web/WebRoommatesScreen.tsx', 'onSuperLike', ctx)(card);
    expect(modals.map((m) => m.feature)).toEqual(['Super messages', 'Super messages']);
    expect(ctx.setSuperTarget).not.toHaveBeenCalled();
    expect(ctx.setSuperComposerOpen).not.toHaveBeenCalled();
  });

  it('host decks do not apply a profile-completeness gate', async () => {
    const { ctx, modals } = setup(low('host'));
    Object.assign(ctx, {
      flushPendingUndo: vi.fn(), setProfileCard: vi.fn(), setDismissedIds: vi.fn(),
      recordSwipeAction: vi.fn(async () => null), selectedListing: null,
    });
    Object.assign(ctx, {
      allListings: false, fitsFor: () => [], listings: [], listingAudience: {},
      undoBusyRef: { current: false }, setRestoredId: vi.fn(), rememberAction: vi.fn(),
      enqueueSwipe: (fn: () => any) => Promise.resolve(fn()),
    });
    ctx.listingFor = variable('components/host/HostRoommatesDeckD3.tsx', 'listingFor', ctx);
    variable('components/host/HostRoommatesDeckD3.tsx', 'handlePass', ctx)(card);
    expect(ctx.recordSwipeAction).toHaveBeenCalled();
    expect(modals).toEqual([]);
    for (const f of ['components/host/HostRoommatesDeckD3.tsx', 'components/host/HostGroupsDeckD3.tsx', 'screens/web/WebGroupSwipeScreen.tsx']) {
      expect(read(f)).not.toMatch(/profileGate|evaluateProfileGate|useWebProfileGate/);
    }
  });

  it('preserves plan limits and beta mode', () => {
    expect(RENTER_PLAN_LIMITS.free.dailySwipes).toBe(10);
    expect(BETA_MODE).toBe(true);
  });
});
