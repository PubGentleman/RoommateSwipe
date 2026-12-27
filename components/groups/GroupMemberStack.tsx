import React from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { PrivateRNImage as Image } from '../PrivateImage';
import { formatMemberNames, firstNameOf, type GroupCardMember } from '../../utils/groupCardMembers';
import { palette } from '../../constants/tokens';

const GRADS = [palette.coral, '#4ECDC4', '#5B7FFF', '#F59E0B'];

/**
 * Avatar stack + first names shown right on a group card ("Maya, Jordan + 1").
 * Renders nothing until members are known, and a quiet "No members yet" only when the group is known to be empty.
 */
export function GroupMemberStack({ members, size = 28, max = 4, loaded = true, textColor = '#4B5563' }: {
  members?: GroupCardMember[] | null; size?: number; max?: number; loaded?: boolean; textColor?: string;
}) {
  if (!loaded || !members) return null;
  if (members.length === 0) {
    return <Text style={[s.names, { color: textColor }]} testID="group-card-members-empty">No members yet</Text>;
  }
  const shown = members.slice(0, max);
  const overlap = Math.round(size * 0.32);
  return (
    <View style={s.row} testID="group-card-members">
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        {shown.map((m, i) => {
          const common = {
            width: size, height: size, borderRadius: size / 2, marginLeft: i === 0 ? 0 : -overlap,
            borderWidth: 2, borderColor: '#fff', zIndex: shown.length - i,
          } as const;
          return m.photo ? (
            <Image key={m.id || i} source={{ uri: m.photo }} style={[common, { backgroundColor: '#E5E7EB' }]} accessibilityLabel={`${firstNameOf(m.name)} photo`} />
          ) : (
            <View key={m.id || i} style={[common, { backgroundColor: GRADS[i % GRADS.length], alignItems: 'center', justifyContent: 'center' }]}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: size * 0.42 }}>{firstNameOf(m.name).charAt(0).toUpperCase()}</Text>
            </View>
          );
        })}
        {members.length > max ? (
          <View style={{ width: size, height: size, borderRadius: size / 2, marginLeft: -overlap, borderWidth: 2, borderColor: '#fff', backgroundColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: size * 0.34, fontWeight: '800', color: '#374151' }}>{`+${members.length - max}`}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[s.names, { color: textColor }]} numberOfLines={1} testID="group-card-member-names">{formatMemberNames(members)}</Text>
    </View>
  );
}

/** Web pointer cursor helper for tappable cards. */
export const pointerCursor = Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null;

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8, marginBottom: 4, minWidth: 0 },
  names: { fontSize: 13, fontWeight: '600', flexShrink: 1 },
});
