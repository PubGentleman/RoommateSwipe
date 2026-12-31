/** CTO-245: lightweight motion for Offer links (spec section 8). Uses React Native's built-in Animated; no new dependency. */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, Platform, StyleSheet, View, Text as RNText, TextProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';

const NATIVE = Platform.OS !== 'web';

export const OFFER_HEAD = Platform.OS === 'web' ? "'Plus Jakarta Sans', Inter, system-ui, sans-serif" : 'PlusJakartaSans-Bold';

/** Text in the spec fonts: Plus Jakarta Sans 800 headings, Inter body; mono styles keep their own font. */
const HeadingCtx = React.createContext(false);

export const OfferText = React.forwardRef<any, TextProps>(function OfferText({ style, ...rest }, ref) {
  const flat: any = StyleSheet.flatten(style) || {};
  const inHeading = React.useContext(HeadingCtx);
  let font: any;
  const heading = flat.fontFamily === OFFER_HEAD || flat.fontFamily === 'PlusJakartaSans-Bold' || (inHeading && !flat.fontFamily);
  if (heading) {
    font = Platform.OS === 'web' ? { fontFamily: OFFER_HEAD, fontWeight: '800' } : { fontFamily: 'PlusJakartaSans-Bold' };
  } else if (flat.fontFamily) {
    font = null;
  } else if (Platform.OS === 'web') {
    font = { fontFamily: "'Inter', system-ui, sans-serif" };
  } else {
    const w = String(flat.fontWeight || '400');
    font = { fontFamily: w === 'bold' || Number(w) >= 700 ? 'Inter-Bold' : Number(w) >= 600 ? 'Inter-SemiBold' : 'Inter-Regular' };
  }
  const el = <RNText ref={ref} {...rest} style={[font, style, Platform.OS === 'web' && font?.fontWeight ? { fontWeight: '800' } : null]} />;
  if (heading && !inHeading) return <HeadingCtx.Provider value={true}>{el}</HeadingCtx.Provider>;
  return el;
});

function initialReduced(): boolean {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

/** null until the native setting has been read, so motion never starts before we know the preference. */
export function useOfferReducedMotion(): boolean | null {
  const [reduced, setReduced] = useState<boolean | null>(() => (Platform.OS === 'web' ? initialReduced() : null));
  useEffect(() => {
    let alive = true;
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const on = () => setReduced(mq.matches);
      on();
      if (mq.addEventListener) mq.addEventListener('change', on);
      else (mq as any).addListener?.(on);
      return () => {
        if (mq.removeEventListener) mq.removeEventListener('change', on);
        else (mq as any).removeListener?.(on);
      };
    }
    AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (alive) setReduced(!!v); }).catch(() => { if (alive) setReduced(false); });
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (v: boolean) => setReduced(!!v));
    return () => { alive = false; (sub as any)?.remove?.(); };
  }, []);
  return reduced;
}

function useRun(duration: number, key: unknown = 0, delay = 0) {
  const reduced = useOfferReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced === null) return;
    v.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(reduced ? 0 : delay),
      Animated.timing(v, { toValue: 1, duration: reduced ? Math.min(duration, 100) : duration, easing: Easing.out(Easing.ease), useNativeDriver: NATIVE }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [reduced, key, duration, delay, v]);
  return { v, reduced: reduced !== false };
}

type MotionProps = { children?: React.ReactNode; style?: any; [k: string]: any };

/** Landing card: rises 16px and fades in, 280ms ease-out. Replays once the data has loaded. */
export function OfferCardIn({ children, style, ready = true, ...rest }: MotionProps & { ready?: boolean }) {
  const { v, reduced } = useRun(280, ready);
  return (
    <Animated.View {...rest} style={[style, { opacity: v, transform: [{ translateY: reduced ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Badge scales 0.8 -> 1, 240ms, after 80ms. */
export function OfferBadgeIn({ children, style, ready = true, ...rest }: MotionProps & { ready?: boolean }) {
  const { v, reduced } = useRun(240, ready, 80);
  return (
    <Animated.View {...rest} style={[style, { opacity: reduced ? v : 1, transform: [{ scale: reduced ? 1 : v.interpolate({ inputRange: [0, 1], outputRange: [0.8, 1] }) }] }]}>
      {children}
    </Animated.View>
  );
}

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** Success check draws in over 220ms. */
export function OfferDrawnCheck({ color = '#111111', size = 30 }: { color?: string; size?: number }) {
  const reduced = useOfferReducedMotion();
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced === null) return;
    v.setValue(0);
    // strokeDashoffset can't use the native driver.
    const a = Animated.timing(v, { toValue: 1, duration: reduced ? 100 : 220, easing: Easing.out(Easing.ease), useNativeDriver: false });
    a.start();
    return () => a.stop();
  }, [reduced, v]);
  const len = 30;
  return (
    <Animated.View style={{ opacity: reduced === false ? 1 : v }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <AnimatedPath d="M20 6L9 17l-5-5" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"
          strokeDasharray={[len, len]}
          strokeDashoffset={reduced === false ? v.interpolate({ inputRange: [0, 1], outputRange: [len, 0] }) : 0} />
      </Svg>
    </Animated.View>
  );
}

const PIECES = Array.from({ length: 24 }, (_, i) => ({
  x: ((i * 37) % 100) / 100,
  drift: ((i * 29) % 60) - 30,
  spin: (i % 2 ? 1 : -1) * (180 + (i % 5) * 70),
  delay: (i % 6) * 0.04,
  color: ['#FF5A4A', '#111111', '#FFFFFF'][i % 3],
  w: i % 3 === 0 ? 8 : 6,
  h: i % 3 === 0 ? 8 : 12,
}));

/** Confetti falls over the photo for 1.2s, then fades. Nothing renders when reduced motion is on. */
export function OfferConfetti({ height = 320 }: { height?: number }) {
  const reduced = useOfferReducedMotion();
  const fall = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (reduced === null) return;
    if (reduced) { setDone(true); return; }
    const a = Animated.sequence([
      Animated.timing(fall, { toValue: 1, duration: 1200, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE }),
      Animated.timing(fade, { toValue: 0, duration: 250, useNativeDriver: NATIVE }),
    ]);
    a.start(({ finished }) => { if (finished) setDone(true); });
    return () => a.stop();
  }, [reduced, fall, fade]);
  if (reduced !== false || done) return null;
  return (
    <View testID="offer-confetti" pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...({ 'aria-hidden': true } as any)}
      style={[StyleSheet.absoluteFill, { overflow: 'hidden' }]}>
      <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade }]}>
        {PIECES.map((p, i) => (
          <Animated.View key={i} style={{
            position: 'absolute', left: (4 + p.x * 92 + '%') as any, top: -16, width: p.w, height: p.h, borderRadius: 1.5, backgroundColor: p.color,
            transform: [
              { translateY: fall.interpolate({ inputRange: [0, Math.max(p.delay, 0.001), 1], outputRange: [0, 0, height * (0.75 + (i % 4) * 0.1)], extrapolate: 'clamp' }) },
              { translateX: fall.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] }) },
              { rotate: fall.interpolate({ inputRange: [0, 1], outputRange: ['0deg', p.spin + 'deg'] }) },
            ],
          }} />
        ))}
      </Animated.View>
    </View>
  );
}

/** Opacity-only fade; re-runs when changeKey changes. */
export function OfferFade({ children, style, ms = 120, changeKey, ...rest }: MotionProps & { ms?: number; changeKey?: unknown }) {
  const { v } = useRun(ms, changeKey);
  return <Animated.View {...rest} style={[style, { opacity: v }]}>{children}</Animated.View>;
}

/** Bottom sheet slides up; desktop dialog only fades its scrim. 200ms. */
export function OfferSheetIn({ children, style, desktop, ...rest }: MotionProps & { desktop?: boolean }) {
  const { v, reduced } = useRun(200);
  return (
    <Animated.View {...rest} style={[style, {
      opacity: v,
      transform: [{ translateY: desktop || reduced ? 0 : v.interpolate({ inputRange: [0, 1], outputRange: [120, 0] }) }],
    }]}>
      {children}
    </Animated.View>
  );
}
