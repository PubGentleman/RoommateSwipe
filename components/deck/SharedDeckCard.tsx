import { useDeckFit, useDeckFitPart } from './DeckFit';
import { useDeckToastAnchor } from './DeckToast';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions, type PressableProps } from 'react-native';
import { Feather, Ionicons } from '@expo/vector-icons';
import Svg, { Path } from 'react-native-svg';
import { HOST_D3 } from '../../utils/hostTabsD3';

// Visual building blocks for host, renter and group decks. Data and actions stay with each deck.
const CARD_SHADOW = Platform.OS === 'web'
  ? ({ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.06)' } as any)
  : { shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.08, shadowRadius: 14, elevation: 3 };

export const DECK_CARD_CSS = [
  '[data-deck-bookmark="true"]:focus-visible { outline: 3px solid #111111 !important; outline-offset: 0; border-radius: 22px; }',
  '[data-host-roommate-card="true"] { cursor: pointer; }',
  '[data-host-roommate-card="true"]:focus-visible { outline: 3px solid #111111 !important; outline-offset: 2px; }',
  '@media (min-width: 1024px) and (hover: hover) and (prefers-reduced-motion: no-preference) {',
  '  [data-host-roommate-card="true"] { transition: transform 160ms ease, box-shadow 150ms ease; }',
  '  [data-host-card-wrapper="true"]:hover > [data-host-roommate-card="true"], [data-host-card-wrapper="true"]:hover > [data-host-card-arrows="true"] { transform: translateY(-2px); box-shadow: 0 2px 4px rgba(17,17,17,0.08), 0 12px 28px rgba(17,17,17,0.14) !important; }',
  '}',
  '@media (prefers-reduced-motion: reduce) {',
  '  [data-host-roommate-card="true"], [data-host-card-wrapper="true"]:hover > [data-host-roommate-card="true"], [data-host-card-wrapper="true"]:hover > [data-host-card-arrows="true"] { transform: none !important; transition: none !important; }',
  '}',
  '@media (min-width: 1024px) and (hover: hover) and (prefers-reduced-motion: no-preference) { [data-host-card-wrapper="true"]:hover > [data-deck-overlay="true"] { transform: translateY(-2px); } }',
  '[data-deck-overlay="true"] { transition: transform 160ms ease; }',
  '@media (prefers-reduced-motion: reduce) { [data-host-card-wrapper="true"]:hover > [data-deck-overlay="true"], [data-deck-overlay="true"] { transform: none !important; transition: none !important; } }',
].join('\n');

const overlayAttr = Platform.OS === 'web' ? ({ dataSet: { deckOverlay: 'true', hostCardArrows: 'true' } } as any) : {};
const controlAttr = Platform.OS === 'web' ? ({ dataSet: { hostDeckControl: 'true' } } as any) : {};

export function DeckCardShell({
  label, onOpen, children, style, bookmark, photoOverlay, photoHeight: photoHeightProp, photoAspectRatio, ...rest
}: Omit<PressableProps, 'onPress' | 'children' | 'style'> & {
  label: string;
  onOpen: () => void;
  children?: React.ReactNode;
  style?: PressableProps['style'];
  bookmark?: React.ReactNode;
  photoOverlay?: React.ReactNode;
  photoHeight?: number;
  photoAspectRatio?: number;
}) {
  const shellFit = useDeckFit();
  const deckCompact = shellFit?.desktop ? 0 : shellFit?.compact ?? 0;
  const photoHeight = photoHeightProp ?? (photoAspectRatio ? undefined : 320);
  return (
    <>
      {Platform.OS === 'web' ? React.createElement('style', null, DECK_CARD_CSS) : null}
      <Pressable
        {...rest}
        onPress={onOpen}
        accessibilityRole="button"
        role="button"
        accessibilityLabel={label}
        {...(Platform.OS === 'web' ? ({ dataSet: { hostRoommateCard: 'true' }, 'aria-keyshortcuts': bookmark ? 'Enter B' : 'Enter' } as any) : {})}
        style={({ focused }: any) => [
          st.card,
          typeof style === 'function' ? (style as any)({ focused }) : style,
          shellFit?.desktop && shellFit.cardMaxHeight != null ? { maxHeight: shellFit.cardMaxHeight } : null,
          focused && Platform.OS === 'web' ? ({ outlineWidth: 3, outlineStyle: 'solid', outlineColor: '#111111', outlineOffset: 2 } as any) : null,
        ]}
      >
        {children}
      </Pressable>
      {photoOverlay ? <View pointerEvents="box-none" style={[st.photoOverlay, photoHeight != null ? { height: photoHeight } : { height: undefined, aspectRatio: photoAspectRatio }]} {...overlayAttr}>{photoOverlay}</View> : null}
      {/* Sibling controls keep the web card from containing nested buttons. */}
      {bookmark ? <View pointerEvents="box-none" style={[st.bookmarkOverlay, deckCompact > 0 && { top: 2 }]} {...(Platform.OS === 'web' ? ({ dataSet: { deckOverlay: 'true' } } as any) : {})}>{bookmark}</View> : null}
    </>
  );
}

export function DeckPhotoArrow({ direction, onPress }: { direction: 'previous' | 'next'; onPress: () => void }) {
  const { width } = useWindowDimensions();
  const fitted = useDeckFit()?.photoHeight;
  return (
    <Pressable
      onPress={(e) => { e?.stopPropagation?.(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={direction === 'previous' ? 'Previous photo' : 'Next photo'}
      {...controlAttr}
      style={[st.carouselArrow, width < 360 && { top: '64%' }, fitted != null && { top: '50%' }, fitted != null && fitted < 140 && { top: '65%', width: 32, height: 32, marginTop: -16 }, direction === 'previous' ? { left: 10 } : { right: 10 }]}
    >
      <Feather name={direction === 'previous' ? 'chevron-left' : 'chevron-right'} size={18} color={HOST_D3.ink} />
    </Pressable>
  );
}

export function DeckViewFullProfile({ testID, label = 'View full profile', inset = false }: { testID?: string; label?: string; inset?: boolean }) {
  const deckFit = useDeckFit();
  const compact = deckFit?.compact ?? 0;
  return (
    <View style={[st.viewFullProfileRow, inset && { paddingHorizontal: 16 }, deckFit?.desktop ? (compact >= 2 ? { height: 34 } : null) : [deckFit && { height: 34 }, compact >= 1 && { height: 30 }, compact >= 3 && { height: 24 }]]} testID={testID}>
      <Text style={st.viewFullProfileText}>{label}</Text>
      <Feather name="chevron-right" size={18} color="#C62F28" />
    </View>
  );
}

export function DeckBookmark({ firstName, saved, onToggle, reducedMotion, testID, labels, shortcutTooltip = false }: {
  firstName: string;
  shortcutTooltip?: boolean;
  labels?: { save: string; remove: string };
  saved: boolean;
  onToggle: () => void;
  reducedMotion: boolean;
  testID: string;
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const previous = useRef(saved);
  const bookmarkRef = useRef<any>(null);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = bookmarkRef.current;
    if (!node || typeof node.setAttribute !== 'function') return;
    if (shortcutTooltip) node.setAttribute('title', (saved ? (labels?.remove ?? 'Remove ' + firstName + ' from Shortlist') : (labels?.save ?? 'Save ' + firstName + ' to Shortlist')) + ' · B Save');
    else node.removeAttribute('title');
  });
  useEffect(() => {
    const wasSaved = previous.current;
    previous.current = saved;
    if (!saved || wasSaved) return;
    if (reducedMotion) {
      scale.setValue(1);
      return;
    }
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.15, duration: 80, useNativeDriver: false }),
      Animated.timing(scale, { toValue: 1, duration: 80, useNativeDriver: false }),
    ]).start();
    return () => {
      scale.stopAnimation();
      scale.setValue(1);
    };
  }, [saved, reducedMotion, scale]);

  return (
    <Pressable
      ref={bookmarkRef}
      onPress={(e) => {
        e?.stopPropagation?.();
        onToggle();
      }}
      accessibilityRole="button"
      accessibilityLabel={saved ? (labels?.remove ?? 'Remove ' + firstName + ' from Shortlist') : (labels?.save ?? 'Save ' + firstName + ' to Shortlist')}
      accessibilityState={{ selected: saved }}
      aria-pressed={saved}
      testID={testID}
      {...(Platform.OS === 'web' ? ({ dataSet: { hostDeckControl: 'true', deckBookmark: 'true' } } as any) : {})}
      style={bm.target}
    >
      <Animated.View style={[bm.circle, { transform: [{ scale }] }]}>
        <View style={bm.fill} pointerEvents="none" />
        <Svg width={20} height={20} style={{ position: 'relative', zIndex: 1 }} viewBox="0 0 24 24" fill="none">
          <Path
            d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"
            fill={saved ? '#C62F28' : 'none'}
            stroke={saved ? '#C62F28' : '#111111'}
            strokeWidth={2.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </Svg>
      </Animated.View>
    </Pressable>
  );
}


export type DeckSuperState = 'hidden' | 'unavailable' | 'available' | 'sent';

export const DECK_ACTION_BUTTON_SIZE = {
  regular: { circle: 60, icon: 26, gap: 24, threeButtonGap: 40 },
  compact: { circle: 56, icon: 24, gap: 12, threeButtonGap: 32 },
} as const;

export const DECK_PROFILE_BUTTON_SIZE = {
  regular: { circle: 52, icon: 24, gap: 24, threeButtonGap: 40 },
  compact: { circle: 52, icon: 24, gap: 12, threeButtonGap: 32 },
} as const;

export interface DeckActionRowProps {
  /** Size and spacing shared by Pass, Undo, Super and Like. */
  buttonSize?: typeof DECK_ACTION_BUTTON_SIZE | typeof DECK_PROFILE_BUTTON_SIZE;
  name?: string;
  firstName?: string;
  disabled?: boolean;
  busy?: boolean;
  canUndo: boolean;
  onPass: () => void;
  onUndo: () => void;
  onLike: () => void;
  onSuper?: () => void;
  superState?: DeckSuperState;
  accessibilityLabels?: { pass?: string; undo?: string; super?: string; like?: string };
  superDisabled?: boolean;
  testIDPrefix?: string;
  rowTestID?: string;
  style?: any;
}

export function DeckActionRow({
  name, firstName, disabled = false, busy = false, canUndo,
  onPass, onUndo, onLike, onSuper, superState = 'hidden',
  testIDPrefix = 'deck', rowTestID, style, accessibilityLabels, superDisabled = false, buttonSize = DECK_ACTION_BUTTON_SIZE,
}: DeckActionRowProps) {
  const { width } = useWindowDimensions();
  const showSuper = superState !== 'hidden';
  const progress = width <= 320 ? 0 : width >= 390 ? 1 : (width - 320) / 70;
  const mix = (small: number, large: number) => small + (large - small) * progress;
  const { regular, compact } = buttonSize;
  const gap = showSuper ? mix(compact.gap, regular.gap) : mix(compact.threeButtonGap, regular.threeButtonGap);
  const size = Math.round(mix(compact.circle, regular.circle));
  const iconSize = progress === 1 ? regular.icon : compact.icon;
  const actionFit = useDeckFit();
  const hideActionLabels = !!actionFit && actionFit.viewportHeight < 667;
  const column = { width: size, alignItems: 'center' as const, gap: 6 };
  const target = { width: size, height: size, alignItems: 'center' as const, justifyContent: 'center' as const };
  const circle = { width: size, height: size, borderRadius: size / 2 };
  const superUnavailable = superState === 'unavailable';
  const superSent = superState === 'sent';
  const undoDisabled = !canUndo || busy;
  const toastAnchor = useDeckToastAnchor(buttonSize === DECK_PROFILE_BUTTON_SIZE);
  const { fit: deckFit, ref: deckRef } = useDeckFitPart('actions', toastAnchor.ref);

  return (
    <View ref={deckFit ? deckRef : toastAnchor.ref} collapsable={false} onLayout={deckFit?.schedule}
      {...(deckFit && Platform.OS === 'web' ? ({ dataSet: { deckActions: 'true' } } as any) : {})}
      style={[st.actionsRow, { columnGap: gap }, deckFit?.desktop ? (deckFit.compact >= 2 ? { marginTop: 8 } : null) : deckFit ? { marginTop: deckFit.compact >= 3 ? 4 : 8 } : null, style,
      deckFit && deckFit.compact >= 3 ? { marginTop: 4 } : null, !!toastAnchor.toast ? { zIndex: 40 } : null]} testID={rowTestID}
>
      {toastAnchor.toast}
      <View style={column}>
        <Pressable onPress={onPass} disabled={disabled || busy} accessibilityRole="button"
          accessibilityLabel={accessibilityLabels?.pass ?? (name ? 'Pass on ' + name : 'Pass')} testID={testIDPrefix + '-pass-btn'}
          {...controlAttr} style={target}>
          <View style={[st.passCircle, circle]}><Feather name="x" size={iconSize} color="#111111" /></View>
        </Pressable>
        <Text style={[st.actionLabel, hideActionLabels && st.hiddenActionLabel, hideActionLabels && st.hiddenActionLabel]}>Pass</Text>
      </View>

      <View style={column}>
        <Pressable onPress={() => { if (!undoDisabled) onUndo(); }} disabled={undoDisabled} accessibilityRole="button"
          accessibilityLabel={accessibilityLabels?.undo ?? "Undo"} accessibilityState={{ disabled: undoDisabled }} aria-disabled={undoDisabled}
          testID={testIDPrefix + '-undo-btn'} {...controlAttr} style={target}>
          <View style={[st.undoCircle, circle, undoDisabled && st.disabledCircle]}>
            <Feather name="rotate-ccw" size={iconSize} color={undoDisabled ? '#9AA0A6' : '#111111'} />
          </View>
        </Pressable>
        <Text style={[st.actionLabel, hideActionLabels && st.hiddenActionLabel, undoDisabled && { color: '#9AA0A6' }]} numberOfLines={1}>Undo</Text>
      </View>

      {showSuper ? (
        <View style={column}>
          <Pressable onPress={onSuper} disabled={busy || superDisabled || !onSuper} accessibilityRole="button"
            accessibilityLabel={accessibilityLabels?.super ?? (superSent ? 'Super message sent to ' + (firstName || name || '') : 'Super message ' + (name || firstName || ''))}
            accessibilityState={{ disabled: superUnavailable }} aria-disabled={superUnavailable}
            testID={testIDPrefix + '-super-btn'} {...controlAttr} style={target}>
            <View style={[st.superCircle, circle, superUnavailable && st.disabledCircle, superSent && { backgroundColor: '#FFF1EF' }]}>
              {superSent
                ? <Ionicons name="star" size={iconSize} color="#C62F28" />
                : <Feather name="star" size={iconSize} color={superUnavailable ? '#9AA0A6' : '#C62F28'} />}
            </View>
          </Pressable>
          <Text style={[st.actionLabel, hideActionLabels && st.hiddenActionLabel, st.middleLabel, superUnavailable && { color: '#9AA0A6' }]} numberOfLines={1}>
            {superSent ? 'Super sent' : 'Super'}
          </Text>
        </View>
      ) : null}

      <View style={column}>
        <Pressable onPress={onLike} disabled={disabled || busy} accessibilityRole="button"
          accessibilityLabel={accessibilityLabels?.like ?? (name ? 'Like ' + name : 'Like')} testID={testIDPrefix + '-like-btn'}
          {...controlAttr} style={target}>
          <View style={[st.likeCircle, circle]}><Feather name="heart" size={iconSize} color="#111111" /></View>
        </Pressable>
        <Text style={[st.actionLabel, hideActionLabels && st.hiddenActionLabel, hideActionLabels && st.hiddenActionLabel]} numberOfLines={1}>Like</Text>
      </View>
    </View>
  );
}

const bm = StyleSheet.create({
  target: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 2px 8px rgba(17,17,17,0.16)' } as any)
      : { backgroundColor: 'rgba(255,255,255,0.92)', shadowColor: '#111111', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.16, shadowRadius: 8, elevation: 3 }),
  },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, borderRadius: 20, backgroundColor: 'rgba(255,255,255,0.92)' },
});


export interface DeckViewerDetails {
  age?: number | string | null;
  birthday?: string | null;
  occupation?: string | null;
  zodiac?: string | null;
}

/** Hosts never receive personal fields. The host fit line is hidden from renters. */
export function DeckViewerDetailsView({ viewer, details, gender, fitListing }: {
  viewer: 'host' | 'renter';
  details?: DeckViewerDetails;
  gender?: React.ReactNode;
  fitListing?: string | null;
}) {
  if (viewer === 'host') {
    return fitListing ? <Text style={st.viewerDetail}>{'Fits: ' + fitListing}</Text> : null;
  }
  const values = [details?.age, details?.birthday, details?.occupation, details?.zodiac]
    .filter((v) => v !== null && v !== undefined && v !== '');
  if (!values.length && !gender) return null;
  return (
    <View>
      {values.length ? <Text style={st.viewerDetail}>{values.join(' · ')}</Text> : null}
      {gender}
    </View>
  );
}

export interface DeckProfileMenuItem {
  key: string;
  label: string;
  onPress: () => void;
  disabled?: boolean;
  testID?: string;
}

export function DeckProfileHeader({ title, bookmark, menuItems = [], onClose, closeLabel = 'Close profile', menuTestID }: {
  title: string;
  bookmark?: React.ReactNode;
  menuItems?: DeckProfileMenuItem[];
  onClose: () => void;
  closeLabel?: string;
  menuTestID?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={st.headerWrap}>
      <View style={st.header}>
          <Pressable onPress={onClose} style={st.headerButton} accessibilityRole="button" accessibilityLabel={closeLabel}>
            <Feather name="x" size={18} color="#111111" />
          </Pressable>
        <Text style={st.headerTitle}>{title}</Text>
        <View style={st.headerActions}>
          {bookmark}
          {menuItems.length > 0 ? (
            <Pressable onPress={() => setOpen((v) => !v)} style={st.headerButton} accessibilityRole="button"
              accessibilityLabel="More options" aria-expanded={open} accessibilityState={{ expanded: open }}
              testID={menuTestID}>
              <Feather name="more-horizontal" size={20} color="#111111" />
            </Pressable>
          ) : null}

        </View>
      </View>
      {open ? (
        <View style={st.menu} accessibilityRole="menu">
          {menuItems.map((item) => (
            <Pressable key={item.key} testID={item.testID} disabled={item.disabled} accessibilityRole="menuitem"
              onPress={() => { setOpen(false); item.onPress(); }} style={st.menuItem}>
              <Text style={st.menuText}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  viewerDetail: { fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter', fontSize: 14, color: '#5F6368' },
  headerWrap: { marginBottom: 4, zIndex: 6 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  headerTitle: { flex: 1, minWidth: 0, ...(Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {}), fontSize: 19, fontWeight: '800', color: '#111111', marginBottom: 8 },
  headerButton: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F3F5' },
  menu: { alignSelf: 'flex-end', minWidth: 180, marginTop: 4, padding: 4, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', backgroundColor: '#FFFFFF' },
  menuItem: { minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' },
  menuText: { fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter', fontSize: 14, fontWeight: '500', color: '#111111' },

  card: { backgroundColor: HOST_D3.card, borderRadius: 16, borderWidth: 1, borderColor: HOST_D3.border, overflow: 'hidden', ...CARD_SHADOW },
  photoOverlay: { position: 'absolute', top: 1, left: 1, right: 1, height: 320, zIndex: 4 },
  // 44px target around a 40px circle: 1px card border + 12px inset - 2px half-difference.
  bookmarkOverlay: { position: 'absolute', top: 11, right: 11, width: 44, height: 44, zIndex: 5 },
  carouselArrow: { position: 'absolute', top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.9)', alignItems: 'center', justifyContent: 'center' },
  viewFullProfileText: { fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter', fontSize: 14, fontWeight: '600', color: '#C62F28' },
  viewFullProfileRow: { width: '100%', height: 44, borderTopWidth: 1, borderTopColor: HOST_D3.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  hiddenActionLabel: { display: 'none' },
  actionsRow: { alignSelf: 'stretch', width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', marginTop: 16 },
  outerCol: { width: 64, alignItems: 'center', gap: 6 },
  middleCol: { width: 52, alignItems: 'center', gap: 6 },
  actionTarget: { width: 64, height: 64, alignItems: 'center', justifyContent: 'center' },
  passCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: 'rgba(17,17,17,0.16)', alignItems: 'center', justifyContent: 'center' },
  undoCircle: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: 'rgba(17,17,17,0.16)', alignItems: 'center', justifyContent: 'center' },
  superCircle: { width: 52, height: 52, borderRadius: 26, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  disabledCircle: { backgroundColor: '#F2F3F5', borderColor: 'rgba(17,17,17,0.08)' },
  likeCircle: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  actionLabel: { maxWidth: 72, textAlign: 'center', fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter', fontSize: 14, lineHeight: 20, fontWeight: '500', color: '#111111' },
  middleLabel: { width: 80, textAlign: 'center' },
});

