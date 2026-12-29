/** Small "Share to group" action used on listing detail pages, Places cards (extra slot) and saved pages. */
import React, { useState } from 'react';
import { Pressable, Text, StyleSheet, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { ShareToGroupSheet } from './ShareToGroupSheet';

export function ShareToGroupButton({
  listingId, listing, variant = 'row', label = 'Share to group',
}: {
  listingId: string;
  listing?: { id: string; title?: string | null; rent?: number | null; neighborhood?: string | null; city?: string | null } | null;
  variant?: 'row' | 'pill' | 'icon';
  label?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable
        onPress={(e: any) => { e?.stopPropagation?.(); setOpen(true); }}
        accessibilityRole="button"
        accessibilityLabel={label}
        testID={'share-to-group-' + listingId}
        style={variant === 'row' ? s.row : variant === 'pill' ? s.pill : s.icon}
      >
        <Feather name="users" size={variant === 'icon' ? 18 : 15} color="#111111" />
        {variant !== 'icon' ? <Text style={s.text}>{label}</Text> : null}
        {variant === 'row' ? <View style={{ flex: 1 }} /> : null}
        {variant === 'row' ? <Feather name="chevron-right" size={16} color="#5B5B66" /> : null}
      </Pressable>
      <ShareToGroupSheet visible={open} listingId={listingId} listing={listing} onClose={() => setOpen(false)} />
    </>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingVertical: 10 },
  pill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FFF1EF', alignSelf: 'stretch' },
  icon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF1EF' },
  text: { fontSize: 14, fontWeight: '700', color: '#111111' },
});

export default ShareToGroupButton;
