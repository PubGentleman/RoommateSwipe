/**
 * Explore "Sorted by Fit" controls (CTO-61). A sort option next to Price / Newest plus 5 editable neutral inputs
 * (budget, commute, size/room type, move-in date, amenities). Sorting never hides a listing.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, TextInput, StyleSheet, ScrollView, KeyboardAvoidingView, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { PiBadge } from '../ui/PiBadge';
import {
  FIT_INPUT_KEYS, FIT_INPUT_LABELS, DEFAULT_FIT_WEIGHTS, type FitInputKey, type SortedByFitInputs,
} from '../../utils/sortedByFit';

export const PI_SORT_BY_FIT = 'fit' as const;
const WEIGHTS_KEY = 'pi_sorted_by_fit_weights';

export async function loadFitWeights(): Promise<Partial<Record<FitInputKey, number>>> {
  try { return JSON.parse((await AsyncStorage.getItem(WEIGHTS_KEY)) ?? '{}'); } catch { return {}; }
}

export function SortedByFitBar({
  active,
  onSelect,
  inputs,
  onChangeInputs,
  resultCount,
}: {
  active: boolean;
  onSelect: (fit: boolean) => void;
  inputs: SortedByFitInputs;
  onChangeInputs: (next: SortedByFitInputs) => void;
  resultCount: number;
}) {
  const [editing, setEditing] = useState(false);
  useEffect(() => {
    let alive = true;
    loadFitWeights().then((w) => { if (alive && Object.keys(w).length) onChangeInputs({ ...inputs, weights: { ...(inputs.weights ?? {}), ...w } }); });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <KeyboardAvoidingView style={st.wrap} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} testID="sorted-by-fit-bar">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.chipScroll} contentContainerStyle={{ gap: 8, alignItems: 'center' }}>
        <Pressable
          onPress={() => onSelect(!active)}
          style={[st.chip, active ? st.chipOn : null]}
          accessibilityRole="button"
          accessibilityState={{ selected: active }}
          accessibilityLabel="Sorted by Fit"
          testID="sorted-by-fit-toggle"
        >
          <PiBadge size={20} />
          <Text style={[st.chipText, active ? { color: '#C62F28' } : null]}>Sorted by Fit</Text>
        </Pressable>
        {active ? (
          <Pressable onPress={() => setEditing((e) => !e)} style={st.chip} accessibilityRole="button" testID="sorted-by-fit-edit">
            <Text style={st.chipText}>{editing ? 'Done' : 'Edit what matters'}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      {active ? (
        <Text style={st.note} testID="sorted-by-fit-note">
          Sorted by your budget, commute, size, move-in date and amenities. All {resultCount} listing{resultCount === 1 ? '' : 's'} still shown.
        </Text>
      ) : null}
      {active && editing ? (
        <View style={st.panel} testID="sorted-by-fit-inputs">
          <FitEditorFields inputs={inputs} onChangeInputs={onChangeInputs} />
        </View>
      ) : null}
    </KeyboardAvoidingView>
  );
}

/** Existing fit-weight editor. On web Discover it is the top section of the Filters sheet. */
export function FitEditorFields({ inputs, onChangeInputs }: { inputs: SortedByFitInputs; onChangeInputs: (next: SortedByFitInputs) => void }) {
  const setWeight = (k: FitInputKey, v: number) => {
    const weights = { ...(inputs.weights ?? {}), [k]: v };
    onChangeInputs({ ...inputs, weights });
    AsyncStorage.setItem(WEIGHTS_KEY, JSON.stringify(weights)).catch(() => undefined);
  };
  const weight = (k: FitInputKey) => inputs.weights?.[k] ?? DEFAULT_FIT_WEIGHTS[k];
  const cycle = (k: FitInputKey) => { const w = weight(k); setWeight(k, w >= 40 ? 0 : w >= 20 ? 40 : w > 0 ? 20 : 10); };
  const level = (k: FitInputKey) => { const w = weight(k); return w === 0 ? 'Off' : w >= 40 ? 'High' : w >= 20 ? 'Normal' : 'Low'; };
  return (
    <>
          <View style={st.row}>
            <Text style={st.label}>{FIT_INPUT_LABELS.budget}</Text>
            <Pressable
              onPress={() => onChangeInputs({ ...inputs, budgetNoLimit: !inputs.budgetNoLimit })}
              style={[st.small, inputs.budgetNoLimit ? st.chipOn : null]}
              accessibilityRole="button"
            >
              <Text style={st.smallText}>{inputs.budgetNoLimit ? 'No limit' : 'Set limit'}</Text>
            </Pressable>
            {!inputs.budgetNoLimit ? (
              <TextInput
                value={inputs.budgetMax ? String(inputs.budgetMax) : ''}
                onChangeText={(v) => { const n = Number(v.replace(/[^0-9]/g, '')); onChangeInputs({ ...inputs, budgetMax: n > 0 ? n : null }); }}
                keyboardType="number-pad"
                placeholder="$ max /mo"
                placeholderTextColor="#4A4F55"
                style={st.input}
                accessibilityLabel="Budget max per month"
              />
            ) : null}
          </View>
          <View style={st.row}>
            <Text style={st.label}>{FIT_INPUT_LABELS.commute}</Text>
            <TextInput
              value={inputs.maxCommuteMin ? String(inputs.maxCommuteMin) : ''}
              onChangeText={(v) => { const n = Number(v.replace(/[^0-9]/g, '')); onChangeInputs({ ...inputs, maxCommuteMin: n > 0 ? n : null }); }}
              keyboardType="number-pad"
              placeholder="Max min"
              placeholderTextColor="#4A4F55"
              style={st.input}
              accessibilityLabel="Max commute minutes"
            />
          </View>
          <View style={st.row}>
            <Text style={st.label}>{FIT_INPUT_LABELS.size}</Text>
            {(['private', 'shared', 'entire'] as const).map((rt) => (
              <Pressable key={rt} onPress={() => onChangeInputs({ ...inputs, roomType: inputs.roomType === rt ? null : rt })} style={[st.small, inputs.roomType === rt ? st.chipOn : null]} accessibilityRole="button">
                <Text style={st.smallText}>{rt === 'entire' ? 'Whole apt' : rt === 'private' ? 'Private room' : 'Shared room'}</Text>
              </Pressable>
            ))}
          </View>
          <View style={st.row}>
            <Text style={st.label}>{FIT_INPUT_LABELS.moveIn}</Text>
            <TextInput
              value={inputs.moveInDate ?? ''}
              onChangeText={(v) => onChangeInputs({ ...inputs, moveInDate: /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : v.trim() === '' ? null : v })}
              placeholder="YYYY-MM-DD"
              placeholderTextColor="#4A4F55"
              style={[st.input, { width: 130 }]}
              accessibilityLabel="Move-in date"
            />
          </View>
          <View style={st.row}>
            <Text style={st.label}>{FIT_INPUT_LABELS.amenities}</Text>
            <Text style={st.value}>{(inputs.amenities ?? []).length ? (inputs.amenities ?? []).join(', ') : 'None picked'}</Text>
          </View>
          <Text style={st.label}>HOW MUCH EACH MATTERS</Text>
          <View style={[st.row, { flexWrap: 'wrap' }]}>
            {FIT_INPUT_KEYS.map((k) => (
              <Pressable key={k} onPress={() => cycle(k)} style={st.small} accessibilityRole="button" accessibilityLabel={`${FIT_INPUT_LABELS[k]} importance: ${level(k)}`}>
                <Text style={st.smallText}>{FIT_INPUT_LABELS[k]}: {level(k)}</Text>
              </Pressable>
            ))}
          </View>
    </>
  );
}

export function FitReasonLine({ reason, score }: { reason: string; score: number | null }) {
  return (
    <View style={st.reason} testID="sorted-by-fit-reason">
      <PiBadge size={20} />
      <Text style={st.reasonText} numberOfLines={2}>{score != null ? `${score}% match · ` : ''}{reason}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingVertical: 6, gap: 6, flexShrink: 0 },
  // Keep the horizontal chip row at its natural height so it can never collapse and paint over the location box above.
  chipScroll: { flexGrow: 0, flexShrink: 0, minHeight: 44 },
  chip: { height: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, borderColor: '#E4E6EB', flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF' },
  chipOn: { backgroundColor: '#FFE9E6', borderColor: '#FF5A4A' },
  chipText: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: '#111111' },
  note: { fontSize: 14, lineHeight: 18, color: '#4A4F55' },
  panel: { borderWidth: 1, borderColor: '#E4E6EB', borderRadius: 16, backgroundColor: '#FFFFFF', padding: 12, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  label: { fontSize: 14, lineHeight: 18, fontWeight: '700', color: '#111111', minWidth: 110 },
  value: { fontSize: 14, lineHeight: 18, color: '#4A4F55', flexShrink: 1 },
  small: { minHeight: 36, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: '#E4E6EB', justifyContent: 'center', backgroundColor: '#FFFFFF' },
  smallText: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: '#111111' },
  input: { height: 40, width: 110, borderWidth: 1, borderColor: '#E4E6EB', borderRadius: 12, paddingHorizontal: 8, fontSize: 16, color: '#111111', backgroundColor: '#F2F3F5' },
  reason: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6 },
  reasonText: { fontSize: 14, lineHeight: 18, color: '#111111', flexShrink: 1 },
});
