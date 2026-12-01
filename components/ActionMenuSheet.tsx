import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from './VectorIcons';
import { MIN_TAP, MIN_TEXT } from '../constants/tokens';
import { useTheme } from '@/hooks/useTheme';
import type { ThemeColors } from '@/constants/theme';
import type { ListingAction } from '../utils/listingActions';

/** Opaque bottom sheet for secondary card actions (Designer R3). Dark UI to match the app. */
export function ActionMenuSheet({ visible, title, actions, onSelect, onClose }: {
  visible: boolean; title: string; actions: ListingAction[];
  onSelect: (a: ListingAction) => void; onClose: () => void;
}) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={s.scrim}>
        {/* Backdrop is a sibling, not a parent, so the menu rows aren't buttons nested in a button (M4). */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu" />
        <View style={s.sheet} accessibilityViewIsModal>
          <Text style={s.title} accessibilityRole="header" numberOfLines={1}>{title}</Text>
          {actions.map((a) => (
            <Pressable key={a.id} onPress={() => { onClose(); onSelect(a); }} style={s.row}
              accessibilityRole="button" accessibilityLabel={a.label} testID={`listing-menu-${a.id}`}>
              <Feather name={a.icon as any} size={18} color={a.destructive ? theme.error : theme.text} />
              <Text style={[s.rowText, a.destructive && { color: theme.error }]}>{a.label}</Text>
            </Pressable>
          ))}
          <Pressable onPress={onClose} style={[s.row, { justifyContent: 'center' }]} accessibilityRole="button" accessibilityLabel="Cancel">
            <Text style={s.rowText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  scrim: { flex: 1, backgroundColor: t.overlayStrong, justifyContent: 'flex-end' },
  sheet: { backgroundColor: t.cardElevated, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 16, paddingBottom: 32 },
  title: { color: t.text, fontSize: 16, fontWeight: '700', marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: MIN_TAP + 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.border },
  rowText: { color: t.text, fontSize: MIN_TEXT + 2, fontWeight: '600' },
});
