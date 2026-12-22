/**
 * "Your move" answers (matching gaps, Dec 15 2026), shared by web and phone: move-in date (required), monthly budget
 * on the $0-$10k+ slider with "No limit" as a real answer (required, never $0/empty), lease length, and "flexible on lease length".
 * Pure controlled component; the caller validates with moveBasicsProblem() and saves with moveBasicsToSave().
 */
import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { BudgetRangeSlider } from './BudgetRangeSlider';
import { DatePickerModal } from './DatePickerModal';
import { formatDate } from '../utils/dateUtils';
import {
  LEASE_WANT_OPTIONS, MOVE_BUDGET_NO_LIMIT_VALUE, todayIso, type MoveBasicsForm,
} from '../supabase/functions/_shared/matching/moveBasics';

type Colors = { ink: string; muted: string; primary: string; line: string; bg: string; onPrimary?: string; danger?: string };
const DEFAULT: Colors = { ink: '#111', muted: '#666', primary: '#7C5CFC', line: '#DDD', bg: '#FFF', onPrimary: '#FFF', danger: '#D93636' };

function Chip({ label, on, onPress, c, testID }: { label: string; on: boolean; onPress: () => void; c: Colors; testID?: string }) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={[s.chip, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.bg }]}>
      <Text style={[s.chipText, { color: on ? (c.onPrimary ?? '#FFF') : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

const twoYearsOut = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 2); return todayIso(d); };

export default function MoveBasicsFields({ value, onChange, colors, problem, savedMoveIn, dateOnly }: {
  value: MoveBasicsForm;
  onChange: (v: MoveBasicsForm) => void;
  colors?: Partial<Colors>;
  /** Validation message to show under the fields (from moveBasicsProblem). */
  problem?: string | null;
  /** Move-in date already on file: allowed even if it is now in the past. */
  savedMoveIn?: string | null;
  /** onboard-fix-1215: show only the move-in date (used while MATCHING_GAPS_ENABLED is off, so no draft-193 fields are asked). */
  dateOnly?: boolean;
}) {
  const c = { ...DEFAULT, ...colors };
  const [pickerOpen, setPickerOpen] = useState(false);
  const set = (patch: Partial<MoveBasicsForm>) => onChange({ ...value, ...patch });
  const minDate = savedMoveIn && savedMoveIn < todayIso() ? savedMoveIn : todayIso();
  // Slider value: "No limit" sits at the top of the track (10001), unanswered shows the handle at the top but noLimit=false.
  const sliderMax = value.noLimit ? MOVE_BUDGET_NO_LIMIT_VALUE : (value.budgetMax ?? null);

  return (
    <View style={{ gap: 18 }} testID="move-basics-fields">
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>When do you want to move in? <Text style={{ color: c.danger }}>*</Text></Text>
        {Platform.OS === 'web' ? (
          React.createElement('input', {
            type: 'date',
            value: value.moveInDate,
            min: minDate,
            max: twoYearsOut(),
            'data-testid': 'move-in-date-input',
            'aria-label': 'Move-in date',
            onChange: (e: any) => set({ moveInDate: String(e?.target?.value || '') }),
            style: { padding: 10, borderRadius: 10, border: `1px solid ${c.line}`, fontSize: 15, color: c.ink, background: c.bg, maxWidth: 260, fontFamily: 'inherit' },
          })
        ) : (
          <>
            <Pressable testID="move-in-date-button" onPress={() => setPickerOpen(true)} style={[s.dateBtn, { borderColor: c.line, backgroundColor: c.bg }]}>
              <Text style={{ color: value.moveInDate ? c.ink : c.muted, fontSize: 15 }}>{value.moveInDate ? formatDate(value.moveInDate) : 'Pick a date'}</Text>
            </Pressable>
            <DatePickerModal visible={pickerOpen} onClose={() => setPickerOpen(false)} onConfirm={(d) => { set({ moveInDate: d.slice(0, 10) }); setPickerOpen(false); }}
              mode="general" title="Move-in date" initialDate={value.moveInDate || undefined} minDate={minDate} maxDate={twoYearsOut()} />
          </>
        )}
        <Text style={[s.help, { color: c.muted }]}>We match you with places available around this date.</Text>
      </View>

      {!dateOnly && (<>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Monthly budget (your share) <Text style={{ color: c.danger }}>*</Text></Text>
        <BudgetRangeSlider
          testID="move-budget-slider"
          hideMin
          minValue={null}
          maxValue={sliderMax}
          unset={!value.noLimit && value.budgetMax == null}
          hint={null}
          onMaxChange={(v) => (v >= MOVE_BUDGET_NO_LIMIT_VALUE ? set({ noLimit: true, budgetMax: null }) : set({ noLimit: false, budgetMax: v }))}
        />
        <View style={s.row}>
          <Chip c={c} testID="move-budget-no-limit" label="No limit" on={value.noLimit}
            onPress={() => set({ noLimit: !value.noLimit, budgetMax: value.noLimit ? (value.budgetMax ?? null) : null })} />
        </View>
        <Text style={[s.help, { color: c.muted }]}>Drag the handle or type an amount. Drag all the way right, or tap No limit, if budget is not a deciding factor. $0 is not a budget.</Text>
      </View>

      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Lease length</Text>
        <View style={s.row}>
          {LEASE_WANT_OPTIONS.map((o) => (
            <Chip key={o.value} c={c} testID={`move-lease-${o.value}`} label={o.label} on={value.lease === o.value}
              onPress={() => set({ lease: value.lease === o.value ? null : o.value })} />
          ))}
        </View>
        <Text style={[s.q, { color: c.ink, marginTop: 6 }]}>Flexible on lease length?</Text>
        <View style={s.row}>
          <Chip c={c} testID="move-lease-flexible-yes" label="Yes" on={value.leaseFlexible === true} onPress={() => set({ leaseFlexible: true })} />
          <Chip c={c} testID="move-lease-flexible-no" label="No" on={value.leaseFlexible === false} onPress={() => set({ leaseFlexible: false })} />
        </View>
      </View>
      </>)}

      {problem ? <Text testID="move-basics-problem" style={[s.problem, { color: c.danger }]}>{problem}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: 8 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  q: { fontSize: 14, fontWeight: '700' },
  help: { fontSize: 12, lineHeight: 17 },
  problem: { fontSize: 13, fontWeight: '600' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 14, fontWeight: '600' },
  dateBtn: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 12, maxWidth: 260 },
});
