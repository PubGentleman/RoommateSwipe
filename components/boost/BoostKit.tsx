/**
 * CTO-66: shared pieces for the renter boost UI, built to Designer's 10-boost spec (BOOST-SPEC.md, boost.css).
 * Tokens and sizes come from the spec; no visual choices are made here.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, useWindowDimensions, type StyleProp, type ViewStyle, type TextStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { BOOST_COPY } from '../../constants/boostDraftStrings';

export const T = {
  canvas: '#F2F3F5',
  card: '#FFFFFF',
  line: 'rgba(17,17,17,0.08)',
  tint: '#FFF6F5',
  tintLine: 'rgba(255,90,74,0.35)',
  coral: '#FF5A4A',
  ink: '#111111',
  ink2: '#3C4043',
  sub: '#5F6368',
  link: '#C62F28',
  track: '#E6E8EC',
  before: '#8A8F98',
  handle: '#D5D7DC',
  scrim: 'rgba(17,17,17,0.48)',
  pillBg: '#F2F3F5',
} as const;

const web = Platform.OS === 'web';
export const DISPLAY: TextStyle = web
  ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif", fontWeight: '800' } as any)
  : { fontFamily: 'PlusJakartaSans-Bold', fontWeight: '800' };
export const BODY: TextStyle = web ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : { fontFamily: 'Inter-Regular' };
export const BODY_600: TextStyle = web ? ({ fontFamily: "'Inter', system-ui, sans-serif", fontWeight: '600' } as any) : { fontFamily: 'Inter-SemiBold', fontWeight: '600' };
export const BODY_700: TextStyle = web ? ({ fontFamily: "'Inter', system-ui, sans-serif", fontWeight: '700' } as any) : { fontFamily: 'Inter-Bold', fontWeight: '700' };

export function useBoostLayout() {
  const { width } = useWindowDimensions();
  return { width, desktop: web && width >= 768, narrow: width < 340 };
}

export const cardShadow: ViewStyle = web
  ? ({ boxShadow: '0 1px 2px rgba(17,17,17,.04), 0 6px 18px rgba(17,17,17,.06)' } as any)
  : { shadowColor: '#111111', shadowOpacity: 0.06, shadowRadius: 18, shadowOffset: { width: 0, height: 6 }, elevation: 2 };

export function Bolt({ size = 24, color = T.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
      <Path d="M13.2 2.5 4.8 13.4h5.9l-1.1 8.1 8.6-11.2h-6z" fill={color} stroke={color} strokeWidth={1.2} strokeLinejoin="round" />
    </Svg>
  );
}

export function Check({ size = 16, color = T.ink }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path d="M5 12.5l4.5 4.5L19 7.5" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function BoltTile({ size = 44, radius = 14, bolt = 24 }: { size?: number; radius?: number; bolt?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: radius, backgroundColor: T.coral, alignItems: 'center', justifyContent: 'center' }}>
      <Bolt size={bolt} />
    </View>
  );
}

type BtnKind = 'coral' | 'ink' | 'outline' | 'disabled';
export function BBtn({
  label, onPress, kind = 'coral', height = 48, icon, style, testID, disabled,
}: { label: string; onPress?: () => void; kind?: BtnKind; height?: number; icon?: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string; disabled?: boolean }) {
  const off = kind === 'disabled' || disabled;
  const bg = off ? T.track : kind === 'coral' ? T.coral : kind === 'ink' ? T.ink : T.card;
  const fg = off ? T.sub : kind === 'ink' ? '#FFFFFF' : T.ink;
  return (
    <Pressable
      testID={testID}
      onPress={off ? undefined : onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off }}
      style={[{
        height, borderRadius: 999, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
        gap: 8, paddingHorizontal: 20, borderWidth: kind === 'outline' && !off ? 1.5 : 0, borderColor: T.ink,
      }, style]}
    >
      {icon}
      <Text style={[BODY_700, { fontSize: 16, color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, style, tint, testID }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; tint?: boolean; testID?: string }) {
  return (
    <View testID={testID} style={[k.card, tint && k.tint, style]}>
      {children}
    </View>
  );
}

export function SectionHead({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={k.sech}>
      <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 20, lineHeight: 26, color: T.ink, letterSpacing: -0.3 }]}>{title}</Text>
      {right}
    </View>
  );
}

export function Bar({ fraction, height = 8, color = T.coral }: { fraction: number; height?: number; color?: string }) {
  const pct = Math.max(0, Math.min(1, fraction)) * 100;
  return (
    <View style={{ height, borderRadius: 999, backgroundColor: T.track, overflow: 'hidden', width: '100%' }}>
      <View style={{ height, width: `${pct}%`, backgroundColor: color, borderRadius: 999 }} />
    </View>
  );
}

export function Ring({ fraction, size, children }: { fraction: number; size: number; children?: React.ReactNode }) {
  const stroke = 9;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={{ position: 'absolute' }}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={T.track} strokeWidth={stroke} fill="none" />
        <Circle
          cx={size / 2} cy={size / 2} r={r} stroke={T.coral} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - f)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </Svg>
      {children}
    </View>
  );
}

/** Spec section 4: white "Boosted" badge with coral bolt. */
export function BoostedBadge({ style }: { style?: StyleProp<ViewStyle> }) {
  return (
    <View
      testID="boosted-badge"
      accessible
      accessibilityLabel={BOOST_COPY.badgeA11y}
      style={[k.badge, style]}
    >
      <Bolt size={14} color={T.coral} />
      <Text style={[BODY_600, { fontSize: 14, color: T.ink }]}>{BOOST_COPY.badge}</Text>
    </View>
  );
}

export function Pill({ label, tone = 'neutral', icon }: { label: string; tone?: 'neutral' | 'coral' | 'outline'; icon?: React.ReactNode }) {
  const bg = tone === 'coral' ? T.coral : tone === 'outline' ? T.card : T.pillBg;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 10, borderRadius: 999, backgroundColor: bg, borderWidth: tone === 'outline' ? 1.5 : 0, borderColor: T.ink }}>
      {icon}
      <Text style={[BODY_700, { fontSize: 14, color: T.ink }]}>{label}</Text>
    </View>
  );
}

export const k = StyleSheet.create({
  card: { backgroundColor: T.card, borderRadius: 16, borderWidth: 1, borderColor: T.line, padding: 16, ...cardShadow },
  tint: { backgroundColor: T.tint, borderColor: T.tintLine },
  sech: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 10 },
  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingLeft: 8, paddingRight: 10, borderRadius: 999,
    backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)',
    ...(web
      ? ({ boxShadow: '0 2px 8px rgba(17,17,17,0.18)' } as any)
      : { shadowColor: '#111111', shadowOpacity: 0.18, shadowRadius: 8, shadowOffset: { width: 0, height: 2 }, elevation: 3 }),
  },
});
