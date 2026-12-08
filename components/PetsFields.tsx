/**
 * Pet answers (draft 170), shared by web and phone: (a) do you have a pet + which kinds, (b) okay living with pets,
 * (c) pet allergy, (d) a service or emotional support animal (kept separate, never treated as a pet).
 * Pure controlled component; the caller saves with petsFormToSave().
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { petFactsFromRow, petFieldsToSave, SERVICE_ANIMAL_NOTE, type PetKind, type PetsOkay } from '../supabase/functions/_shared/matching/pets';

export interface PetsFormValue {
  has: boolean | null;
  kinds: PetKind[];
  okay: PetsOkay | null;
  allergy: boolean | null;
  service: boolean | null;
}

export const EMPTY_PETS_FORM: PetsFormValue = { has: null, kinds: [], okay: null, allergy: null, service: null };

/**
 * Initial form value from the person's own profile row. New fields win. Old values are only used where they are unambiguous
 * (has_dogs, has_cats, open_to_pets). An old 'no_pets' / 'none' is NOT pre-filled: it could mean "I have none", "I want none" or a default.
 */
export function petsFormFromRow(row: Record<string, any> | null | undefined): PetsFormValue {
  const r = row ?? {};
  const f = petFactsFromRow(r);
  const raw = String(r.pets ?? '').toLowerCase();
  const legacyOnly = f.okaySource === 'legacy';
  // Legacy answers pre-fill only what the old label said outright: "has dogs/cats" -> has a pet of that kind; "open to pets" -> okay.
  const legacyOkayClear = ['open_to_pets', 'ok_with_pets', 'pet_friendly', 'open', 'ok'].includes(raw);
  const legacyHasClear = f.has === true;
  const hasNew = r.has_pets != null;
  return {
    has: hasNew ? (f.has ?? null) : legacyHasClear ? true : null,
    kinds: f.has === true ? f.kinds : [],
    okay: legacyOnly ? (legacyOkayClear ? 'yes' : null) : (f.okay ?? null),
    allergy: f.allergy ?? null,
    service: f.service ?? null,
  };
}

/** True when the person still has an old, ambiguous pet answer to confirm (profiles.pets_needs_review, or the old value read as unanswered here). */
export function petsNeedReview(row: Record<string, any> | null | undefined): boolean {
  return row?.pets_needs_review === true;
}

/** Columns to save. Only answered fields are written; the old `pets` text is kept in step when the answer maps cleanly (old app builds read it). */
export function petsFormToSave(v: PetsFormValue): Record<string, any> {
  const answered = v.has !== null || v.okay !== null || v.allergy !== null || v.service !== null;
  if (!answered) return {};
  const out = petFieldsToSave({
    has: v.has ?? undefined,
    kinds: v.kinds,
    okay: v.okay ?? undefined,
    allergy: v.allergy ?? undefined,
    service: v.service ?? undefined,
  });
  // "Please confirm" is only cleared once the three required questions are answered.
  if (!petsFormComplete(v)) delete out.pets_needs_review;
  return out;
}

/** Every pet question answered (service animal is optional). */
export function petsFormComplete(v: PetsFormValue): boolean {
  return v.has !== null && (v.has === false || v.kinds.length > 0) && v.okay !== null && v.allergy !== null;
}

type Colors = { ink: string; muted: string; primary: string; line: string; bg: string; onPrimary?: string };
const DEFAULT: Colors = { ink: '#111', muted: '#666', primary: '#7C5CFC', line: '#DDD', bg: '#FFF', onPrimary: '#FFF' };

function Chip({ label, on, onPress, c }: { label: string; on: boolean; onPress: () => void; c: Colors }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: on }}
      style={[s.chip, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.bg }]}>
      <Text style={[s.chipText, { color: on ? (c.onPrimary ?? '#FFF') : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

export default function PetsFields({ value, onChange, colors, needsReview }: {
  value: PetsFormValue; onChange: (v: PetsFormValue) => void; colors?: Partial<Colors>; needsReview?: boolean;
}) {
  const c = { ...DEFAULT, ...colors };
  const set = (patch: Partial<PetsFormValue>) => onChange({ ...value, ...patch });
  const toggleKind = (k: PetKind) => set({ kinds: value.kinds.includes(k) ? value.kinds.filter((x) => x !== k) : [...value.kinds, k] });
  return (
    <View style={{ gap: 14 }}>
      {needsReview ? (
        <Text style={[s.note, { color: c.primary }]}>We changed how pets work in matching. Please confirm your pet answers below.</Text>
      ) : null}
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Do you have a pet?</Text>
        <View style={s.row}>
          <Chip c={c} label="Yes" on={value.has === true} onPress={() => set({ has: true })} />
          <Chip c={c} label="No" on={value.has === false} onPress={() => set({ has: false, kinds: [] })} />
        </View>
        {value.has === true ? (
          <View style={s.row}>
            <Chip c={c} label="Dog" on={value.kinds.includes('dog')} onPress={() => toggleKind('dog')} />
            <Chip c={c} label="Cat" on={value.kinds.includes('cat')} onPress={() => toggleKind('cat')} />
            <Chip c={c} label="Other" on={value.kinds.includes('other')} onPress={() => toggleKind('other')} />
          </View>
        ) : null}
      </View>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Are you okay living with pets?</Text>
        <View style={s.row}>
          <Chip c={c} label="Yes" on={value.okay === 'yes'} onPress={() => set({ okay: 'yes' })} />
          <Chip c={c} label="Depends" on={value.okay === 'depends'} onPress={() => set({ okay: 'depends' })} />
          <Chip c={c} label="No" on={value.okay === 'no'} onPress={() => set({ okay: 'no' })} />
        </View>
      </View>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Do you have a pet allergy?</Text>
        <View style={s.row}>
          <Chip c={c} label="Yes" on={value.allergy === true} onPress={() => set({ allergy: true })} />
          <Chip c={c} label="No" on={value.allergy === false} onPress={() => set({ allergy: false })} />
        </View>
        <Text style={[s.help, { color: c.muted }]}>Roommates you match with can see this. Hosts never see it.</Text>
      </View>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Do you have a service or emotional support animal?</Text>
        <View style={s.row}>
          <Chip c={c} label="Yes" on={value.service === true} onPress={() => set({ service: true })} />
          <Chip c={c} label="No" on={value.service === false} onPress={() => set({ service: false })} />
        </View>
        <Text style={[s.help, { color: c.muted }]}>{SERVICE_ANIMAL_NOTE} It is never counted against you with a host or apartment, and roommates see it as information only.</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: 8 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  q: { fontSize: 14, fontWeight: '700' },
  help: { fontSize: 12, lineHeight: 17 },
  note: { fontSize: 13, fontWeight: '600' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 14, fontWeight: '600' },
});
