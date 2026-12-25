import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { getRhomeColors, getSubwayColor, type RhomeThemeMode } from '../../theme/rhomeTokens';
import { BookmarkIcon, XIcon } from './LucideIcons';

/** Flat boxed tag: mono 700 uppercase, 1px #111111 border, radius 2, 0 deg tilt, no double rule. */
export function ListingTypeTag({ label, mode = 'light' }: { label: string; mode?: RhomeThemeMode }) {
  const c = getRhomeColors(mode);
  return (
    <View style={[s.typeTag, { borderColor: c.ink, backgroundColor: c.surface }]}>
      <Text style={[s.typeTagText, { color: c.ink }]} numberOfLines={1}>{label.toUpperCase()}</Text>
    </View>
  );
}

/** 44x44 corner Save Bookmark button: outline unsaved, coral fill + ink stroke saved. */
export function SaveBookmarkButton({
  saved,
  onPress,
  label = saved ? 'Remove saved' : 'Save',
  mode = 'light',
  testID,
}: {
  saved: boolean;
  onPress: () => void;
  label?: string;
  mode?: RhomeThemeMode;
  testID?: string;
}) {
  const c = getRhomeColors(mode);
  return (
    <Pressable
      onPress={(e) => { if ((e as any)?.stopPropagation) (e as any).stopPropagation(); onPress(); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: saved }}
      testID={testID}
      style={[
        s.saveBtn,
        { backgroundColor: c.surface, borderColor: c.rule },
      ]}
    >
      <BookmarkIcon size={19} color={c.ink} filled={saved} fillColor={c.coral} />
    </Pressable>
  );
}

/** Official MTA colored subway line bullets paired with mono commute text. */
export function SubwayBullets({
  lines,
  commuteText,
  mode = 'light',
}: {
  lines: string[];
  commuteText?: string | null;
  mode?: RhomeThemeMode;
}) {
  const c = getRhomeColors(mode);
  const unique = Array.from(new Set(lines.map((l) => String(l || '').trim().toUpperCase()).filter(Boolean))).slice(0, 5);
  if (!unique.length && !commuteText) return null;
  return (
    <View style={s.transitRow}>
      {unique.map((ln) => {
        const col = getSubwayColor(ln);
        return (
          <View key={ln} style={[s.subwayBullet, { backgroundColor: col.bg }]}>
            <Text style={[s.subwayText, { color: col.fg }]}>{ln.slice(0, 2)}</Text>
          </View>
        );
      })}
      {commuteText ? (
        <Text style={[s.commuteText, { color: c.muted }]} numberOfLines={1}>{commuteText.toUpperCase()}</Text>
      ) : null}
    </View>
  );
}

/** Flat rectangular attribute chips (radius 2, 1px ink border, mono uppercase). */
export function AttributeChips({ items, mode = 'light' }: { items: string[]; mode?: RhomeThemeMode }) {
  const c = getRhomeColors(mode);
  const clean = items.filter(Boolean).slice(0, 4);
  if (!clean.length) return null;
  return (
    <View style={s.chipRow}>
      {clean.map((txt, i) => (
        <View key={i} style={[s.chip, { borderColor: c.ink, backgroundColor: c.surface }]}>
          <Text style={[s.chipText, { color: c.ink }]} numberOfLines={1}>{txt.toUpperCase()}</Text>
        </View>
      ))}
    </View>
  );
}

/** 2-action footer bar under 1px ink hairline: Pass + Interested (roommate) OR Pass + Message host · Free (listing). */
export function CardFooterActions({
  primaryLabel,
  onPass,
  onPrimary,
  passLabel = 'Pass',
  disabled = false,
  mode = 'light',
  passTestID,
  primaryTestID,
}: {
  primaryLabel: string;
  onPass: () => void;
  onPrimary: () => void;
  passLabel?: string;
  disabled?: boolean;
  mode?: RhomeThemeMode;
  passTestID?: string;
  primaryTestID?: string;
}) {
  const c = getRhomeColors(mode);
  return (
    <View style={[s.footer, { borderTopColor: c.rule }]}>
      <Pressable
        onPress={onPass}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={passLabel}
        testID={passTestID}
        style={({ pressed }) => [
          s.passBtn,
          { backgroundColor: c.surface, borderColor: c.rule, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        ]}
      >
        <XIcon size={15} color={c.ink} />
        <Text style={[s.passText, { color: c.ink }]}>{passLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onPrimary}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={primaryLabel}
        testID={primaryTestID}
        style={({ pressed }) => [
          s.primaryBtn,
          { backgroundColor: pressed ? c.coralPressed : c.coral, borderColor: c.ink, opacity: disabled ? 0.5 : 1 },
        ]}
      >
        <Text style={[s.primaryText, { color: c.onCoral }]} numberOfLines={1}>{primaryLabel}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  typeTag: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 7,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  typeTagText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    ...(Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any) : {}),
  },
  saveBtn: {
    position: 'absolute' as any,
    top: 8,
    right: 8,
    width: 44,
    height: 44,
    borderWidth: 1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: 'none' } as any) : {}),
  },
  transitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  subwayBullet: {
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subwayText: {
    fontSize: 11,
    fontWeight: '700',
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {}),
  },
  commuteText: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.3,
    marginLeft: 2,
    ...(Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace", fontVariantNumeric: 'tabular-nums' } as any) : {}),
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  chip: {
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  chipText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
    ...(Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any) : {}),
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    padding: 8,
    borderTopWidth: 1,
  },
  passBtn: {
    flex: 1,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: 'none' } as any) : {}),
  },
  passText: {
    fontSize: 13.5,
    fontWeight: '600',
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {}),
  },
  primaryBtn: {
    flex: 1.6,
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: 'none' } as any) : {}),
  },
  primaryText: {
    fontSize: 13.5,
    fontWeight: '600',
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {}),
  },
});
