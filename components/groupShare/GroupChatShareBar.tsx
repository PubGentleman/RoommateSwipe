import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette } from '../../constants/tokens';

/** The single apartment-sharing action shown above the messages in a group chat on web. */
export function GroupChatShareBar({ onPress }: { onPress: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, flexShrink: 0 }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel="Share an apartment"
        testID="group-chat-share-apartment"
        style={{ flexDirection: 'row', alignItems: 'center', minHeight: 34, paddingVertical: 6, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: palette.coral, backgroundColor: '#FFF1EF', maxWidth: '100%' }}
      >
        <Feather name="send" size={14} color="#111111" />
        <Text style={{ color: '#111111', marginLeft: 6, fontWeight: '700', fontSize: 14 }} numberOfLines={1}>Share an apartment</Text>
      </Pressable>
    </View>
  );
}
