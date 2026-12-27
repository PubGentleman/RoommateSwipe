import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Animated, PanResponder, Easing } from 'react-native';
import { Feather } from '@expo/vector-icons';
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
  desktop,
  position,
  total,
  testID = 'roommate-swipe-deck',
}: {
  cards: T[];
  renderCard: (card: T) => React.ReactNode;
  onPass: (card: T) => void;
  onConnect: (card: T) => void;
  canUndo?: boolean;
  onUndo?: () => void;
  /** Desktop web: show click fallback buttons + enable arrow keys. */
  desktop?: boolean;
  position?: number;
  total?: number;
  testID?: string;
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
    const dir = decision === 'connect' ? 1 : -1;
    Animated.timing(dx, { toValue: dir * 640, duration: FLY_MS, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start(() => {
      if (decision === 'connect') onConnect(card); else onPass(card);
      // The parent removes the card from the queue; the effect above resets dx.
      flying.current = false;
    });
  }, [dx, onConnect, onPass, springBack]);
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

  // Desktop keyboard arrows (Left = Pass, Right = Connect), ignored while typing.
  useEffect(() => {
    if (!IS_WEB || !desktop || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as any;
      const action = keyboardSwipeAction(e.key, t ? { tagName: t.tagName, isContentEditable: t.isContentEditable, role: t.getAttribute?.('role') } : null);
      if (!action || !activeRef.current) return;
      e.preventDefault();
      commitRef.current(action);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [desktop]);

  if (!active) {
    return (
      <View style={st.empty} testID={testID + '-empty'}>
        <Feather name="check-circle" size={28} color="#4A4F55" />
        <Text style={st.emptyText}>You've seen everyone in this deck. Switch to List to browse again, or adjust your filters.</Text>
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

  const rotate = dx.interpolate({ inputRange: [-320, 0, 320], outputRange: ['-10deg', '0deg', '10deg'], extrapolate: 'clamp' });
  const dir = swipeDirection(dragX);
  const rightOp = stampOpacity(dragX, 'right');
  const leftOp = stampOpacity(dragX, 'left');
  const peekScale = Math.min(1, 0.95 + Math.min(Math.abs(dragX), 200) / 200 * 0.05);
  const hudLine = dragging || Math.abs(dragX) > 2 ? dragSignalLine(dir, signals) : '';

  const webCursor = IS_WEB ? ({ cursor: dragging ? 'grabbing' : 'grab', userSelect: dragging ? 'none' : 'auto', touchAction: 'pan-y' } as any) : null;

  return (
    <View style={st.wrap} testID={testID}>
      {/* Smart ranking HUD: real scorer reasons only */}
      <View style={st.hud} testID="roommate-swipe-hud">
        <View style={st.hudHead}>
          <Text style={st.hudRank}>
            {'Smart ranked'}{typeof position === 'number' && typeof total === 'number' && total > 0 ? '  ·  ' + position + ' of ' + total : ''}
          </Text>
          {desktop ? <Text style={st.hudHint}>Drag the card, or use ← Pass / → Connect</Text> : <Text style={st.hudHint}>Swipe left to pass · right to connect</Text>}
        </View>
        {signals.length ? (
          <View style={st.hudSignals} testID="roommate-swipe-signals">
            {signals.map((sig) => (
              <View key={sig} style={st.signalPill}>
                <Feather name="zap" size={12} color="#C62F28" />
                <Text style={st.signalText} numberOfLines={2}>{sig}</Text>
              </View>
            ))}
          </View>
        ) : null}
        {hudLine ? (
          <Text style={[st.dragLine, dir === 'right' ? st.dragRight : dir === 'left' ? st.dragLeft : null]} testID="roommate-swipe-drag-signal" numberOfLines={2}>
            {hudLine}
          </Text>
        ) : null}
      </View>

      <View style={st.stage}>
        {next ? (
          <View
            pointerEvents="none"
            style={[st.nextCard, { transform: [{ scale: peekScale }], opacity: 0.9 }]}
            testID={'roommate-swipe-next-' + next.id}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            {renderCard(next)}
          </View>
        ) : null}

        <Animated.View
          ref={activeNode}
          {...pan.panHandlers}
          style={[st.activeCard, webCursor, { transform: [{ translateX: dx }, { rotate }] }]}
          testID={'roommate-swipe-active-' + active.id}
        >
          {renderCard(active)}
          <Animated.View pointerEvents="none" style={[st.stamp, st.stampRight, { opacity: rightOp }]} testID="roommate-swipe-stamp-connect">
            <Text style={[st.stampText, { color: '#0F7A3D' }]}>CONNECT</Text>
          </Animated.View>
          <Animated.View pointerEvents="none" style={[st.stamp, st.stampLeft, { opacity: leftOp }]} testID="roommate-swipe-stamp-pass">
            <Text style={[st.stampText, { color: '#4B5563' }]}>PASS</Text>
          </Animated.View>
        </Animated.View>
      </View>

      {/* Explicit fallback buttons (always available; primary fallback on desktop) */}
      <View style={st.actions} testID="roommate-swipe-actions">
        <Pressable
          onPress={() => commit('pass')}
          accessibilityRole="button"
          accessibilityLabel={'Pass on ' + active.name}
          testID="roommate-swipe-pass"
          style={({ hovered }: any) => [st.btn, st.btnPass, hovered ? { borderColor: '#111111' } : null]}
        >
          <Feather name="x" size={20} color="#111111" />
          <Text style={st.btnText}>Pass</Text>
        </Pressable>
        {onUndo ? (
          <Pressable
            onPress={onUndo}
            disabled={!canUndo}
            accessibilityRole="button"
            accessibilityLabel="Undo last swipe"
            accessibilityState={{ disabled: !canUndo }}
            testID="roommate-swipe-undo"
            style={[st.btn, st.btnUndo, !canUndo ? { opacity: 0.45 } : null]}
          >
            <Feather name="rotate-ccw" size={18} color="#111111" />
            <Text style={st.btnText}>Undo</Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => commit('connect')}
          accessibilityRole="button"
          accessibilityLabel={'Connect with ' + active.name}
          testID="roommate-swipe-connect"
          style={[st.btn, st.btnConnect]}
        >
          <Feather name="heart" size={20} color="#111111" />
          <Text style={st.btnText}>Connect</Text>
        </Pressable>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { width: '100%', alignItems: 'center', paddingTop: 4 },
  hud: { width: '100%', maxWidth: 520, paddingHorizontal: 4, marginBottom: 12, gap: 8 },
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
  stampRight: { left: 18, borderColor: '#0F7A3D', transform: [{ rotate: '-12deg' }] },
  stampLeft: { right: 18, borderColor: '#4B5563', transform: [{ rotate: '12deg' }] },
  stampText: { fontSize: 22, fontWeight: '800', letterSpacing: 1 },
  actions: { flexDirection: 'row', gap: 12, marginTop: 18, justifyContent: 'center', alignItems: 'center' },
  btn: { minHeight: 48, minWidth: 104, paddingHorizontal: 18, borderRadius: 999, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  btnPass: { backgroundColor: '#F2F3F5', borderWidth: 1, borderColor: '#E5E7EB' },
  btnUndo: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E5E7EB', minWidth: 88 },
  btnConnect: { backgroundColor: '#FF5A4A' },
  btnText: { fontSize: 15, fontWeight: '700', color: '#111111' },
  empty: { alignItems: 'center', padding: 32, gap: 10 },
  emptyText: { fontSize: 15, color: '#4A4F55', textAlign: 'center' },
});
