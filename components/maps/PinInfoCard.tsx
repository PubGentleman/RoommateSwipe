/**
 * Designer 06-pin-card/PIN-CARD-SPEC.md (Dec 29 2026) — Pin info card across all 4 surfaces:
 * - Mobile web, iOS, Android: bottom sheet at document/screen root (240ms ease-out slide-up, swipe-down >= 40px)
 * - Desktop web: 320px popover anchored to the pin (160ms ease-out opacity + 0.98->1 scale, flips to stay on screen)
 * - Reduced motion: 100ms opacity fade only
 * - White #FFFFFF card, coral #FF5A4A Directions pill with #111111 text, walking-mode deep links, neutral #111 badges
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Svg, { Circle, G, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MAP_PIN_SVGS, type MapPinGlyphKey } from '../../constants/mapPinSpec';
import {
  buildDirectionsUrls,
  computeDesktopPopoverPosition,
  directionsHelperCaption,
  directionsProviderLabel,
  formatLinesGroupA11y,
  getPinCardCategoryMeta,
  isValidPoiCoords,
  normalizeTransitLines,
  openDirectionsNative,
  trackPinCardDirectionsTap,
  trackPinCardOpen,
  validWalkMinutes,
  type PinCardMapKind,
  type PinCardPoi,
} from '../../utils/pinInfoCard';

let createPortal: ((children: React.ReactNode, container: Element) => React.ReactPortal) | null = null;
if (Platform.OS === 'web') {
  try {
    createPortal = require('react-dom').createPortal;
  } catch { /* ignore */ }
}

function WalkingIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Circle cx={13.5} cy={4} r={1.5} fill="#111111" />
      <Path
        d="M8.5 10.5 11 8l3 1 2 3.5 3 1M12.5 8.5l-1.5 6-3 6.5M11.5 14l3.5 2.5.5 4.5"
        stroke="#111111"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function CloseIcon() {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none">
      <Path d="M6 6l12 12M18 6 6 18" stroke="#111111" strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

function CategoryGlyph20({ glyph }: { glyph: MapPinGlyphKey }) {
  const spec = MAP_PIN_SVGS[glyph] ?? MAP_PIN_SVGS.fallback;
  return (
    <Svg width={20} height={20} viewBox="0 0 16 16">
      <G>
        {spec.glyphPaths.map((p, idx) => (
          <Path key={'p-' + idx} d={p.d} fill={p.fill ?? '#111111'} fillRule={p.fillRule} />
        ))}
        {spec.glyphCircles.map((c, idx) => (
          <Circle key={'c-' + idx} cx={c.cx} cy={c.cy} r={c.r} fill={c.fill} />
        ))}
      </G>
    </Svg>
  );
}

export interface PinInfoCardProps {
  poi: PinCardPoi | null;
  map: PinCardMapKind;
  desktop: boolean;
  /** Desktop popover viewport anchor (pin center x/y in viewport px). */
  anchor?: { x: number; y: number } | null;
  /** Optional hero/listing pin viewport rect so desktop popover avoids covering it. */
  heroRect?: { x: number; y: number; w: number; h: number } | null;
  /** Called with measured sheet height on mobile so the map/page can keep the pin visible. */
  onSheetHeight?: (height: number) => void;
  onClose: () => void;
  /** Optional callback to return focus to the originating pin after dismissal. */
  onRestoreFocus?: () => void;
}

export function PinInfoCard({
  poi,
  map,
  desktop,
  anchor,
  heroRect,
  onSheetHeight,
  onClose,
  onRestoreFocus,
}: PinInfoCardProps) {
  const insets = useSafeAreaInsets();
  const [reducedMotion, setReducedMotion] = useState(false);
  const [openingDir, setOpeningDir] = useState(false);
  const [dirError, setDirError] = useState<string | null>(null);
  const [measuredH, setMeasuredH] = useState(190);
  const [vp, setVp] = useState(() =>
    Platform.OS === 'web' && typeof window !== 'undefined'
      ? { w: window.innerWidth, h: window.innerHeight }
      : { w: 1280, h: 800 }
  );
  const dialogDomRef = useRef<any>(null);
  const lastTrackedPoiRef = useRef<string | null>(null);
  const closingRef = useRef(false);

  // Motion values
  const animProgress = useRef(new Animated.Value(0)).current;
  const dragY = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
      if (mq) {
        setReducedMotion(mq.matches);
        const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
        mq.addEventListener?.('change', onChange);
        return () => mq.removeEventListener?.('change', onChange);
      }
      return;
    }
    AccessibilityInfo.isReduceMotionEnabled().then(setReducedMotion).catch(() => {});
    const sub = AccessibilityInfo.addEventListener?.('reduceMotionChanged', setReducedMotion);
    return () => { (sub as any)?.remove?.(); };
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Track pin_card_open once per opened / switched POI (never on rerender)
  useEffect(() => {
    if (!poi) {
      lastTrackedPoiRef.current = null;
      return;
    }
    setDirError(null);
    setOpeningDir(false);
    if (lastTrackedPoiRef.current !== poi.id) {
      const wasClosed = lastTrackedPoiRef.current === null;
      lastTrackedPoiRef.current = poi.id;
      trackPinCardOpen({ poi, map, desktop });
      // Animate only on initial open; switching POIs replaces content immediately (§9)
      if (wasClosed) {
        closingRef.current = false;
        dragY.setValue(0);
        animProgress.setValue(0);
        const dur = reducedMotion ? 100 : desktop ? 160 : 240;
        Animated.timing(animProgress, {
          toValue: 1,
          duration: dur,
          easing: Easing.bezier(0, 0, 0.2, 1),
          useNativeDriver: Platform.OS !== 'web',
        }).start();
      }
    }
  }, [poi, map, desktop, reducedMotion, animProgress, dragY]);

  const dismiss = (restoreFocus = true) => {
    if (closingRef.current) return;
    closingRef.current = true;
    const dur = reducedMotion ? 100 : desktop ? 120 : 160;
    Animated.timing(animProgress, {
      toValue: 0,
      duration: dur,
      easing: Easing.in(Easing.ease),
      useNativeDriver: Platform.OS !== 'web',
    }).start(() => {
      closingRef.current = false;
      onClose();
      if (restoreFocus) onRestoreFocus?.();
    });
  };

  // Web keyboard: Esc closes, Tab/Shift+Tab trapped inside dialog, initial focus moved to dialog
  useEffect(() => {
    if (Platform.OS !== 'web' || !poi || typeof document === 'undefined') return;
    const el: HTMLElement | null = dialogDomRef.current;
    try { el?.focus?.({ preventScroll: true }); } catch { /* ignore */ }

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        dismiss(true);
        return;
      }
      if (e.key === 'Tab' && el) {
        const focusables = Array.from(
          el.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
        ).filter((n) => n.offsetParent !== null);
        if (!focusables.length) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey) {
          if (document.activeElement === first || document.activeElement === el) {
            e.preventDefault();
            last.focus();
          }
        } else if (document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };

    const onPointerDown = (e: MouseEvent) => {
      if (!el) return;
      const target = e.target as Node | null;
      if (target && !el.contains(target)) {
        // If user clicked another POI pin, let that pin's click handler switch POIs without closing first
        const targetEl = target as HTMLElement;
        if (targetEl.closest?.('[data-pin-card-trigger="true"]')) return;
        dismiss(true);
      }
    };

    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown, true);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [poi?.id, desktop]);

  // Mobile sheet swipe-down gesture (>= 40px or velocity >= 800px/s -> close; else return in 160ms)
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => !desktop && g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
        onPanResponderMove: (_, g) => {
          if (g.dy > 0) dragY.setValue(g.dy);
        },
        onPanResponderRelease: (_, g) => {
          if (g.dy >= 40 || g.vy >= 0.8) {
            dismiss(true);
          } else {
            Animated.timing(dragY, {
              toValue: 0,
              duration: 160,
              easing: Easing.out(Easing.ease),
              useNativeDriver: Platform.OS !== 'web',
            }).start();
          }
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [desktop]
  );

  if (!poi) return null;

  const meta = getPinCardCategoryMeta(poi.glyph);
  const title = (poi.name || '').trim() || meta.name;
  const walkMin = validWalkMinutes(poi.walkMin);
  const lines = normalizeTransitLines(poi.lines);
  const coordsOk = isValidPoiCoords(poi.lat, poi.lng);
  const urls = coordsOk ? buildDirectionsUrls(poi.lat, poi.lng) : null;
  const helper = directionsHelperCaption(coordsOk);
  const providerName = directionsProviderLabel();
  const dirA11y = `Directions to ${title}, walking. Opens in ${providerName}`;
  const linesA11y = formatLinesGroupA11y(poi.glyph, lines);

  const onNativeDirectionsPress = async () => {
    if (!coordsOk || openingDir || closingRef.current) return;
    setOpeningDir(true);
    setDirError(null);
    trackPinCardDirectionsTap({ poi, map, desktop });
    const res = await openDirectionsNative(poi.lat, poi.lng);
    setOpeningDir(false);
    if (!res.ok && res.error) setDirError(res.error);
  };

  const titleId = 'pin-card-title-' + poi.id.replace(/[^a-zA-Z0-9_-]/g, '');
  const descId = 'pin-card-desc-' + poi.id.replace(/[^a-zA-Z0-9_-]/g, '');

  const cardInner = (
    <>
      {!desktop ? <View style={st.grabber} accessible={false} importantForAccessibility="no" /> : null}
      <View style={st.row}>
        <View
          style={[st.categoryCircle, { backgroundColor: meta.fill }]}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        >
          <CategoryGlyph20 glyph={meta.glyph} />
        </View>
        <View style={st.text}>
          <Text
            nativeID={titleId}
            numberOfLines={2}
            ellipsizeMode="tail"
            style={st.title}
            {...(Platform.OS === 'web' ? ({ title } as any) : {})}
            testID="pin-card-title"
          >
            {title}
          </Text>
          <View nativeID={descId} style={st.meta} testID="pin-card-meta">
            <Text style={[st.category, { color: meta.label }]}>{meta.name}</Text>
            {walkMin != null ? (
              <Text style={st.walk} accessibilityLabel={`${walkMin} minute walk from this listing`}>
                {` · ${walkMin} min walk`}
              </Text>
            ) : null}
          </View>
          {lines.length > 0 ? (
            <View
              style={st.lines}
              accessible
              accessibilityLabel={linesA11y}
              testID="pin-card-lines"
            >
              {lines.map((ln) => (
                <View
                  key={ln}
                  style={[st.line, ln.length === 1 && st.singleLine]}
                  accessible={false}
                  importantForAccessibility="no-hide-descendants"
                >
                  <Text style={st.lineText}>{ln}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
        <Pressable
          onPress={() => dismiss(true)}
          accessibilityRole="button"
          accessibilityLabel="Close place details"
          testID="pin-card-close"
          style={({ pressed }) => [st.close, pressed && st.closePressed]}
        >
          <CloseIcon />
        </Pressable>
      </View>

      {Platform.OS === 'web' && coordsOk && urls ? (
        React.createElement(
          'a',
          {
            href: urls.google,
            target: '_blank',
            rel: 'noopener noreferrer',
            'aria-label': dirA11y,
            'data-testid': 'pin-card-directions',
            onClick: () => { trackPinCardDirectionsTap({ poi, map, desktop }); },
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
              width: '100%',
              minHeight: '48px',
              height: '48px',
              marginTop: '16px',
              padding: '0 20px',
              borderRadius: '999px',
              backgroundColor: '#FF5A4A',
              color: '#111111',
              textDecoration: 'none',
              fontFamily: "'Inter', system-ui, sans-serif",
              fontSize: '16px',
              fontWeight: 700,
              boxSizing: 'border-box',
              cursor: 'pointer',
            },
          },
          <WalkingIcon />,
          <span>Directions</span>
        )
      ) : (
        <Pressable
          onPress={onNativeDirectionsPress}
          disabled={!coordsOk || openingDir}
          accessibilityRole="link"
          accessibilityLabel={coordsOk ? dirA11y : 'Directions unavailable'}
          accessibilityState={{ disabled: !coordsOk || openingDir }}
          testID="pin-card-directions"
          style={({ pressed }) => [
            st.directions,
            !coordsOk && st.directionsDisabled,
            pressed && coordsOk && st.directionsPressed,
          ]}
        >
          <WalkingIcon />
          <Text style={[st.directionsText, !coordsOk && st.directionsDisabledText]}>Directions</Text>
        </Pressable>
      )}

      <Text style={st.helper} testID="pin-card-helper">{helper}</Text>
      {dirError ? (
        <Text style={st.error} accessibilityRole="alert" testID="pin-card-error">{dirError}</Text>
      ) : null}
    </>
  );

  // ---- DESKTOP WEB POPOVER (320px, anchored to pin, portaled to document.body) ----
  if (Platform.OS === 'web' && desktop && anchor && createPortal && typeof document !== 'undefined') {
    const pos = computeDesktopPopoverPosition({
      anchorX: anchor.x,
      anchorY: anchor.y,
      popoverWidth: 320,
      popoverHeight: measuredH,
      viewportWidth: vp.w,
      viewportHeight: vp.h,
      heroRect,
    });
    const arrowStyle: any = {
      position: 'absolute',
      width: 14,
      height: 14,
      backgroundColor: '#FFFFFF',
      transform: [{ rotate: '45deg' }],
      borderColor: 'rgba(17,17,17,0.08)',
    };
    if (pos.side === 'above') {
      arrowStyle.bottom = -7;
      arrowStyle.left = pos.arrowOffset - 7;
      arrowStyle.borderRightWidth = 1;
      arrowStyle.borderBottomWidth = 1;
    } else if (pos.side === 'below') {
      arrowStyle.top = -7;
      arrowStyle.left = pos.arrowOffset - 7;
      arrowStyle.borderLeftWidth = 1;
      arrowStyle.borderTopWidth = 1;
    } else if (pos.side === 'right') {
      arrowStyle.left = -7;
      arrowStyle.top = pos.arrowOffset - 7;
      arrowStyle.borderLeftWidth = 1;
      arrowStyle.borderBottomWidth = 1;
    } else {
      arrowStyle.right = -7;
      arrowStyle.top = pos.arrowOffset - 7;
      arrowStyle.borderRightWidth = 1;
      arrowStyle.borderTopWidth = 1;
    }

    const scale = reducedMotion
      ? 1
      : animProgress.interpolate({ inputRange: [0, 1], outputRange: [0.98, 1] });

    return createPortal(
      <Animated.View
        ref={dialogDomRef}
        onLayout={(e) => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          if (h > 40 && Math.abs(h - measuredH) > 2) setMeasuredH(h);
        }}
        testID="pin-info-card-popover"
        {...({
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          'aria-describedby': descId,
          tabIndex: -1,
        } as any)}
        style={[
          st.popover,
          {
            position: 'fixed' as any,
            left: pos.left,
            top: pos.top,
            opacity: animProgress,
            transform: [{ scale }],
          },
        ]}
      >
        <View style={arrowStyle} pointerEvents="none" />
        {cardInner}
      </Animated.View>,
      document.body
    );
  }

  // ---- MOBILE WEB BOTTOM SHEET (position: fixed, portaled to document.body) ----
  if (Platform.OS === 'web' && createPortal && typeof document !== 'undefined') {
    const translateY = reducedMotion
      ? 0
      : Animated.add(
          animProgress.interpolate({ inputRange: [0, 1], outputRange: [260, 0] }),
          dragY
        );
    return createPortal(
      <Animated.View
        ref={dialogDomRef}
        {...panResponder.panHandlers}
        onLayout={(e) => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          if (h > 40) {
            if (Math.abs(h - measuredH) > 2) setMeasuredH(h);
            onSheetHeight?.(h);
          }
        }}
        testID="pin-info-card-sheet"
        {...({
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': titleId,
          'aria-describedby': descId,
          tabIndex: -1,
        } as any)}
        style={[
          st.sheet,
          {
            position: 'fixed' as any,
            paddingBottom: 'calc(16px + env(safe-area-inset-bottom, 0px))' as any,
            opacity: reducedMotion ? animProgress : 1,
            transform: [{ translateY }],
          },
        ]}
      >
        {cardInner}
      </Animated.View>,
      document.body
    );
  }

  // ---- NATIVE iOS & ANDROID BOTTOM SHEET (Modal at screen root, content-sized) ----
  const nativeTranslateY = reducedMotion
    ? 0
    : Animated.add(
        animProgress.interpolate({ inputRange: [0, 1], outputRange: [300, 0] }),
        dragY
      );

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={() => dismiss(true)}
      statusBarTranslucent
    >
      <View style={st.nativeBackdropWrap}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={() => dismiss(true)}
          accessibilityLabel="Close place details"
        />
        <Animated.View
          {...panResponder.panHandlers}
          accessibilityViewIsModal
          onLayout={(e) => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 40) onSheetHeight?.(h);
          }}
          testID="pin-info-card-sheet"
          style={[
            st.sheet,
            {
              paddingBottom: 16 + Math.max(0, insets.bottom),
              opacity: reducedMotion ? animProgress : 1,
              transform: [{ translateY: nativeTranslateY }],
            },
          ]}
        >
          {cardInner}
        </Animated.View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  nativeBackdropWrap: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  popover: {
    width: 320,
    zIndex: 2500,
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(17,17,17,0.08)',
    borderWidth: 1,
    borderRadius: 16,
    padding: 16,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 8px 28px rgba(17,17,17,0.16), 0 2px 6px rgba(17,17,17,0.08)', outlineStyle: 'none' } as any)
      : {}),
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    width: '100%' as any,
    zIndex: 2500,
    backgroundColor: '#FFFFFF',
    borderColor: 'rgba(17,17,17,0.08)',
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 8,
    paddingHorizontal: 16,
    paddingBottom: 16,
    shadowColor: '#111111',
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.14,
    shadowRadius: 24,
    elevation: 12,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 -4px 24px rgba(17,17,17,0.14)', boxSizing: 'border-box', outlineStyle: 'none' } as any)
      : {}),
  },
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 999,
    backgroundColor: '#767A80',
    marginBottom: 12,
  },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  categoryCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, minWidth: 0 },
  title: {
    fontFamily: Platform.OS === 'web' ? "'Plus Jakarta Sans', Inter, sans-serif" : 'PlusJakartaSans-Bold',
    fontSize: 18,
    lineHeight: 24,
    fontWeight: '700',
    color: '#111111',
    ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere', wordBreak: 'break-word' } as any) : {}),
  },
  meta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', marginTop: 2 },
  category: {
    fontFamily: Platform.OS === 'web' ? 'Inter, sans-serif' : 'Inter-SemiBold',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  walk: {
    fontFamily: Platform.OS === 'web' ? 'Inter, sans-serif' : 'Inter-Regular',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
    color: '#5F6368',
  },
  lines: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 },
  line: {
    minWidth: 24,
    minHeight: 24,
    paddingHorizontal: 6,
    borderRadius: 999,
    backgroundColor: '#111111',
    alignItems: 'center',
    justifyContent: 'center',
  },
  singleLine: { width: 24, paddingHorizontal: 0 },
  lineText: {
    fontFamily: Platform.OS === 'web' ? 'Inter, sans-serif' : 'Inter-Bold',
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  close: {
    width: 44,
    height: 44,
    flexShrink: 0,
    borderRadius: 22,
    marginTop: -8,
    marginBottom: -8,
    marginRight: -10,
    marginLeft: -8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  closePressed: { backgroundColor: '#E6E7EA' },
  directions: {
    alignSelf: 'stretch',
    minHeight: 48,
    height: 48,
    marginTop: 16,
    paddingHorizontal: 20,
    borderRadius: 999,
    backgroundColor: '#FF5A4A',
    borderWidth: 2,
    borderColor: 'transparent',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  directionsPressed: { backgroundColor: '#FF5A4A', borderColor: '#111111' },
  directionsText: {
    fontFamily: Platform.OS === 'web' ? 'Inter, sans-serif' : 'Inter-Bold',
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '700',
    color: '#111111',
  },
  directionsDisabled: { backgroundColor: '#F2F3F5' },
  directionsDisabledText: { color: '#5F6368' },
  helper: {
    marginTop: 8,
    textAlign: 'center',
    fontFamily: Platform.OS === 'web' ? 'Inter, sans-serif' : 'Inter-Regular',
    fontSize: 14,
    lineHeight: 20,
    color: '#5F6368',
  },
  error: {
    marginTop: 8,
    textAlign: 'center',
    fontFamily: Platform.OS === 'web' ? 'Inter, sans-serif' : 'Inter-Regular',
    fontSize: 14,
    lineHeight: 20,
    color: '#111111',
  },
});

export default PinInfoCard;
