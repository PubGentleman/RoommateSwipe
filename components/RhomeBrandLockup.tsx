import React from 'react';
import { View, Text, Platform } from 'react-native';
import Svg, { Path } from 'react-native-svg';

// D3 Marketplace brand lockup (Errol, Dec 27 2026 5:34 AM ET): coral #FF5A4A rounded-square badge
// (radius ~28% of the badge) with a white geometric house / R emblem, plus a bold "Rhome" wordmark.
// Drawn with react-native-svg so it renders crisply on iOS, Android and web (no PNG).
export const BRAND_CORAL = '#FF5A4A';
export const WORDMARK_ON_LIGHT = '#111827';
export const WORDMARK_ON_DARK = '#FFFFFF';

export function RhomeBrandBadge({ size }: { size: number }) {
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: Math.round(size * 0.28),
        backgroundColor: BRAND_CORAL,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
      }}
    >
      <Svg width={size * 0.64} height={size * 0.64} viewBox="0 0 32 32">
        {/* House outline with a chimney-free pitched roof */}
        <Path
          d="M16 3.2 3.6 13.4a1.4 1.4 0 0 0 1.8 2.1l.9-.75V27a1.8 1.8 0 0 0 1.8 1.8h15.8A1.8 1.8 0 0 0 25.7 27V14.75l.9.75a1.4 1.4 0 0 0 1.8-2.1L16 3.2Z"
          fill="#FFFFFF"
        />
        {/* Door cut out as a coral "R" stem + bowl */}
        <Path d="M11.6 25.6v-8.2a1.2 1.2 0 0 1 1.2-1.2h3.9a3.6 3.6 0 0 1 1.55 6.85l2.05 2.55h-3.05l-1.75-2.3h-1.3v2.3h-2.6Z" fill={BRAND_CORAL} />
        <Path d="M14.2 18.5v2.5h2.4a1.25 1.25 0 0 0 0-2.5h-2.4Z" fill="#FFFFFF" />
      </Svg>
    </View>
  );
}

export function RhomeBrandLockup({
  badgeSize,
  wordmark = true,
  tone = 'onLight',
  stacked = false,
}: {
  badgeSize: number;
  wordmark?: boolean;
  tone?: 'onLight' | 'onDark';
  stacked?: boolean;
}) {
  return (
    <View style={{ flexDirection: stacked ? 'column' : 'row', alignItems: 'center', gap: Math.round(badgeSize * (stacked ? 0.22 : 0.26)) }}>
      <RhomeBrandBadge size={badgeSize} />
      {wordmark ? (
        <Text
          allowFontScaling={false}
          style={{
            fontSize: Math.round(badgeSize * 0.74),
            lineHeight: Math.round(badgeSize * 0.9),
            fontWeight: '800',
            letterSpacing: -0.5,
            color: tone === 'onDark' ? WORDMARK_ON_DARK : WORDMARK_ON_LIGHT,
            ...(Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {}),
          }}
        >
          Rhome
        </Text>
      ) : null}
    </View>
  );
}
