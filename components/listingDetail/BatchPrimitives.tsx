import React from 'react';
import { Platform, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { APT_D3, APT_D3_CARD_SHADOW, APT_D3_FONT_BODY, APT_D3_FONT_DISPLAY, apartmentDetailD3 } from './apartmentDetailD3';

export const TAP = Platform.OS === 'android' ? 48 : 44;
export const ripple = Platform.OS === 'android' ? { color: 'rgba(17,17,17,0.12)' } : undefined;
export const DISPLAY = APT_D3_FONT_DISPLAY;
export const BODY = APT_D3_FONT_BODY;

export function BatchCard({ children, isDark, desktop, testID, style }: { children: React.ReactNode; isDark?: boolean; desktop?: boolean; testID?: string; style?: StyleProp<ViewStyle> }) {
  const P = apartmentDetailD3(!!isDark);
  return (
    <View style={[st.shadow, { backgroundColor: P.card }]} testID={testID}>
      <View style={[st.card, { backgroundColor: P.card, borderColor: P.border, padding: desktop ? 20 : 16 }, style]}>{children}</View>
    </View>
  );
}

export function SpotlightBadge({ label = 'Area Spotlight' }: { label?: string }) {
  return (
    <View style={st.badge} testID="as-badge">
      <Text style={st.badgePi}>π</Text>
      <Text style={st.badgeText}>{label}</Text>
    </View>
  );
}

const MTA: Record<string, [string, string]> = {
  L: ['#595B5E', '#FFFFFF'], S: ['#595B5E', '#FFFFFF'],
  G: ['#2E7D32', '#FFFFFF'], '4': ['#007A33', '#FFFFFF'], '5': ['#007A33', '#FFFFFF'], '6': ['#007A33', '#FFFFFF'],
  N: ['#FFB000', '#111111'], Q: ['#FFB000', '#111111'], R: ['#FFB000', '#111111'], W: ['#FFB000', '#111111'],
  A: ['#0039A6', '#FFFFFF'], C: ['#0039A6', '#FFFFFF'], E: ['#0039A6', '#FFFFFF'],
  '1': ['#C8102E', '#FFFFFF'], '2': ['#C8102E', '#FFFFFF'], '3': ['#C8102E', '#FFFFFF'],
  B: ['#FF6319', '#111111'], D: ['#FF6319', '#111111'], F: ['#FF6319', '#111111'], M: ['#FF6319', '#111111'],
  J: ['#7A4E24', '#FFFFFF'], Z: ['#7A4E24', '#FFFFFF'], '7': ['#9B2A91', '#FFFFFF'],
};

export function mtaColors(line: string): [string, string] {
  return MTA[line] || ['#595B5E', '#FFFFFF'];
}

export function MtaBullets({ lines, max = 2, testID }: { lines: string[]; max?: number; testID?: string }) {
  const uniq = [...new Set(lines.filter(Boolean))];
  if (!uniq.length) return null;
  const shown = uniq.slice(0, max);
  const more = uniq.length - shown.length;
  const label = 'Nearby subway lines ' + shown.join(' and ') + (more ? ', plus ' + more + ' more' : '');
  return (
    <View style={st.bullets} accessible accessibilityRole="image" accessibilityLabel={label} testID={testID}>
      {shown.map((l) => {
        const [bg, ink] = mtaColors(l);
        return <View key={l} style={[st.bullet, { backgroundColor: bg }]}><Text style={[st.bulletText, { color: ink }]}>{l}</Text></View>;
      })}
      {more ? <View style={[st.bullet, st.more]}><Text style={[st.bulletText, { color: '#111111' }]}>+{more}</Text></View> : null}
    </View>
  );
}

const st = StyleSheet.create({
  shadow: { borderRadius: 16, ...APT_D3_CARD_SHADOW },
  card: { borderRadius: 16, borderWidth: 1, overflow: 'hidden' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingHorizontal: 11, borderRadius: 999, backgroundColor: APT_D3.piAmber, borderWidth: 1, borderColor: '#FF5A4A', alignSelf: 'flex-start' },
  badgePi: { ...DISPLAY, fontSize: 17, fontWeight: '800', color: '#C62F28' },
  badgeText: { ...DISPLAY, fontSize: 14, fontWeight: '800', color: '#C62F28' },
  bullets: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  bullet: { minWidth: 24, height: 24, paddingHorizontal: 4, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  more: { backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#111111' },
  bulletText: { ...BODY, fontSize: 14, lineHeight: 17, fontWeight: '800' },
});
