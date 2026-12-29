import React from 'react';
import { SaveHeartIcon } from './SaveHeartIcon';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { getRhomeColors, getSubwayColor, type RhomeThemeMode } from '../../theme/rhomeTokens';
import { XIcon } from './LucideIcons';

const FONT_BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const FONT_DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const SHADOW = Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {};

/** Sentence-case listing type pill. */
export function ListingTypeTag({
  label,
  mode = 'light',
  variant = 'default',
}: {
  label: string;
  mode?: RhomeThemeMode;
  /** A1: frosted white pill on the photo. R1: black "ROOMMATE" pill on the photo. */
  variant?: 'default' | 'photoFrosted' | 'photoDark';
}) {
  const c = getRhomeColors(mode);
  if (variant === 'photoFrosted') {
    return (
      <View style={[s.typeTag, s.typeTagPhoto, { backgroundColor: 'rgba(255,255,255,0.93)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)' }]}>
        <Text style={[s.typeTagText, s.typeTagPhotoText, { color: '#111111' }]} numberOfLines={1}>{label}</Text>
      </View>
    );
  }
  if (variant === 'photoDark') {
    return (
      <View style={[s.typeTag, s.typeTagPhoto, { backgroundColor: '#111111', borderWidth: 1, borderColor: '#111111' }]}>
        <Text style={[s.typeTagText, s.typeTagPhotoText, { color: '#FFFFFF', letterSpacing: 0.6 }]} numberOfLines={1}>{label}</Text>
      </View>
    );
  }
  return (
    <View style={[s.typeTag, { backgroundColor: c.surface2 }]}>
      <Text style={[s.typeTagText, { color: c.ink }]} numberOfLines={1}>{label}</Text>
    </View>
  );
}

/** Circular Save button floating on listing photos. */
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
        { backgroundColor: c.surface },
      ]}
    >
      <SaveHeartIcon saved={saved} size={19} color={c.ink} />
    </Pressable>
  );
}

/** Official MTA colored subway line bullets paired with commute text. */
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
        <Text style={[s.commuteText, { color: c.muted }]} numberOfLines={1}>{commuteText}</Text>
      ) : null}
    </View>
  );
}

/** Rounded attribute chips. */
export function AttributeChips({ items, mode = 'light' }: { items: string[]; mode?: RhomeThemeMode }) {
  const c = getRhomeColors(mode);
  const clean = items.filter(Boolean).slice(0, 4);
  if (!clean.length) return null;
  return (
    <View style={s.chipRow}>
      {clean.map((txt, i) => (
        <View key={i} style={[s.chip, { backgroundColor: c.surface2 }]}>
          <Text style={[s.chipText, { color: c.ink }]} numberOfLines={1}>{txt}</Text>
        </View>
      ))}
    </View>
  );
}

/** 2-action footer bar: Pass + Interested (roommate) OR Pass + Message host (listing). */
export function CardFooterActions({
  primaryLabel,
  onPass,
  onPrimary,
  passLabel = 'Pass',
  disabled = false,
  mode = 'light',
  passTestID,
  primaryTestID,
  compact = false,
}: {
  primaryLabel: string;
  onPass: () => void;
  onPrimary: () => void;
  passLabel?: string;
  disabled?: boolean;
  mode?: RhomeThemeMode;
  passTestID?: string;
  primaryTestID?: string;
  compact?: boolean;
}) {
  const c = getRhomeColors(mode);
  return (
    <View style={[s.footer, compact && { paddingHorizontal: 6, gap: 6 }, { borderTopColor: c.rule }]}>
      <Pressable
        onPress={onPass}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={passLabel}
        testID={passTestID}
        style={({ pressed }) => [
          s.passBtn,
          compact && { paddingHorizontal: 4, gap: 2 },
          { backgroundColor: c.surface2, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 },
        ]}
      >
        {compact ? null : <XIcon size={15} color={c.ink} />}
        <Text style={[s.passText, compact && { fontSize: 13 }, { color: c.ink }]} numberOfLines={1}>{passLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onPrimary}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={primaryLabel}
        testID={primaryTestID}
        style={({ pressed }) => [
          s.primaryBtn,
          compact && { paddingHorizontal: 4 },
          { backgroundColor: pressed ? c.coralPressed : c.coral, opacity: disabled ? 0.5 : 1 },
        ]}
      >
        <Text style={[s.primaryText, compact && { fontSize: 13 }, { color: c.onCoral }]} numberOfLines={1}>{primaryLabel}</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  typeTag: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    alignSelf: 'flex-start',
  },
  typeTagText: {
    fontSize: 14,
    fontWeight: '600',
    ...FONT_BODY,
  },
  saveBtn: {
    position: 'absolute' as any,
    top: 10,
    right: 10,
    width: 44,
    height: 44,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
    ...SHADOW,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  transitRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
  },
  typeTagPhoto: {
    minHeight: 30,
    paddingHorizontal: 12,
    justifyContent: 'center',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.16)' } as any) : { shadowColor: '#111111', shadowOpacity: 0.16, shadowRadius: 4, shadowOffset: { width: 0, height: 1 }, elevation: 1 }),
  },
  typeTagPhotoText: {
    fontWeight: '700',
  },
  subwayBullet: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subwayText: {
    fontSize: 14,
    fontWeight: '700',
    ...FONT_DISPLAY,
  },
  commuteText: {
    fontSize: 14,
    fontWeight: '500',
    marginLeft: 2,
    fontVariantNumeric: 'tabular-nums',
    ...FONT_BODY,
  },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  chipText: {
    fontSize: 14,
    fontWeight: '600',
    ...FONT_BODY,
  },
  footer: {
    flexDirection: 'row',
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  passBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  passText: {
    fontSize: 14,
    fontWeight: '600',
    ...FONT_BODY,
  },
  primaryBtn: {
    flex: 1.6,
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  primaryText: {
    fontSize: 14,
    fontWeight: '600',
    ...FONT_BODY,
  },
});
