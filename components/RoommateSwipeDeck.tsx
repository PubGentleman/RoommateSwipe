import { DeckFit } from './deck/DeckFit';
import { DeckKeyboardHint } from './deck/DeckHeader';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Animated, PanResponder, Easing, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { DeckActionRow } from './deck/SharedDeckCard';
import { DeckHelperLine } from './deck/UnifiedCards';
import { useDeckKeyboard } from './deck/DeckPanels';
import {
  decideSwipeRelease,
  dragSignalLine,
  extractSmartMatchSignals,
  keyboardSwipeAction,
  shouldCaptureHorizontalSwipe,
  stampOpacity,
  swipeDirection,
  swipeRotationDeg,
  pointerVelocity,
  type SwipeDecision,
} from '../utils/roommateSwipe';

const IS_WEB = Platform.OS === 'web';
const FLY_MS = 220;

export interface SwipeDeckItem {
  id: string;
  name: string;
  why?: string[];
  transitWhy?: string;
}

/**
 * Swipe deck wrapper for the EXISTING rich roommate card.
 *
 * The card itself is passed in as `renderCard` and is rendered unchanged; this
 * component only adds gesture handling, directional stamps, the next-card peek,
 * the smart match-signal HUD and (desktop) fallback buttons around it.
 *
 * Built on React Native's Animated + PanResponder (already in the runtime on
 * iOS, Android and react-native-web), so no new native dependency is needed.
 */
export function RoommateSwipeDeck<T extends SwipeDeckItem>({
  cards,
  renderCard,
  onPass,
  onConnect,
  canUndo,
  onUndo,
  onSuperLike,
  superSent,
  hideSuper,
  desktop,
  position,
  total,
  testID = 'roommate-swipe-deck',
  onSave,
  onOpen,
  shortcutsBlocked = false,
  renderProfile,
}: {
  cards: T[];
  renderCard: (card: T) => React.ReactNode;
  onPass: (card: T) => void;
  onConnect: (card: T) => void;
  canUndo?: boolean;
  onUndo?: () => void;
  /** Super message (star): opens the Super message composer. */
  onSuperLike?: (card: T) => void;
  superSent?: boolean;
  hideSuper?: boolean;
  /** Desktop web: show click fallback buttons + enable arrow keys. */
  desktop?: boolean;
  position?: number;
  total?: number;
  testID?: string;
  onSave?: (card: T) => void;
  onOpen?: (card: T) => void;
  shortcutsBlocked?: boolean;
  renderProfile?: () => React.ReactNode;
}) {
  const dx = useRef(new Animated.Value(0)).current;
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const flying = useRef(false);
  const active = cards[0];
  const next = cards[1];
  const activeRef = useRef(active);
  activeRef.current = active;

  const signals = useMemo(() => extractSmartMatchSignals(active, 'roommate', 3), [active]);

  useEffect(() => {
    const id = dx.addListener(({ value }) => setDragX(value));
    return () => dx.removeListener(id);
  }, [dx]);

  // Reset when the active card changes.
  useEffect(() => {
    dx.setValue(0);
    setDragX(0);
    flying.current = false;
  }, [active?.id, dx]);

  const springBack = useCallback(() => {
    Animated.spring(dx, { toValue: 0, useNativeDriver: false, friction: 6, tension: 80 }).start();
    setDragging(false);
  }, [dx]);

  const commit = useCallback((decision: SwipeDecision) => {
    const card = activeRef.current;
    if (!card || flying.current) return;
    if (decision === 'spring') { springBack(); return; }
    flying.current = true;
    dx.setValue(0);
    if (decision === 'connect') onConnect(card); else onPass(card);
    setTimeout(() => { flying.current = false; }, 0);
  }, [dx, onConnect, onPass, springBack]);
  const blockedRef = useRef(shortcutsBlocked);
  blockedRef.current = shortcutsBlocked;
  const commitRef = useRef(commit);
  commitRef.current = commit;
  const springRef = useRef(springBack);
  springRef.current = springBack;

  const samples = useRef<{ x: number; t: number } | null>(null);
  const lastV = useRef(0);

  // Web: a horizontal drag that ends over the photo / profile Pressable must not also fire its click
  // (which would open the profile). Suppress the click that follows a real drag.
  const activeNode = useRef<any>(null);
  const draggedRef = useRef(false);
  useEffect(() => {
    if (!IS_WEB) return;
    const node: HTMLElement | null = activeNode.current;
    if (!node || typeof node.addEventListener !== 'function') return;
    let sx = 0, sy = 0, down = false;
    const onDown = (e: PointerEvent) => { down = true; draggedRef.current = false; sx = e.clientX; sy = e.clientY; };
    const onMove = (e: PointerEvent) => { if (down && shouldCaptureHorizontalSwipe(e.clientX - sx, e.clientY - sy)) draggedRef.current = true; };
    const onUp = () => { down = false; };
    const onClick = (e: MouseEvent) => {
      if (!draggedRef.current) return;
      draggedRef.current = false;
      e.preventDefault();
      e.stopPropagation();
    };
    node.addEventListener('pointerdown', onDown, true);
    node.addEventListener('pointermove', onMove, true);
    node.addEventListener('pointerup', onUp, true);
    node.addEventListener('pointercancel', onUp, true);
    node.addEventListener('click', onClick, true);
    return () => {
      node.removeEventListener('pointerdown', onDown, true);
      node.removeEventListener('pointermove', onMove, true);
      node.removeEventListener('pointerup', onUp, true);
      node.removeEventListener('pointercancel', onUp, true);
      node.removeEventListener('click', onClick, true);
    };
  }, [active?.id]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_e, g) => !flying.current && shouldCaptureHorizontalSwipe(g.dx, g.dy),
      onMoveShouldSetPanResponderCapture: (_e, g) => !flying.current && shouldCaptureHorizontalSwipe(g.dx, g.dy) && Math.abs(g.dx) > 16,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        setDragging(true);
        samples.current = null;
        lastV.current = 0;
      },
      onPanResponderMove: (_e, g) => {
        dx.setValue(g.dx);
        const now = Date.now();
        const prev = samples.current;
        if (prev) lastV.current = pointerVelocity(prev, { x: g.moveX, t: now });
        samples.current = { x: g.moveX, t: now };
      },
      onPanResponderRelease: (_e, g) => {
        setDragging(false);
        const vx = typeof g.vx === 'number' && g.vx !== 0 ? g.vx : lastV.current;
        commitRef.current(decideSwipeRelease({ dx: g.dx, dy: g.dy, vx }));
      },
      onPanResponderTerminate: () => springRef.current(),
    }),
  ).current;

  // Super message: open the Super message composer for the active card.
  const superLike = useCallback(() => {
    const card = activeRef.current;
    if (!card || flying.current || !onSuperLike) return;
    flying.current = true;
    Animated.timing(dx, { toValue: 0, duration: 1, useNativeDriver: false }).start(() => {
      onSuperLike(card);
      flying.current = false;
    });
  }, [dx, onSuperLike]);

  useDeckKeyboard(!!desktop && !!active && !shortcutsBlocked, {
    onUndo: canUndo && onUndo ? onUndo : undefined,
    onSuper: active && onSuperLike && !hideSuper && !superSent ? () => superLike() : undefined,
    onSave: active && onSave ? () => onSave(active) : undefined,
    onOpen: active && onOpen ? () => onOpen(active) : undefined,
  });

  // Desktop keyboard arrows (Left = Pass, Right = Connect), ignored while typing.
  useEffect(() => {
    if (!IS_WEB || !desktop || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as any;
      const action = keyboardSwipeAction(e.key, t ? { tagName: t.tagName, isContentEditable: t.isContentEditable, role: t.getAttribute?.('role') } : null);
      if (!action || !activeRef.current || blockedRef.current) return;
      e.preventDefault();
      commitRef.current(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop]);

  const viewportWidth = useWindowDimensions().width;
  const webDesktop = Platform.OS === 'web' && viewportWidth >= 1024;
  if (!active) {
    return (
      <View style={st.empty} testID={testID + '-empty'}>
        <Feather name="check-circle" size={28} color="#4A4F55" />
        <Text style={st.emptyText}>You've seen everyone in this deck. Try adjusting your filters.</Text>
        {onUndo && canUndo ? (
          <Pressable
            onPress={onUndo}
            accessibilityRole="button"
            accessibilityLabel="Undo last swipe"
            testID="roommate-swipe-undo"
            style={[st.btn, st.btnUndo]}
          >
            <Feather name="rotate-ccw" size={18} color="#111111" />
            <Text style={st.btnText}>Undo last swipe</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  const rotate = dx.interpolate({ inputRange: [-320, 0, 320], outputRange: ['-6deg', '0deg', '6deg'], extrapolate: 'clamp' });
  const dir = swipeDirection(dragX);
  const rightOp = stampOpacity(dragX, 'right');
  const leftOp = stampOpacity(dragX, 'left');
  const peekScale = Math.min(1, 0.95 + Math.min(Math.abs(dragX), 200) / 200 * 0.05);
  const hudLine = dragging || Math.abs(dragX) > 2 ? dragSignalLine(dir, signals) : '';

  const webCursor = IS_WEB ? ({ cursor: dragging ? 'grabbing' : 'grab', userSelect: dragging ? 'none' : 'auto', touchAction: 'pan-y' } as any) : null;

  return (
    <DeckFit style={[st.wrap, webDesktop && { maxWidth: 368, alignSelf: 'center' }]} testID={testID}>
      {dragging && hudLine ? <Text style={st.dragLine} testID="roommate-swipe-drag-signal">{hudLine}</Text> : null}

      <View style={st.stage}>
        <Animated.View
          ref={activeNode}
          {...pan.panHandlers}
          style={[st.activeCard, webCursor, { transform: [{ translateX: dx }, { rotate }] }]}
          testID={'roommate-swipe-active-' + active.id}
        >
          {renderCard(active)}
          <Animated.View pointerEvents="none" style={[st.stamp, st.stampRight, { opacity: rightOp }]} testID="roommate-swipe-stamp-connect">
            <Text style={[st.stampText, { color: '#111111' }]}>LIKE</Text>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[st.stamp, st.stampLeft, { opacity: leftOp }]} testID="roommate-swipe-stamp-pass">
            <Text style={[st.stampText, { color: '#4B5563' }]}>PASS</Text>
          </Animated.View>
        </Animated.View>
      </View>

      <DeckActionRow
        name={active.name}
        firstName={active.name.split(' ')[0]}
        canUndo={!!canUndo && !!onUndo}
        onPass={() => commit('pass')}
        onUndo={() => onUndo?.()}
        onLike={() => commit('connect')}
        onSuper={() => { if (!superSent) superLike(); }}
        superState={onSuperLike && !hideSuper ? (superSent ? 'sent' : 'available') : 'hidden'}
        superDisabled={Boolean(superSent)}
        testIDPrefix="roommate-swipe"
        rowTestID="roommate-swipe-actions"
      />
      <DeckHelperLine />
      <DeckKeyboardHint />
      {renderProfile?.()}
    </DeckFit>
  );
}

const st = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center', paddingTop: 4 },
  hud: { width: '100%', maxWidth: 520, paddingHorizontal: 4, marginBottom: 8, gap: 6 },
  hudHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  hudRank: { fontSize: 14, fontWeight: '700', color: '#111111' },
  hudHint: { fontSize: 14, color: '#4A4F55' },
  hudSignals: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  signalPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#FFF5F4', borderWidth: 1, borderColor: '#FFD9D4', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5, maxWidth: '100%' },
  signalText: { fontSize: 14, fontWeight: '600', color: '#111111', flexShrink: 1 },
  dragLine: { fontSize: 14, fontWeight: '700', color: '#111111' },
  dragRight: { color: '#0F7A3D' },
  dragLeft: { color: '#4B5563' },
  stage: { width: '100%', maxWidth: 520, position: 'relative' },
  nextCard: { position: 'absolute', top: 10, left: 0, right: 0 },
  activeCard: { width: '100%', position: 'relative' },
  stamp: { position: 'absolute', top: 64, paddingHorizontal: 12, paddingVertical: 6, borderWidth: 3, borderRadius: 8, backgroundColor: 'rgba(255,255,255,0.92)' },
  stampRight: { left: 18, backgroundColor: '#FF5A4A', borderColor: '#FF5A4A', transform: [{ rotate: '-12deg' }] },
  stampLeft: { right: 18, borderColor: '#4B5563', transform: [{ rotate: '12deg' }] },
  stampText: { fontSize: 22, fontWeight: '800', letterSpacing: 1 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 8, justifyContent: 'center', alignItems: 'center', flexWrap: 'nowrap' },
  btn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, ...(IS_WEB ? ({ cursor: 'pointer' } as any) : {}) },
  btnUndo: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E8D9A8' },
  btnPass: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E5E7EB' },
    btnSuper: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', minWidth: 44, minHeight: 44 },
  btnConnect: { backgroundColor: '#FF5A4A' },
  actionsMobile: { gap: 22, alignItems: 'flex-start', marginTop: 14 },
  actionCol: { alignItems: 'center', gap: 6, minWidth: 64, ...(IS_WEB ? ({ cursor: 'pointer' } as any) : {}) },
  circle: { alignItems: 'center', justifyContent: 'center', borderRadius: 999 },
  circleUndo: { width: 48, height: 48, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E8D9A8' },
  circlePass: { width: 58, height: 58, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#E5E7EB' },
    circleSuper: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#FF5A4A' },
  circleConnect: { width: 62, height: 62, backgroundColor: '#FF5A4A' },
  actionLabel: { fontSize: 14, fontWeight: '700', color: '#111111' },
    actionLabelSuper: { color: '#111111', fontWeight: '600' },
  btnText: { fontSize: 15, fontWeight: '700', color: '#111111' },
  empty: { alignItems: 'center', padding: 32, gap: 10 },
  emptyText: { fontSize: 15, color: '#4A4F55', textAlign: 'center' },
});
