import React from 'react';
import { View, Text, Pressable, Platform, useWindowDimensions, type ViewStyle, type TextStyle } from 'react-native';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { FONT_BODY as WEB_BODY, FONT_DISPLAY as WEB_DISPLAY } from './_shell';

// Native: use the font families registered in App.tsx. Only Plus Jakarta Sans Bold is bundled natively.
const FONT_BODY = Platform.OS === 'web' ? WEB_BODY : { fontFamily: 'Inter-Regular' };
const FONT_DISPLAY = Platform.OS === 'web' ? WEB_DISPLAY : { fontFamily: 'PlusJakartaSans-Bold' };

/**
 * Redesign Batch 3 (public signed-out pages) — shared pieces built from
 * /home/box/shared/roommateswipe/redesign-sweep-1231/batch-3 (BATCH-3-SPEC.md + html mocks).
 */
export const B3 = {
  canvas: '#F2F3F5',
  surface: '#FFFFFF',
  ink: '#111111',
  ink2: '#4A4F55',
  coral: '#FF5A4A',
  link: '#C62F28',
  tint: '#FFF1EF',
  line: 'rgba(17,17,17,0.08)',
  segBg: '#E5E7EB',
  inputBorder: '#CBD0D6',
  chipBorder: '#D1D5DB',
} as const;

export const POSTAL_LINE = 'Always Rhome Inc., 101 Bedford Ave, Suite B402, Brooklyn, NY 11211';

export const B3_PHOTOS = {
  livingRoom: { src: require('../../../assets/images/editorial/nyc-roommates-living-room.jpg'), alt: 'NYC roommates in sunlit apartment' },
  dinner: { src: require('../../../assets/images/editorial/nyc-roommates-dinner.jpg'), alt: 'NYC roommates at dinner' },
  skyline: { src: require('../../../assets/images/editorial/nyc-skyline-golden.jpg'), alt: 'New York City skyline' },
  brownstoneStreet: { src: require('../../../assets/offer/nyc-brownstone-street.jpg'), alt: 'Brooklyn brownstone street' },
  sunlitApartment: { src: require('../../../assets/images/editorial/nyc-brownstone-interior.jpg'), alt: 'Sunlit NYC apartment living room' },
  queens: { src: require('../../../assets/images/editorial/nyc-borough-queens.jpg'), alt: 'Queens, NYC' },
  bronx: { src: require('../../../assets/images/editorial/nyc-borough-bronx.jpg'), alt: 'The Bronx, NYC' },
  statenIsland: { src: require('../../../assets/images/editorial/nyc-borough-staten-island.jpg'), alt: 'Staten Island, NYC' },
  cabs: { src: require('../../../assets/images/editorial/nyc-avenue-cabs.jpg'), alt: 'New York City street' },
} as const;
export type B3Photo = { src: any; alt: string };

export function useB3Width() {
  const { width } = useWindowDimensions();
  return { width, mobile: width < 900, narrow: width <= 340 };
}

/** Page container: max 1180, padding 36/28/56 desktop, 20/16/40 mobile, 14/12/32 at 320. */
export function B3Container({ children, gap, style }: { children: React.ReactNode; gap?: number; style?: ViewStyle }) {
  const { mobile, narrow } = useB3Width();
  return (
    <View
      style={[
        {
          width: '100%',
          maxWidth: 1180,
          marginHorizontal: 'auto' as any,
          paddingTop: mobile ? (narrow ? 14 : 20) : 36,
          paddingHorizontal: mobile ? (narrow ? 12 : 16) : 28,
          paddingBottom: mobile ? (narrow ? 32 : 40) : 56,
          gap: gap ?? (mobile ? 24 : 36),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function B3Display({ children, color, style, level = 1 }: { children: React.ReactNode; color?: string; style?: TextStyle; level?: 1 | 2 }) {
  const { mobile, narrow } = useB3Width();
  const size = narrow ? 28 : mobile ? 34 : 48;
  return (
    <Text role="heading" aria-level={level} style={[{ fontSize: size, lineHeight: Math.round(size * 1.06), fontWeight: '800', letterSpacing: -0.025 * size, color: color ?? B3.ink }, FONT_DISPLAY, style]}>
      {children}
    </Text>
  );
}
export function B3H1({ children, style, level = 1 }: { children: React.ReactNode; style?: TextStyle; level?: 1 | 2 }) {
  const { mobile, narrow } = useB3Width();
  const size = narrow ? 24 : mobile ? 28 : 34;
  return (
    <Text role="heading" aria-level={level} style={[{ fontSize: size, lineHeight: Math.round(size * 1.12), fontWeight: '800', letterSpacing: -0.025 * size, color: B3.ink }, FONT_DISPLAY, style]}>
      {children}
    </Text>
  );
}
export function B3H2({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  const { mobile } = useB3Width();
  const size = mobile ? 22 : 26;
  return (
    <Text role="heading" aria-level={2} style={[{ fontSize: size, lineHeight: Math.round(size * 1.18), fontWeight: '800', letterSpacing: -0.025 * size, color: B3.ink }, FONT_DISPLAY, style]}>
      {children}
    </Text>
  );
}
export function B3H3({ children, style }: { children: React.ReactNode; style?: TextStyle }) {
  return (
    <Text role="heading" aria-level={3} style={[{ fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.475, color: B3.ink }, FONT_DISPLAY, style]}>
      {children}
    </Text>
  );
}
export function B3Lead({ children, style, color }: { children: React.ReactNode; style?: TextStyle; color?: string }) {
  return <Text style={[{ fontSize: 17, lineHeight: 26, color: color ?? B3.ink2 }, FONT_BODY, style]}>{children}</Text>;
}
export function B3Sub({ children, style, color }: { children: React.ReactNode; style?: TextStyle; color?: string }) {
  return <Text style={[{ fontSize: 14, lineHeight: 20, color: color ?? B3.ink2 }, FONT_BODY, style]}>{children}</Text>;
}

function B3WrappingPill({ label, bg, tone, style, testID }: { label: string; bg: string; tone: 'tint' | 'coral' | 'white'; style?: ViewStyle; testID?: string }) {
  const [available, setAvailable] = React.useState(0);
  const [natural, setNatural] = React.useState(0);
  const separator = label.indexOf(' · ');
  const first = separator >= 0 ? label.slice(0, separator) : label;
  const second = separator >= 0 ? label.slice(separator + 3) : '';
  const wrapped = separator >= 0 && available > 0 && natural > 0 && natural + 24 > available;
  const textStyle = [{ fontSize: 14, lineHeight: 18, fontWeight: '700' as const, color: B3.ink, textAlign: 'center' as const, flexShrink: 0 }, FONT_BODY];
  const webText = Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as any) : null;
  return (
    <View
      style={[{ alignSelf: 'stretch', alignItems: 'center', maxWidth: '100%' }, style ? { marginTop: style.marginTop, marginBottom: style.marginBottom } : null]}
      onLayout={(e) => setAvailable(e.nativeEvent.layout.width)}
    >
      <View
        testID={testID}
        style={{ minHeight: 32, maxWidth: '100%', alignSelf: 'center', flexShrink: 1, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: bg, flexDirection: wrapped ? 'column' : 'row', alignItems: 'center', justifyContent: 'center', ...(tone === 'white' ? { borderWidth: 1, borderColor: B3.line } : null) }}
      >
        {separator >= 0 ? (
          <>
            <Text numberOfLines={1} style={[textStyle, webText]}>{first}</Text>
            {!wrapped ? <Text style={[textStyle, { paddingHorizontal: 4 }, webText]}>·</Text> : null}
            <Text numberOfLines={1} style={[textStyle, webText]}>{second}</Text>
          </>
        ) : <Text style={textStyle}>{label}</Text>}
      </View>
      <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', left: 0, top: 0, width: 0, height: 0, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', width: 1000 }}>
          <View style={{ flexDirection: 'row', alignSelf: 'flex-start', flexShrink: 0 }} onLayout={(e) => setNatural(e.nativeEvent.layout.width)}>
            <Text numberOfLines={1} style={[textStyle, webText]}>{first}</Text>
            {separator >= 0 ? (
              <>
                <Text style={[textStyle, { paddingHorizontal: 4 }, webText]}>·</Text>
                <Text numberOfLines={1} style={[textStyle, webText]}>{second}</Text>
              </>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

export function B3Pill({ label, tone = 'tint', style, testID, wrap = false }: { label: string; tone?: 'tint' | 'coral' | 'white'; style?: ViewStyle; testID?: string; wrap?: boolean }) {
  const bg = tone === 'coral' ? B3.coral : tone === 'white' ? B3.surface : B3.tint;
  if (wrap) {
    return <B3WrappingPill label={label} bg={bg} tone={tone} style={style} testID={testID} />;
  }
  return (
    <View testID={testID} style={[{ height: 32, paddingHorizontal: 12, borderRadius: 999, backgroundColor: bg, alignSelf: 'flex-start', flexShrink: 0, justifyContent: 'center', ...(tone === 'white' ? { borderWidth: 1, borderColor: B3.line } : null) }, style]}>
      <Text numberOfLines={1} style={[{ fontSize: 14, fontWeight: '700', color: B3.ink }, FONT_BODY, Platform.OS === 'web' ? ({ whiteSpace: 'nowrap' } as any) : null]}>{label}</Text>
    </View>
  );
}

export type B3BtnVariant = 'primary' | 'outline' | 'dark' | 'inkOutline';

export function B3Button({
  label, onPress, href, variant = 'primary', size = 'md', full, disabled, style, testID, accessibilityRole = 'button',
}: {
  label: string; onPress?: () => void; href?: string; variant?: B3BtnVariant; size?: 'sm' | 'md'; full?: boolean; disabled?: boolean; style?: ViewStyle; testID?: string; accessibilityRole?: 'button' | 'link';
}) {
  const { narrow } = useB3Width();
  const sm = size === 'sm';
  const v: ViewStyle =
    variant === 'primary' ? { backgroundColor: B3.coral }
    : variant === 'outline' ? { backgroundColor: B3.surface, borderWidth: 1.5, borderColor: B3.ink }
    : variant === 'dark' ? { backgroundColor: B3.ink }
    : { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: B3.ink };
  const color = variant === 'dark' ? '#FFFFFF' : B3.ink;
  return (
    <Pressable
      testID={testID}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={label}
      accessibilityState={disabled ? { disabled: true } : undefined}
      disabled={disabled}
      {...(href && Platform.OS === 'web' ? ({ href } as any) : {})}
      onPress={(e: any) => { if (href) { try { e?.preventDefault?.(); } catch { /* no-op */ } } onPress?.(); }}
      style={({ pressed }) => [
        {
          height: sm ? 40 : 48,
          minHeight: sm ? 40 : 48,
          paddingHorizontal: narrow ? 14 : sm ? 16 : 22,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          flexDirection: 'row',
          gap: 8,
          alignSelf: full ? 'stretch' : 'flex-start',
          opacity: pressed ? 0.85 : 1,
          ...(Platform.OS === 'web' ? ({ cursor: disabled ? 'default' : 'pointer' } as any) : {}),
        },
        v,
        style,
      ]}
    >
      <Text style={[{ color, fontSize: sm ? 14 : narrow ? 15 : 16, fontWeight: variant === 'outline' ? '600' : '700', textAlign: 'center' }, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

export function B3Card({ children, style, testID }: { children: React.ReactNode; style?: ViewStyle; testID?: string }) {
  const { narrow } = useB3Width();
  return (
    <View testID={testID} style={[{ backgroundColor: B3.surface, borderRadius: 16, borderWidth: 1, borderColor: B3.line, paddingVertical: narrow ? 18 : 24, paddingHorizontal: narrow ? 14 : 24, gap: 14 }, style]}>
      {children}
    </View>
  );
}

/** Responsive grid: N columns on desktop, 1 column under 900px. */
export function B3Grid({ cols, gap = 18, children, style }: { cols: number; gap?: number; children: React.ReactNode; style?: ViewStyle }) {
  const { mobile } = useB3Width();
  const items = React.Children.toArray(children);
  if (!mobile && Platform.OS === 'web') {
    return (
      <View style={[{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gap, alignItems: 'stretch' } as any, style]}>
        {items.map((c, i) => <View key={i} style={{ display: 'flex', minWidth: 0 }}>{c}</View>)}
      </View>
    );
  }
  if (mobile) {
    return <View style={[{ gap }, style]}>{items.map((c, i) => <View key={i}>{c}</View>)}</View>;
  }
  return (
    <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap, alignItems: 'stretch' }, style]}>
      {items.map((c, i) => (
        <View key={i} style={{ flexBasis: 0, flexGrow: 1, minWidth: `${Math.floor(100 / cols) - 4}%` as any, display: 'flex' as any }}>{c}</View>
      ))}
    </View>
  );
}

export function B3Hero({ photo, minHeight, children, testID }: { photo: B3Photo; minHeight?: number; children: React.ReactNode; testID?: string }) {
  const { mobile } = useB3Width();
  return (
    <View testID={testID} style={{ position: 'relative', borderRadius: 20, overflow: 'hidden', minHeight: minHeight ?? (mobile ? 280 : 360), justifyContent: 'flex-end', borderWidth: 1, borderColor: B3.line, backgroundColor: B3.ink }}>
      <Image source={photo.src} alt={photo.alt} accessibilityLabel={photo.alt} contentFit="cover" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, width: '100%', height: '100%' } as any} />
      <LinearGradient colors={['rgba(17,17,17,0.12)', 'rgba(17,17,17,0.82)']} style={{ width: '100%', padding: mobile ? 22 : 36, paddingHorizontal: mobile ? 18 : 36, gap: 12 }}>
        {children}
      </LinearGradient>
    </View>
  );
}

export function B3CoralBand({ children, style, testID }: { children: React.ReactNode; style?: ViewStyle; testID?: string }) {
  const { mobile } = useB3Width();
  return (
    <View testID={testID} style={[{ backgroundColor: B3.coral, borderRadius: 20, paddingVertical: mobile ? 24 : 36, paddingHorizontal: mobile ? 18 : 32, gap: 14, alignItems: 'flex-start' }, style]}>
      {children}
    </View>
  );
}

export function B3Chip({ label, onPress, href, white, accessibilityLabel, testID }: { label: string; onPress: () => void; href?: string; white?: boolean; accessibilityLabel?: string; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      accessibilityLabel={accessibilityLabel ?? label}
      {...(href && Platform.OS === 'web' ? ({ href } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onPress(); }}
      style={({ pressed }) => ({
        minHeight: 40,
        paddingHorizontal: 14,
        borderRadius: 999,
        borderWidth: white ? 1.5 : 1,
        borderColor: white ? B3.chipBorder : B3.line,
        backgroundColor: white ? B3.surface : B3.canvas,
        justifyContent: 'center',
        opacity: pressed ? 0.8 : 1,
        ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
      })}
    >
      <Text style={[{ fontSize: 14, fontWeight: '600', color: B3.ink }, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

export function B3Link({ label, onPress, href, style, testID }: { label: string; onPress: () => void; href?: string; style?: ViewStyle; testID?: string }) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="link"
      {...(href && Platform.OS === 'web' ? ({ href } as any) : {})}
      onPress={(e: any) => { try { e?.preventDefault?.(); } catch { /* no-op */ } onPress(); }}
      style={[{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }, style]}
    >
      <Text style={[{ color: B3.link, fontWeight: '600', fontSize: 15 }, FONT_BODY]}>{label}</Text>
    </Pressable>
  );
}

export function B3PhotoBox({ photo, height, radius = 20, style }: { photo: B3Photo; height: number; radius?: number; style?: ViewStyle }) {
  return (
    <View style={[{ height, borderRadius: radius, overflow: 'hidden', borderWidth: 1, borderColor: B3.line, backgroundColor: B3.canvas }, style]}>
      <Image source={photo.src} alt={photo.alt} accessibilityLabel={photo.alt} contentFit="cover" style={{ width: '100%', height: '100%' }} />
    </View>
  );
}
