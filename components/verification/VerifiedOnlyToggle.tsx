import React from 'react';
import { Pressable, Text, View, StyleSheet } from 'react-native';
import { Feather } from '../VectorIcons';

/** "Verified renters only" (hosts) / "Verified only" (renters) toggle. */
export function VerifiedOnlyToggle({ value, onChange, label = 'Verified renters only', locked, onLockedPress, testID = 'verified-only-toggle' }: {
  value: boolean; onChange: (v: boolean) => void; label?: string; locked?: boolean; onLockedPress?: () => void; testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: !!locked }}
      aria-checked={value}
      onPress={() => (locked ? onLockedPress?.() : onChange(!value))}
      style={[s.chip, value ? s.on : null]}
    >
      <Feather name={locked ? 'lock' : value ? 'check-circle' : 'circle'} size={13} color={value ? '#FFFFFF' : '#1D4ED8'} />
      <Text style={[s.text, value ? s.textOn : null]}>{label}</Text>
      {locked ? <View style={s.elite}><Text style={s.eliteText}>Elite</Text></View> : null}
    </Pressable>
  );
}

const s = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: '#C7D7FB', backgroundColor: '#FFFFFF', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, minHeight: 36, alignSelf: 'flex-start' },
  on: { backgroundColor: '#1D4ED8', borderColor: '#1D4ED8' },
  text: { color: '#1D4ED8', fontSize: 13, fontWeight: '700' },
  textOn: { color: '#FFFFFF' },
  elite: { backgroundColor: '#FEF3C7', borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 },
  eliteText: { fontSize: 10, fontWeight: '800', color: '#92400E' },
});
