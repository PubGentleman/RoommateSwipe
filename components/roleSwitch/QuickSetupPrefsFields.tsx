import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { B1 } from '../d3/batch1Tokens';
import { ApartmentPrefsForm, BATCH2_NYC_NEIGHBORHOODS, type ApartmentPrefsValue } from '../onboarding/ApartmentPrefsForm';

export const NYC_QUICK_AREAS = BATCH2_NYC_NEIGHBORHOODS;
export type QuickSetupPrefsValue = ApartmentPrefsValue;

/** Uses the shared Batch 2 form; only the existing quick move-in choices remain here. */
export function QuickSetupPrefsFields({
  step,
  value,
  onChange,
  flexible,
  onFlexibleChange,
  disabled = false,
}: {
  step: 1 | 2;
  value: QuickSetupPrefsValue;
  onChange: (next: QuickSetupPrefsValue) => void;
  flexible: boolean;
  onFlexibleChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  if (step === 1) {
    return (
      <View style={{ gap: 16 }} testID="quick-setup-prefs-step1">
        <ApartmentPrefsForm value={value} onChange={onChange} sections={['budget', 'areas']} disabled={disabled} />
      </View>
    );
  }

  const moveInDate = value.moveInDate;
  return (
    <View style={{ gap: 16 }} testID="quick-setup-prefs-step2">
      <View style={s.chipWrap}>
        {[
          { label: 'Flexible (next 30 days)', flex: true, val: '' },
          { label: 'Next month', flex: false, val: new Date(Date.now() + 30 * 86400_000).toISOString().slice(0, 10) },
          { label: 'In 60 days', flex: false, val: new Date(Date.now() + 60 * 86400_000).toISOString().slice(0, 10) },
        ].map((opt) => {
          const active = opt.flex ? flexible && !moveInDate : !flexible && moveInDate === opt.val;
          return (
            <Pressable
              key={opt.label}
              disabled={disabled}
              onPress={() => { onFlexibleChange(opt.flex); onChange({ ...value, moveInDate: opt.val }); }}
              accessibilityRole="button"
              accessibilityState={{ selected: active, disabled }}
              style={[s.chip, active && s.chipActive]}
            >
              <Text style={[s.chipText, active && { fontWeight: '700' }]}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>
      <ApartmentPrefsForm
        value={value}
        onChange={(next) => {
          onChange(next);
          if (next.moveInDate !== value.moveInDate) onFlexibleChange(!next.moveInDate);
        }}
        sections={['movein']}
        disabled={disabled}
      />
    </View>
  );
}

const s = StyleSheet.create({
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: B1.mutedBorder,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  chipActive: { backgroundColor: B1.coralTint, borderColor: B1.coral },
  chipText: { fontSize: 14, fontWeight: '500', color: B1.ink, fontFamily: B1.fontBody },
});
