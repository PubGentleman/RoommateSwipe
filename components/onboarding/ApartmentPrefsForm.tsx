import React, { useState } from 'react';
import { Platform, Pressable } from 'react-native';
import { DatePickerModal } from '../DatePickerModal';
import { formatDate } from '../../utils/dateUtils';
import { todayIso } from '../../supabase/functions/_shared/matching/moveBasics';
import { formatMoney, parseMoneyInput } from '../../utils/money';
import { View, Text, TextInput, StyleSheet, useWindowDimensions } from 'react-native';
import { D3B2, D3Chip, FONT_SANS } from '../d3/batch2Tokens';

export const BATCH2_NYC_NEIGHBORHOODS = [
  'Williamsburg',
  'Astoria',
  'Bushwick',
  'Crown Heights',
  'East Village',
  'Harlem',
  'Bed-Stuy',
  'Lower East Side',
  'Upper West Side',
  'Park Slope',
  'Long Island City',
  "Hell's Kitchen",
  'Washington Heights',
  'Greenpoint',
  'Mott Haven',
  'St. George',
] as const;

export const BATCH2_MUST_HAVES = [
  'In-unit laundry',
  'Dishwasher',
  'Near subway',
  'Cats ok',
  'Elevator',
  'Doorman',
  'Virtual Doorman',
  'Gym',
  'Outdoor space',
] as const;

export interface ApartmentPrefsValue {
  budgetMin: string;
  budgetMax: string;
  moveInDate: string;
  neighborhoods: string[];
  mustHaves: string[];
}

/**
 * Reusable D3 Batch 2 Apartment Preferences form (O07 · Step 4 of 6).
 * Also designed to be shared by the host→renting quick setup flow.
 */
export function ApartmentPrefsForm({
  value,
  onChange,
  maxNeighborhoods = 5,
  neighborhoodOptions = BATCH2_NYC_NEIGHBORHOODS,
  mustHaveOptions = BATCH2_MUST_HAVES,
  showMustHaves = true,
  disabled = false,
}: {
  value: ApartmentPrefsValue;
  onChange: (next: ApartmentPrefsValue) => void;
  maxNeighborhoods?: number;
  neighborhoodOptions?: readonly string[];
  mustHaveOptions?: readonly string[];
  showMustHaves?: boolean;
  disabled?: boolean;
}) {
  const { width } = useWindowDimensions();
  const stackTwoCol = width <= 340;
  const [dateOpen, setDateOpen] = useState(false);

  const toggleArea = (area: string) => {
    const exists = value.neighborhoods.includes(area);
    if (exists) {
      onChange({ ...value, neighborhoods: value.neighborhoods.filter((a) => a !== area) });
    } else if (value.neighborhoods.length < maxNeighborhoods) {
      onChange({ ...value, neighborhoods: [...value.neighborhoods, area] });
    }
  };

  const toggleMustHave = (item: string) => {
    const exists = value.mustHaves.includes(item);
    onChange({
      ...value,
      mustHaves: exists
        ? value.mustHaves.filter((m) => m !== item)
        : [...value.mustHaves, item],
    });
  };

  return (
    <View style={s.wrap} testID="apartment-prefs-form">
      <View style={[s.grid2, stackTwoCol ? s.grid1 : null]}>
        <View style={s.field}>
          <Text style={[s.lbl, FONT_SANS]}>Min budget / mo</Text>
          <TextInput
            value={value.budgetMin && parseMoneyInput(value.budgetMin) != null ? formatMoney(parseMoneyInput(value.budgetMin)) : value.budgetMin}
            onChangeText={(v) => onChange({ ...value, budgetMin: parseMoneyInput(v) == null ? '' : String(parseMoneyInput(v)) })}
            placeholder="$1,200"
            placeholderTextColor={D3B2.ink2}
            keyboardType="number-pad"
            editable={!disabled}
            accessibilityLabel="Min budget per month"
            style={[s.input, FONT_SANS]}
            testID="apt-prefs-budget-min"
          />
        </View>
        <View style={s.field}>
          <Text style={[s.lbl, FONT_SANS]}>Max budget / mo</Text>
          <TextInput
            value={value.budgetMax && parseMoneyInput(value.budgetMax) != null ? formatMoney(parseMoneyInput(value.budgetMax)) : value.budgetMax}
            onChangeText={(v) => onChange({ ...value, budgetMax: parseMoneyInput(v) == null ? '' : String(parseMoneyInput(v)) })}
            placeholder="$1,800"
            placeholderTextColor={D3B2.ink2}
            keyboardType="number-pad"
            editable={!disabled}
            accessibilityLabel="Max budget per month"
            style={[s.input, FONT_SANS]}
            testID="apt-prefs-budget-max"
          />
        </View>
      </View>

      <View style={s.field}>
        <Text style={[s.lbl, FONT_SANS]}>Target move-in date</Text>
        {Platform.OS === 'web' ? (
          React.createElement('input', {
            type: 'date',
            value: value.moveInDate,
            disabled,
            'data-testid': 'apt-prefs-move-in',
            'aria-label': 'Target move-in date',
            onChange: (e: any) => onChange({ ...value, moveInDate: String(e?.target?.value || '') }),
            style: {
              boxSizing: 'border-box', width: '100%', height: 48, borderRadius: 12,
              border: '1px solid ' + D3B2.lineInput, backgroundColor: D3B2.surface,
              color: D3B2.ink, fontSize: 16, padding: '0 14px',
              fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
            },
          })
        ) : (
          <>
            <Pressable disabled={disabled} onPress={() => setDateOpen(true)} accessibilityRole="button"
              accessibilityLabel="Target move-in date" testID="apt-prefs-move-in"
              style={[s.input, { justifyContent: 'center' }]}>
              <Text style={[{ fontSize: 16, color: value.moveInDate ? D3B2.ink : D3B2.ink2 }, FONT_SANS]}>
                {value.moveInDate ? formatDate(value.moveInDate) : 'Pick a date'}
              </Text>
            </Pressable>
            <DatePickerModal visible={dateOpen} onClose={() => setDateOpen(false)}
              onConfirm={(d) => { onChange({ ...value, moveInDate: d.slice(0, 10) }); setDateOpen(false); }}
              mode="general" title="Target move-in date" initialDate={value.moveInDate || undefined} minDate={todayIso()} />
          </>
        )}
      </View>

      <View style={s.section}>
        <Text style={[s.sectionTitle, FONT_SANS]}>
          Preferred NYC neighborhoods ({value.neighborhoods.length} / {maxNeighborhoods})
        </Text>
        <View style={s.chips}>
          {neighborhoodOptions.map((area) => {
            const on = value.neighborhoods.includes(area);
            const capped = !on && value.neighborhoods.length >= maxNeighborhoods;
            return (
              <D3Chip
                key={area}
                label={area}
                selected={on}
                disabled={disabled || capped}
                onPress={() => toggleArea(area)}
                testID={`apt-prefs-area-${area.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              />
            );
          })}
        </View>
      </View>

      {showMustHaves ? (
        <View style={s.section}>
          <Text style={[s.sectionTitle, FONT_SANS]}>Must-haves (optional)</Text>
          <View style={s.chips}>
            {mustHaveOptions.map((item) => (
              <D3Chip
                key={item}
                label={item}
                selected={value.mustHaves.includes(item)}
                disabled={disabled}
                onPress={() => toggleMustHave(item)}
                testID={`apt-prefs-amenity-${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
              />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 16 },
  grid2: { flexDirection: 'row', gap: 10 },
  grid1: { flexDirection: 'column' },
  field: { flex: 1, gap: 6 },
  lbl: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  input: {
    width: '100%',
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: D3B2.lineInput,
    backgroundColor: D3B2.surface,
    color: D3B2.ink,
    fontSize: 16,
    paddingHorizontal: 14,
  },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: D3B2.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
