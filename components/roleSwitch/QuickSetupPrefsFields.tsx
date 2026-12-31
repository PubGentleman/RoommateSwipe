import React from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { B1, focusRingWeb } from '../d3/batch1Tokens';

export const NYC_QUICK_AREAS = [
  'Williamsburg',
  'Bushwick',
  'Bed-Stuy',
  'Astoria',
  'Harlem',
  'East Village',
  'Lower East Side',
  'Upper West Side',
  'Park Slope',
  'Crown Heights',
  'Long Island City',
  "Hell's Kitchen",
] as const;

/**
 * Same value shape as Batch 2's ApartmentPrefsForm (components/onboarding/ApartmentPrefsForm.tsx),
 * so the quick setup can swap to that shared component once Batch 2 lands on this branch.
 */
export interface QuickSetupPrefsValue {
  budgetMin: string;
  budgetMax: string;
  moveInDate: string;
  neighborhoods: string[];
  mustHaves: string[];
}

/**
 * SWAP POINT (Designer, Dec 31 2026): Batch 2 makes ApartmentPrefsForm the single shared apartment-prefs component.
 * When components/onboarding/ApartmentPrefsForm.tsx is on this branch, replace the body of this component with:
 *   return <ApartmentPrefsForm value={value} onChange={onChange} showMustHaves={false} disabled={disabled} />;
 * and render it once (it contains budget, neighborhoods and move-in date together).
 * Until then this Batch 1 fallback renders the same fields, split across the 2 quick-setup steps.
 */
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
  const toggleArea = (area: string) => {
    const has = value.neighborhoods.includes(area);
    onChange({
      ...value,
      neighborhoods: has ? value.neighborhoods.filter((a) => a !== area) : [...value.neighborhoods, area],
    });
  };

  if (step === 1) {
    return (
      <View style={{ gap: 16 }} testID="quick-setup-prefs-step1">
        <View style={s.row2}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.label}>Min monthly ($)</Text>
            <TextInput
              value={value.budgetMin}
              onChangeText={(v) => onChange({ ...value, budgetMin: v })}
              keyboardType="numeric"
              placeholder="1200"
              placeholderTextColor={B1.inkSecondary}
              editable={!disabled}
              testID="quick-setup-budget-min"
              style={s.input}
            />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={s.label}>Max monthly ($)*</Text>
            <TextInput
              value={value.budgetMax}
              onChangeText={(v) => onChange({ ...value, budgetMax: v })}
              keyboardType="numeric"
              placeholder="2200"
              placeholderTextColor={B1.inkSecondary}
              editable={!disabled}
              testID="quick-setup-budget-max"
              style={s.input}
            />
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Text style={s.label}>NYC neighborhoods*</Text>
          <View style={s.chipWrap}>
            {NYC_QUICK_AREAS.map((area) => {
              const active = value.neighborhoods.includes(area);
              return (
                <Pressable
                  key={area}
                  onPress={() => toggleArea(area)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ focused }: any) => [s.chip, active && s.chipActive, focused && focusRingWeb]}
                >
                  <Text style={[s.chipText, active && { fontWeight: '700' }]}>{area}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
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
              onPress={() => { onFlexibleChange(opt.flex); onChange({ ...value, moveInDate: opt.val }); }}
              accessibilityRole="button"
              accessibilityState={{ selected: active }}
              style={[s.chip, active && s.chipActive]}
            >
              <Text style={[s.chipText, active && { fontWeight: '700' }]}>{opt.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: 6 }}>
        <Text style={s.label}>Or exact date (YYYY-MM-DD)</Text>
        <TextInput
          value={moveInDate}
          onChangeText={(t) => { onChange({ ...value, moveInDate: t }); if (t.trim()) onFlexibleChange(false); }}
          placeholder="2027-02-01"
          placeholderTextColor={B1.inkSecondary}
          editable={!disabled}
          testID="quick-setup-movein"
          style={s.input}
        />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  row2: { flexDirection: 'row', gap: 12 },
  label: { fontSize: 14, fontWeight: '600', color: B1.ink, fontFamily: B1.fontBody },
  input: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: B1.mutedBorder,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    fontSize: 16,
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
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
