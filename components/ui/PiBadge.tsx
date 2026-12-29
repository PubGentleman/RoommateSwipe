import React from 'react';
import { View, Text, Pressable, StyleSheet, Platform, Modal, ScrollView } from 'react-native';
import Svg, { Rect, G, Path } from 'react-native-svg';
import { Feather } from '@expo/vector-icons';
import { rhomeTokens, getRhomeColors, type RhomeThemeMode } from '../../theme/rhomeTokens';
import { XIcon } from './LucideIcons';

const PI_PATH = 'M447.12,274.12 L443.62,277.12 L439.12,281.88 L435.38,286.62 L432.38,291.12 L429.88,295.88 L429.12,296.62 L429.12,297.38 L428.12,298.62 L426.12,302.62 L426.12,303.38 L425.12,304.88 L425.12,305.62 L424.38,306.62 L424.12,307.88 L421.38,314.12 L421.38,315.38 L421.62,315.62 L422.38,315.38 L426.38,315.62 L427.88,314.38 L428.88,312.62 L433.12,307.62 L439.62,301.88 L440.12,301.88 L442.88,299.88 L446.12,298.62 L447.12,297.88 L453.88,295.88 L455.38,295.88 L459.12,294.88 L461.62,294.88 L465.88,294.12 L475.62,293.88 L476.38,294.38 L476.12,303.62 L475.12,313.88 L475.12,319.12 L474.12,326.88 L473.88,332.88 L473.12,336.62 L473.12,339.88 L472.12,344.88 L472.12,347.38 L471.12,351.88 L471.12,353.88 L470.12,357.62 L470.12,359.38 L467.12,372.38 L466.12,374.62 L466.12,375.62 L465.38,377.12 L464.88,379.38 L464.38,379.88 L464.12,381.38 L463.12,382.88 L462.88,384.12 L461.88,386.12 L461.12,386.88 L460.12,389.38 L455.38,396.38 L450.38,401.12 L449.88,401.12 L449.12,401.88 L444.62,404.12 L443.88,404.12 L441.88,405.12 L440.88,405.12 L439.12,406.12 L438.38,406.12 L436.12,407.12 L434.62,408.12 L432.62,410.38 L431.62,413.38 L432.12,420.38 L434.12,426.12 L437.12,430.62 L441.88,434.88 L446.12,436.88 L447.12,436.88 L448.62,437.62 L454.62,438.38 L458.62,438.38 L462.12,437.88 L464.12,436.88 L464.88,436.88 L468.38,434.88 L473.62,429.88 L476.62,425.62 L479.88,419.38 L479.88,418.62 L480.88,416.88 L480.88,416.12 L482.88,410.88 L482.88,409.88 L483.88,407.62 L484.12,405.62 L484.88,404.12 L484.88,402.88 L485.88,400.12 L486.12,397.88 L486.88,396.12 L486.88,394.38 L487.88,391.38 L487.88,389.62 L488.88,385.88 L488.88,383.62 L489.88,378.88 L489.88,375.88 L490.88,369.38 L490.88,364.62 L491.62,358.12 L491.88,347.88 L492.12,347.62 L492.12,343.88 L492.38,343.62 L492.62,335.88 L492.88,335.62 L493.38,296.88 L493.62,294.38 L494.38,293.88 L528.62,293.88 L529.12,294.38 L528.12,302.62 L528.12,306.38 L527.12,313.62 L526.88,320.12 L526.12,325.38 L526.12,329.62 L525.12,338.38 L525.12,343.62 L524.12,353.88 L524.12,360.88 L523.88,361.12 L523.38,377.12 L523.12,377.38 L523.12,395.62 L524.12,401.38 L524.12,403.38 L524.88,405.38 L525.38,408.38 L528.12,415.62 L531.12,421.12 L534.12,425.38 L536.38,427.88 L541.12,431.88 L546.62,434.88 L547.38,434.88 L549.62,435.88 L554.62,436.88 L563.38,436.62 L570.12,434.88 L576.12,431.88 L581.38,427.88 L584.88,424.12 L588.62,419.12 L592.88,411.88 L594.12,408.62 L594.88,407.62 L594.88,406.88 L595.88,405.38 L598.88,395.62 L598.88,393.88 L599.88,390.12 L600.38,381.38 L599.62,380.88 L595.38,380.88 L594.88,381.38 L592.88,388.12 L591.12,392.12 L588.62,396.12 L584.12,400.88 L581.12,402.88 L578.38,404.12 L573.88,405.12 L568.62,405.12 L565.62,404.12 L564.62,404.12 L559.88,401.12 L556.12,396.62 L553.88,392.12 L553.88,391.38 L553.12,390.12 L552.88,388.38 L551.88,385.88 L551.88,384.12 L550.88,379.62 L550.88,376.12 L550.12,369.62 L549.88,338.62 L550.12,338.38 L550.12,332.12 L550.38,331.88 L550.62,324.38 L550.88,324.12 L550.88,318.62 L551.88,311.38 L551.88,307.38 L552.88,302.12 L552.88,299.38 L553.62,294.62 L554.38,293.88 L598.88,293.88 L599.38,293.62 L599.38,262.38 L598.88,262.12 L484.38,262.12 L474.88,263.12 L465.38,265.12 L463.88,265.88 L459.38,267.12 L458.38,267.88 L454.88,269.12 Z';

export const PI_POWERED_LABEL = 'Pi · Powered by Grok/xAI';

/**
 * Direction 3 flat amber Pi badge (#FFB000, ink π, rounded, no ink outline).
 * Zero PI_ACCENT, zero glow, zero gradient.
 */
export function PiBadge({ size = 24, mode = 'light' }: { size?: number; mode?: RhomeThemeMode }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 32 32" accessibilityLabel="Pi, powered by Grok/xAI">
      <Rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="8"
        ry="8"
        fill={rhomeTokens.piBadge.fill}
        stroke="#FF5A4A"
        strokeWidth={1}
      />
      <G transform="translate(-26.1905 -17.6802) scale(0.082524)">
        <G transform="translate(-76.225 5.331) scale(1.15)">
          <Path fill={rhomeTokens.piBadge.glyphColor} fillRule="evenodd" d={PI_PATH} />
        </G>
      </G>
    </Svg>
  );
}

/** Soft amber Pi trigger strip shown inside Discover / Roommate / Listing cards. */
export function PiTriggerStrip({
  title,
  subtitle = PI_POWERED_LABEL,
  onPress,
  mode = 'light',
  testID,
  variant = 'default',
}: {
  title: string;
  subtitle?: string;
  onPress: () => void;
  mode?: RhomeThemeMode;
  testID?: string;
  /** R1 Clean Profile: warm strip with hairline border, 34px Pi tile and a chevron. */
  variant?: 'default' | 'r1';
}) {
  const c = getRhomeColors(mode);
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={`${title}. ${subtitle}`}
      style={({ pressed }) => [
        s.strip,
        { backgroundColor: mode === 'dark' ? 'rgba(255,90,74,0.14)' : '#FFE9E6', opacity: pressed ? 0.85 : 1 },
        variant === 'r1' && mode !== 'dark' ? s.stripR1 : null,
      ]}
    >
      <PiBadge size={variant === 'r1' ? 34 : 24} mode={mode} />
      <View style={s.stripText}>
        <Text style={[s.stripTitle, { color: c.ink }]} numberOfLines={1}>{title}</Text>
        <Text style={[s.stripSub, { color: mode === 'dark' ? '#FF8B7F' : '#C62F28' }, variant === 'r1' && mode !== 'dark' ? { color: '#C62F28', fontWeight: '600' } : null]} numberOfLines={1}>{subtitle}</Text>
      </View>
      {variant === 'r1' ? <Feather name="chevron-right" size={18} color={mode === 'dark' ? c.amberText : '#C62F28'} /> : null}
    </Pressable>
  );
}

/** Soft amber drawer/modal showing why Pi ranked a roommate or explaining a room listing. */
export function PiExplanationDrawer({
  visible,
  title,
  onClose,
  reasons,
  footnote,
  actionLabel,
  onAction,
  mode = 'light',
  testID,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  reasons: string[];
  footnote?: string;
  actionLabel?: string;
  onAction?: () => void;
  mode?: RhomeThemeMode;
  testID?: string;
}) {
  const c = getRhomeColors(mode);
  if (!visible) return null;
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={s.backdrop} onPress={onClose} accessibilityLabel="Close Pi explanation">
        <Pressable
          style={[s.drawer, { backgroundColor: mode === 'dark' ? '#3A211F' : '#FFE9E6' }]}
          onPress={(e) => { if ((e as any)?.stopPropagation) (e as any).stopPropagation(); }}
          testID={testID || 'pi-explanation-drawer'}
        >
          <View style={[s.drawerHead, { borderBottomColor: c.rule }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 }}>
              <PiBadge size={24} mode={mode} />
              <View style={{ flex: 1 }}>
                <Text style={[s.drawerTitle, { color: c.ink }]}>{title}</Text>
                <Text style={[s.drawerSub, { color: mode === 'dark' ? '#FF8B7F' : '#C62F28' }]}>{PI_POWERED_LABEL}</Text>
              </View>
            </View>
            <Pressable
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Close drawer"
              style={s.closeBtn}
            >
              <XIcon size={18} color={c.ink} />
            </Pressable>
          </View>
          <ScrollView style={s.drawerBody}>
            {reasons.map((r, i) => (
              <View key={i} style={s.reasonRow}>
                <Text style={[s.bullet, { color: c.ink }]}>•</Text>
                <Text style={[s.reasonText, { color: c.ink }]}>{r}</Text>
              </View>
            ))}
            {footnote ? (
              <View style={[s.footnoteBox, { borderTopColor: c.rule }]}>
                <Text style={[s.footnoteText, { color: c.muted }]}>{footnote}</Text>
              </View>
            ) : null}
          </ScrollView>
          {actionLabel && onAction ? (
            <Pressable
              onPress={onAction}
              accessibilityRole="button"
              style={[s.actionBtn, { backgroundColor: c.coral }]}
            >
              <Text style={[s.actionBtnText, { color: c.onCoral }]}>{actionLabel}</Text>
            </Pressable>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const s = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 16,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  stripR1: {
    backgroundColor: '#FFE9E6',
    borderWidth: 1,
    borderColor: '#FF5A4A',
    borderRadius: 12,
    minHeight: 56,
    paddingHorizontal: 10,
  },
  stripText: { flex: 1, minWidth: 0 as any },
  stripTitle: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {}),
  },
  stripSub: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '500',
    marginTop: 1,
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {}),
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(17,17,17,0.45)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  drawer: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '80%' as any,
    borderRadius: 16,
    padding: 16,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 2px 10px rgba(17,17,17,0.05), 0 12px 32px rgba(17,17,17,0.07)' } as any) : {}),
  },
  drawerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingBottom: 12,
    borderBottomWidth: 1,
    gap: 8,
  },
  drawerTitle: {
    fontSize: 14,
    fontWeight: '800',
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {}),
  },
  drawerSub: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
    marginTop: 2,
    ...(Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {}),
  },
  closeBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 999,
    backgroundColor: '#FFFFFF',
  },
  drawerBody: { paddingVertical: 14 },
  reasonRow: { flexDirection: 'row', gap: 8, marginBottom: 8 },
  bullet: { fontSize: 14, fontWeight: '700', lineHeight: 20 },
  reasonText: { flex: 1, fontSize: 14, lineHeight: 20 },
  footnoteBox: { marginTop: 10, paddingTop: 10, borderTopWidth: 1 },
  footnoteText: { fontSize: 14, lineHeight: 18 },
  actionBtn: {
    minHeight: 46,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer', boxShadow: 'none' } as any) : {}),
  },
  actionBtnText: { fontSize: 14, fontWeight: '600' },
});
