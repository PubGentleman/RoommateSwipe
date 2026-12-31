import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { B8, B8Card, B8Pill, B8ToggleRow, BODY } from './b8ui';

/** S25 shared Pi auto-match controls. Value is the number of roommates, excluding the user. */
export default function PiAutoMatchCard({ enabled, disabled, onToggle, roommates, onRoommates }: {
  enabled: boolean;
  disabled?: boolean;
  onToggle: (next: boolean) => void;
  roommates: number;
  onRoommates: (count: number) => void;
}) {
  return (
    <B8Card testID="pi-automatch-card" style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', marginBottom: 6 }}><B8Pill label="✦ Pi auto-match" tone="coral" /></View>
      <B8ToggleRow title="Let Pi suggest compatible groups" sub="When turned on, Pi can invite you to 2–4 person NYC groups that match your budget, dates, and areas." value={enabled} onChange={onToggle} disabled={disabled} testID="pi-automatch-toggle" last />
      <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink, marginTop: 8 }, BODY]}>Preferred group size</Text>
      <View style={{ flexDirection: 'row', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
        {[2, 3, 4].map((n) => {
          const on = roommates === n - 1;
          return (
            <Pressable key={n} onPress={() => onRoommates(n - 1)} accessibilityRole="button" accessibilityState={{ selected: on }} testID={'pi-automatch-size-' + n}
              style={{ minHeight: 44, paddingHorizontal: 16, borderRadius: 999, borderWidth: 1.5, borderColor: on ? B8.ink : B8.lineStrong, backgroundColor: on ? B8.ink : B8.card, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={[{ fontSize: 14, fontWeight: '700', color: on ? '#FFFFFF' : B8.ink }, BODY]}>{n + ' people'}</Text>
            </Pressable>
          );
        })}
      </View>
    </B8Card>
  );
}
