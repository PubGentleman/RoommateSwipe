import React, { useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, PanResponder, Animated } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { MD } from './MobileDiscoverChrome';

export type MobileDeckCard = {
  id: string;
  name: string;
  displayName: string;
  neighborhood: string;
  budget: string;
  moveIn?: string;
  commute?: string;
  tags: string[];
  photo?: string;
  piTake?: string;
  match?: number;
  matchKnown?: boolean;
};

/**
 * Mobile web swipe deck (Designer 390x844): one profile card with horizontal drag-to-swipe,
 * plus Pass / Save / Connect buttons. Drag right = Connect, drag left = Pass.
 */
export function MobileRoommateDeck({
  cards,
  savedIds,
  onPass,
  onSave,
  onConnect,
  onOpen,
}: {
  cards: MobileDeckCard[];
  savedIds: Set<string>;
  onPass: (id: string) => void;
  onSave: (id: string) => void;
  onConnect: (id: string) => void;
  onOpen?: (id: string) => void;
}) {
  const [index, setIndex] = useState(0);
  const dx = useRef(new Animated.Value(0)).current;
  const card = cards[Math.min(index, Math.max(cards.length - 1, 0))];

  const advance = () => {
    dx.setValue(0);
    setIndex((i) => i + 1);
  };
  const fly = (dir: 1 | -1, fn: (id: string) => void) => {
    if (!card) return;
    const id = card.id;
    Animated.timing(dx, { toValue: dir * 420, duration: 180, useNativeDriver: false }).start(() => {
      fn(id);
      advance();
    });
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy),
      onPanResponderMove: (_e, g) => dx.setValue(g.dx),
      onPanResponderRelease: (_e, g) => {
        if (g.dx > 90) flyRef.current(1, connectRef.current);
        else if (g.dx < -90) flyRef.current(-1, passRef.current);
        else Animated.spring(dx, { toValue: 0, useNativeDriver: false }).start();
      },
      onPanResponderTerminate: () => Animated.spring(dx, { toValue: 0, useNativeDriver: false }).start(),
    })
  ).current;
  const flyRef = useRef(fly);
  flyRef.current = fly;
  const passRef = useRef<(id: string) => void>(onPass);
  passRef.current = onPass;
  const connectRef = useRef<(id: string) => void>(onConnect);
  connectRef.current = onConnect;

  if (!card || index >= cards.length) {
    return (
      <View style={st.empty} testID="mobile-roommate-deck-empty">
        <Text style={st.emptyText}>You're all caught up. Check back soon for new roommates.</Text>
      </View>
    );
  }
  const saved = savedIds.has(card.id);
  const rotate = dx.interpolate({ inputRange: [-300, 0, 300], outputRange: ['-8deg', '0deg', '8deg'] });

  return (
    <View style={st.wrap} testID="mobile-roommate-deck">
      <Animated.View
        {...pan.panHandlers}
        style={[st.card, { transform: [{ translateX: dx }, { rotate }] }]}
        testID={'mobile-roommate-card-' + card.id}
      >
        <Pressable onPress={() => onOpen?.(card.id)} accessibilityRole="button" accessibilityLabel={'Open ' + card.name + "'s profile"}>
          <View style={st.photo}>
            {card.photo ? (
              <Animated.Image source={{ uri: card.photo }} style={st.photoImg as any} resizeMode="cover" />
            ) : (
              <View style={st.photoFallback}><Text style={st.photoInitial}>{card.name.slice(0, 1)}</Text></View>
            )}
            {card.match && card.match > 0 ? (
              <View style={st.matchPillWrap} pointerEvents="none" testID={'mobile-roommate-match-' + card.id}>
                {card.matchKnown === false ? (
                  <View style={[st.matchPill, { backgroundColor: '#FFF0EE' }]}><Text style={[st.matchPillText, { color: '#C62F28' }]}>New</Text></View>
                ) : (
                  <View style={[st.matchPill, { backgroundColor: card.match >= 80 ? '#3ECF8E' : card.match >= 65 ? '#FFB000' : card.match >= 50 ? '#FB923C' : '#e74c3c' }]}>
                    <Text style={[st.matchPillText, { color: card.match >= 50 ? '#111111' : '#FFFFFF' }]}>{card.match}% Match</Text>
                  </View>
                )}
              </View>
            ) : null}
            <View style={st.progressRow}>
              <View style={[st.progress, st.progressOn]} />
              <View style={st.progress} />
              <View style={st.progress} />
            </View>
          </View>
        </Pressable>
        <View style={st.body}>
          <Text style={st.name} numberOfLines={1}>{card.displayName}{card.neighborhood ? ' · ' + card.neighborhood : ''}</Text>
          <View style={st.pills}>
            {card.budget ? <View style={[st.pill, st.pillBudget]}><Text style={st.pillText}>{card.budget}</Text></View> : null}
            {card.moveIn ? <View style={st.pill}><Text style={st.pillText}>{card.moveIn}</Text></View> : null}
            {card.commute ? <View style={st.pill}><Text style={st.pillText} numberOfLines={1}>{card.commute}</Text></View> : null}
          </View>
          {card.tags.length ? (
            <View style={st.pills}>
              {card.tags.slice(0, 3).map((t) => <View key={t} style={st.pill}><Text style={st.pillText}>{t}</Text></View>)}
            </View>
          ) : null}
          {card.piTake ? (
            <View style={st.pi} testID="mobile-roommate-pi-take">
              <View style={st.piGlyph}><Text style={st.piGlyphText}>π</Text></View>
              <Text style={st.piText} numberOfLines={1}>Pi's Take · {card.piTake}</Text>
            </View>
          ) : null}
        </View>
      </Animated.View>

      <View style={st.actions} testID="mobile-roommate-actions">
        <View style={st.actionCol}>
          <Pressable onPress={() => fly(-1, onPass)} accessibilityRole="button" accessibilityLabel={'Pass on ' + card.name} testID="mobile-roommate-pass" style={[st.circle, st.pass]}>
            <Feather name="x" size={26} color={MD.ink} />
          </Pressable>
          <Text style={st.actionLabel}>Pass</Text>
        </View>
        <View style={st.actionCol}>
          <Pressable onPress={() => onSave(card.id)} accessibilityRole="button" accessibilityLabel={saved ? 'Saved ' + card.name : 'Save ' + card.name} accessibilityState={{ selected: saved }} testID="mobile-roommate-save" style={[st.circle, st.save, saved && { backgroundColor: MD.coral }]}>
            <Feather name="bookmark" size={24} color={MD.ink} />
          </Pressable>
          <Text style={st.actionLabel}>{saved ? 'Saved' : 'Save'}</Text>
        </View>
        <View style={st.actionCol}>
          <Pressable onPress={() => fly(1, onConnect)} accessibilityRole="button" accessibilityLabel={'Connect with ' + card.name} testID="mobile-roommate-connect" style={[st.circle, st.connect]}>
            <Feather name="send" size={26} color={MD.ink} />
          </Pressable>
          <Text style={st.actionLabel}>Connect</Text>
        </View>
      </View>
    </View>
  );
}

const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};

const st = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 16 },
  card: {
    backgroundColor: MD.surface,
    borderRadius: 16,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: MD.hairline,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.05), 0 4px 14px rgba(17,17,17,0.06)', touchAction: 'pan-y', cursor: 'grab' } as any) : {}),
  },
  photo: { width: '100%', height: 290, backgroundColor: '#E5E7EB', position: 'relative' as any },
  photoImg: { width: '100%', height: '100%' },
  photoFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: MD.coralTint },
  photoInitial: { fontSize: 64, fontWeight: '800', color: MD.coralText },
  matchPillWrap: { position: 'absolute' as any, left: 12, bottom: 12 },
  matchPill: { minHeight: 30, justifyContent: 'center', paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999 },
  matchPillText: { fontSize: 15, fontWeight: '800' },
  progressRow: { position: 'absolute' as any, top: 10, left: 12, right: 12, flexDirection: 'row', gap: 6 },
  progress: { flex: 1, height: 3, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' },
  progressOn: { backgroundColor: '#FFFFFF' },
  body: { paddingHorizontal: 14, paddingTop: 12, paddingBottom: 14, gap: 8 },
  name: { fontSize: 20, fontWeight: '800', color: MD.ink, ...DISPLAY },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { backgroundColor: MD.canvas, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  pillBudget: { backgroundColor: MD.coralTint },
  pillText: { fontSize: 14, fontWeight: '600', color: MD.ink },
  pi: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6, maxWidth: '100%' },
  piGlyph: { width: 18, height: 18, borderRadius: 5, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  piGlyphText: { fontSize: 14, fontWeight: '800', color: '#C62F28' },
  piText: { fontSize: 14, fontWeight: '700', color: '#C62F28', flexShrink: 1 },
  actions: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', gap: 28, paddingTop: 14 },
  actionCol: { alignItems: 'center', gap: 6 },
  circle: { alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  pass: { width: 56, height: 56, borderRadius: 28, backgroundColor: MD.surface, borderWidth: 1, borderColor: MD.border },
  save: { width: 56, height: 56, borderRadius: 28, backgroundColor: MD.coralTint },
  connect: { width: 62, height: 62, borderRadius: 31, backgroundColor: MD.coral },
  actionLabel: { fontSize: 14, fontWeight: '600', color: MD.ink2 },
  empty: { margin: 16, padding: 24, borderRadius: 16, backgroundColor: MD.surface, alignItems: 'center' },
  emptyText: { fontSize: 15, color: MD.ink2, textAlign: 'center' },
});
