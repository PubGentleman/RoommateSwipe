import React, { useState } from 'react';
import { Platform, Pressable } from 'react-native';
import { formatDate } from '../../utils/dateUtils';
import { NYC_AREA_OPTIONS } from '../../utils/firstProfileWizard';
import { todayIso } from '../../supabase/functions/_shared/matching/moveBasics';
import { formatMoney, parseMoneyInput } from '../../utils/money';
import { View, Text, TextInput, StyleSheet, useWindowDimensions } from 'react-native';
import { D3B2, D3Chip, FONT_SANS, st } from '../d3/batch2Tokens';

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

export type ApartmentPrefsSection = 'budget' | 'areas' | 'movein';
const ALL_SECTIONS: readonly ApartmentPrefsSection[] = ['budget', 'areas', 'movein'];
const ALL_NYC_NEIGHBORHOODS: readonly string[] = Array.from(new Set([...BATCH2_NYC_NEIGHBORHOODS, ...NYC_AREA_OPTIONS.map((n) => n.label)]));

export interface ApartmentPrefsValue {
  budgetMin: string;
  budgetMax: string;
  /** "No limit" chosen for the maximum budget. Optional so existing callers keep working. */
  budgetNoLimit?: boolean;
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
  neighborhoodOptions = ALL_NYC_NEIGHBORHOODS,
  mustHaveOptions = BATCH2_MUST_HAVES,
  sections = ALL_SECTIONS,
  showMustHaves,
  showNoLimit = true,
  disabled = false,
}: {
  value: ApartmentPrefsValue;
  onChange: (next: ApartmentPrefsValue) => void;
  maxNeighborhoods?: number;
  neighborhoodOptions?: readonly string[];
  mustHaveOptions?: readonly string[];
  /** Sections to render. Defaults to budget, areas and move-in. */
  sections?: readonly ApartmentPrefsSection[];
  showMustHaves?: boolean;
  /** Show the "No limit" choice under the maximum budget. */
  showNoLimit?: boolean;
  disabled?: boolean;
}) {
  const { width } = useWindowDimensions();
  const stackTwoCol = width <= 340;
  const [dateOpen, setDateOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const show = (section: ApartmentPrefsSection) => sections.includes(section);
  const includeMustHaves = showMustHaves ?? ALL_SECTIONS.every((section) => sections.includes(section));
  const initialAreas = neighborhoodOptions.slice(0, 8);
  // Keep previously selected neighborhoods visible so they can still be removed.
  const visibleAreas = [...initialAreas, ...value.neighborhoods.filter((area) => !initialAreas.includes(area))];
  const matches = neighborhoodOptions.filter((area) => area.toLowerCase().includes(query.trim().toLowerCase()));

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

  const chip = (area: string, search = false) => {
    const on = value.neighborhoods.includes(area);
    const capped = !on && value.neighborhoods.length >= maxNeighborhoods;
    return (
      <D3Chip
        key={area}
        label={area}
        selected={on}
        disabled={disabled || capped}
        onPress={() => toggleArea(area)}
        testID={`apt-prefs-${search ? 'search-' : ''}area-${area.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}
      />
    );
  };

  const parseDay = (v: string): Date | null => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
  };
  const DateTimePicker = Platform.OS === 'web' || !dateOpen ? null : require('@react-native-community/datetimepicker').default;
  const today = parseDay(todayIso())!;
  const selectedDay = parseDay(value.moveInDate);
  const minimumDay = selectedDay && selectedDay < today ? selectedDay : today;
  const maximumDay = new Date(today);
  maximumDay.setFullYear(maximumDay.getFullYear() + 2);

  return (
    <View style={s.wrap} testID="apartment-prefs-form">
      {show('budget') ? <><View style={[s.grid2, stackTwoCol ? s.grid1 : null]}>
        <View style={[s.field, stackTwoCol ? s.stacked : null]}>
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
        <View style={[s.field, stackTwoCol ? s.stacked : null]}>
          <Text style={[s.lbl, FONT_SANS]}>Max budget / mo</Text>
          <TextInput
            value={value.budgetMax && parseMoneyInput(value.budgetMax) != null ? formatMoney(parseMoneyInput(value.budgetMax)) : value.budgetMax}
            onChangeText={(v) => onChange({ ...value, budgetMax: parseMoneyInput(v) == null ? '' : String(parseMoneyInput(v)) })}
            placeholder="$1,800"
            placeholderTextColor={D3B2.ink2}
            keyboardType="number-pad"
            editable={!disabled && !value.budgetNoLimit}
            accessibilityLabel="Max budget per month"
            style={[s.input, FONT_SANS]}
            testID="apt-prefs-budget-max"
          />
        </View>
      </View>
      {showNoLimit ? (
        <View style={s.chips}>
          <D3Chip label="No limit" selected={!!value.budgetNoLimit} disabled={disabled} testID="apt-prefs-budget-no-limit"
            onPress={() => onChange({ ...value, budgetNoLimit: !value.budgetNoLimit, budgetMax: !value.budgetNoLimit ? '' : value.budgetMax })} />
        </View>
      ) : null}</> : null}

      {show('movein') ? <View style={[s.field, s.stacked]}>
        <Text style={[s.lbl, FONT_SANS]}>Target move-in date</Text>
        {Platform.OS === 'web' ? (
          // The browser date input opens the picker, but its text follows the browser locale.
          // Show the stored day as "Feb 1, 2027" on top and keep the input (transparent) as the control.
          <View style={{ position: 'relative' }}>
            {React.createElement('input', {
              type: 'date',
              value: value.moveInDate,
              disabled,
              'data-testid': 'apt-prefs-move-in',
              'aria-label': 'Target move-in date',
              onClick: (e: any) => { try { if (!disabled) e?.currentTarget?.showPicker?.(); } catch { /* picker opens natively */ } },
              onChange: (e: any) => onChange({ ...value, moveInDate: String(e?.target?.value || '') }),
              style: {
                boxSizing: 'border-box', width: '100%', height: 48, borderRadius: 12,
                border: '1px solid ' + D3B2.lineInput, backgroundColor: D3B2.surface,
                color: 'transparent', fontSize: 16, padding: '0 14px',
                fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, system-ui, sans-serif",
              },
            })}
            <View pointerEvents="none" style={{ position: 'absolute', left: 14, right: 44, top: 0, bottom: 0, justifyContent: 'center' }}>
              <Text testID="apt-prefs-move-in-display" style={[{ fontSize: 16, color: value.moveInDate ? D3B2.ink : D3B2.ink2 }, FONT_SANS]}>
                {value.moveInDate ? formatDate(value.moveInDate) : 'Pick a date'}
              </Text>
            </View>
          </View>
        ) : (
          <>
            <Pressable disabled={disabled} onPress={() => setDateOpen(true)} accessibilityRole="button"
              accessibilityLabel="Target move-in date" testID="apt-prefs-move-in"
              style={[s.input, { justifyContent: 'center' }]}>
              <Text style={[{ fontSize: 16, color: value.moveInDate ? D3B2.ink : D3B2.ink2 }, FONT_SANS]}>
                {value.moveInDate ? formatDate(value.moveInDate) : 'Pick a date'}
              </Text>
            </Pressable>
            {dateOpen && DateTimePicker ? (
              <View>
                <DateTimePicker
                  value={selectedDay ?? today}
                  mode="date"
                  display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                  minimumDate={minimumDay}
                  maximumDate={maximumDay}
                  themeVariant="light"
                  onChange={(event: any, d?: Date) => {
                    if (Platform.OS !== 'ios') setDateOpen(false);
                    if (event?.type === 'dismissed' || !d) return;
                    const pad = (n: number) => String(n).padStart(2, '0');
                    onChange({ ...value, moveInDate: [d.getFullYear(), pad(d.getMonth() + 1), pad(d.getDate())].join('-') });
                  }}
                />
                {Platform.OS === 'ios' ? (
                  <Pressable accessibilityRole="button" onPress={() => setDateOpen(false)} style={{ minHeight: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
                    <Text style={{ fontSize: 16, fontWeight: '600', color: D3B2.link }}>Done</Text>
                  </Pressable>
                ) : null}
              </View>
            ) : null}
          </>
        )}
      </View> : null}

      {show('areas') ? <View style={s.section}>
        <Text style={[s.sectionTitle, FONT_SANS]}>
          Preferred NYC neighborhoods ({value.neighborhoods.length} / {maxNeighborhoods})
        </Text>
        <View style={s.chips}>
          {visibleAreas.map((area) => chip(area))}
          {neighborhoodOptions.length > 8 ? (
            <Pressable
              disabled={disabled}
              onPress={() => { setSearchOpen(!searchOpen); setQuery(''); }}
              accessibilityRole="button"
              accessibilityState={{ expanded: searchOpen, disabled }}
              testID="apt-prefs-more-neighborhoods"
              style={st.chip}
            >
              <Text style={[st.chipText, FONT_SANS]}>More neighborhoods</Text>
            </Pressable>
          ) : null}
        </View>
        {searchOpen ? (
          <View style={s.section} testID="apt-prefs-neighborhood-search-panel">
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search neighborhoods"
              placeholderTextColor={D3B2.ink2}
              editable={!disabled}
              accessibilityLabel="Search neighborhoods"
              autoFocus
              style={[s.input, FONT_SANS]}
              testID="apt-prefs-neighborhood-search"
            />
            <View style={s.chips}>
              {matches.map((area) => chip(area, true))}
            </View>
            {matches.length === 0 ? <Text style={[{ fontSize: 14, color: D3B2.ink2 }, FONT_SANS]}>No neighborhoods found.</Text> : null}
          </View>
        ) : null}
      </View> : null}

      {includeMustHaves ? (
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
  stacked: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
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
