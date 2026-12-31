import React, { useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { HostRenterGender } from '../HostRenterGender';

const INTER = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;

/**
 * Spec 09 addendum (Dec 29): thread-header context lines.
 * mode stack: mobile web / native. Full-width sub-row, left edge aligned with the name,
 *   right edge inset 16. Line A listing (Inter 14/500 #C62F28, one line, ellipsis),
 *   Line B gender (verbatim HostRenterGender, Inter 14/400 #5F6368, wraps, never truncates).
 * mode desktop: one subtitle line Listing + separator + gender; listing truncates first.
 *   Falls back to the stacked layout when the pane is narrower than the combined width.
 */
export function ThreadContextLines({
  mode,
  listingText,
  onListingPress,
  listingTestID,
  subtitle,
  renterId,
  indent = 0,
  subRow = true,
}: {
  mode: 'stack' | 'desktop';
  listingText?: string | null;
  onListingPress?: () => void;
  listingTestID?: string;
  subtitle?: string | null;
  renterId?: string | null;
  indent?: number;
  subRow?: boolean;
}) {
  const [genderText, setGenderText] = useState<string | null>(null);
  const [boxW, setBoxW] = useState(0);
  const [listW, setListW] = useState(0);
  const [genW, setGenW] = useState(0);

  const lineA = listingText || subtitle || '';
  const isListing = !!listingText;
  const sep = '  \u00b7  ';
  const fits = !genderText || !lineA || boxW === 0 || listW === 0 || genW === 0 || listW + genW <= boxW + 1;
  const stacked = mode === 'stack' || !fits;

  const gender = renterId ? (
    <HostRenterGender
      renterId={renterId}
      onText={setGenderText}
      style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#5F6368', fontFamily: INTER, flexShrink: 0 }}
    />
  ) : null;

  const aStyle = isListing
    ? { fontSize: 14, lineHeight: 20, fontWeight: '400' as const, color: '#4A4F55', fontFamily: INTER }
    : { fontSize: 14, lineHeight: 20, color: '#5F6368', fontFamily: INTER };

  const listingNode = lineA ? (
    isListing && onListingPress ? (
      <Pressable accessibilityRole="link" onPress={onListingPress} testID={listingTestID} style={{ minWidth: 0, flexShrink: 1, maxWidth: '100%', alignSelf: 'flex-start' }}>
        <Text numberOfLines={1} ellipsizeMode="tail" style={aStyle}>{lineA}</Text>
      </Pressable>
    ) : (
      <Text testID={isListing ? listingTestID : undefined} numberOfLines={1} ellipsizeMode="tail" style={aStyle}>{lineA}</Text>
    )
  ) : null;

  if (stacked) {
    if (!lineA && !genderText) {
      return <View style={{ height: 0, overflow: 'hidden' }}>{gender}</View>;
    }
    return (
      <View
        testID={listingTestID || "thread-context-subrow"}
        style={subRow ? { paddingLeft: indent, paddingRight: 16, paddingBottom: 8, gap: 2, width: '100%' } : { gap: 2, minWidth: 0 }}
      >
        {listingNode}
        {gender}
      </View>
    );
  }

  return (
    <View
      testID={listingTestID || "thread-context-desktop"}
      onLayout={(e) => setBoxW(e.nativeEvent.layout.width)}
      style={{ flexDirection: 'row', alignItems: 'center', minWidth: 0, width: '100%' }}
    >
      {lineA ? (
        isListing && onListingPress ? (
          <Pressable accessibilityRole="link" onPress={onListingPress} testID={listingTestID} style={{ minWidth: 0, flexShrink: 1 }}>
            <Text numberOfLines={1} ellipsizeMode="tail" style={aStyle}>{lineA}</Text>
          </Pressable>
        ) : (
          <Text testID={isListing ? listingTestID : undefined} numberOfLines={1} ellipsizeMode="tail" style={[aStyle, { flexShrink: 1, minWidth: 0 }]}>{lineA}</Text>
        )
      ) : null}
      {genderText && lineA ? (
        <Text style={{ fontSize: 14, lineHeight: 20, color: '#5F6368', fontFamily: INTER, flexShrink: 0 }}>{sep}</Text>
      ) : null}
      {gender}
      <Text
        aria-hidden
        onLayout={(e) => setListW(e.nativeEvent.layout.width)}
        style={{ position: 'absolute', opacity: 0, left: 0, top: 0, fontSize: 14, lineHeight: 20, fontWeight: isListing ? '500' : '400', fontFamily: INTER }}
      >
        {lineA}
      </Text>
      <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', opacity: 0, left: 0, top: 0 }} pointerEvents="none">
        {genderText ? (
          <Text onLayout={(e) => setGenW(e.nativeEvent.layout.width)} style={{ fontSize: 14, lineHeight: 20, fontFamily: INTER }}>
            {sep + genderText}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** Spec day divider labels: Today, Yesterday, Mon (within the week), Dec 21. */
export function dayDividerLabel(input: string | number | Date): string {
  const d = new Date(input);
  if (isNaN(d.getTime())) return '';
  const now = new Date();
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(now) - start(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-US', sameYear ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
}

export function sameDay(a: string | number | Date, b: string | number | Date): boolean {
  const x = new Date(a); const y = new Date(b);
  return x.getFullYear() === y.getFullYear() && x.getMonth() === y.getMonth() && x.getDate() === y.getDate();
}
