/**
 * Host listing fields (matching gaps, Dec 15 2026), shared by web and phone listing forms:
 *  - LeaseTermsOfferedField: every lease length the host offers (the listing's main lease_term is always included).
 *  - IdealRenterPrefsFields: OPTIONAL ideal-renter preferences for listings where the host does NOT live in. Lifestyle only
 *    (quiet, WFH friendly, non-smoker, guests, tidiness, sleep). They nudge "Apartment fit" and host-side ranking and never hide
 *    anyone. Fair housing: no protected class can be picked, stored or scored (see _shared/matching/idealRenter.ts).
 * Pure controlled components.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { LEASE_TERM_OPTIONS, type LeaseTerm } from '../utils/leaseTerm';
import {
  GUESTS_MAX_OPTIONS, SLEEP_PREF_OPTIONS, sanitizeIdealRenterPrefs, type IdealRenterPrefs,
} from '../supabase/functions/_shared/matching/idealRenter';

type Colors = { ink: string; muted: string; primary: string; line: string; bg: string; onPrimary?: string };
const DEFAULT: Colors = { ink: '#111', muted: '#666', primary: '#7C5CFC', line: '#DDD', bg: '#FFF', onPrimary: '#FFF' };

function Chip({ label, on, onPress, c, testID, disabled }: { label: string; on: boolean; onPress: () => void; c: Colors; testID?: string; disabled?: boolean }) {
  return (
    <Pressable onPress={disabled ? undefined : onPress} testID={testID} accessibilityRole="button" accessibilityState={{ selected: on, disabled }}
      style={[s.chip, { borderColor: on ? c.primary : c.line, backgroundColor: on ? c.primary : c.bg, opacity: disabled ? 0.7 : 1 }]}>
      <Text style={[s.chipText, { color: on ? (c.onPrimary ?? '#FFF') : c.ink }]}>{label}</Text>
    </Pressable>
  );
}

/** Offered terms always include the main term, in the standard order. */
export function normalizeOfferedTerms(offered: readonly string[] | null | undefined, mainTerm: string | null | undefined): LeaseTerm[] {
  const set = new Set<string>([...(offered ?? []), ...(mainTerm ? [mainTerm] : [])]);
  return LEASE_TERM_OPTIONS.map((o) => o.value).filter((v) => set.has(v));
}

export function LeaseTermsOfferedField({ mainTerm, value, onChange, colors, label }: {
  mainTerm: string | null | undefined; value: string[]; onChange: (v: LeaseTerm[]) => void; colors?: Partial<Colors>; label?: string;
}) {
  const c = { ...DEFAULT, ...colors };
  const cur = normalizeOfferedTerms(value, mainTerm);
  const toggle = (t: LeaseTerm) => {
    if (t === mainTerm) return; // the main term is always offered
    onChange(normalizeOfferedTerms(cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t], mainTerm));
  };
  return (
    <View style={s.block} testID="lease-terms-offered">
      <Text style={[s.q, { color: c.ink }]}>{label ?? (mainTerm ? 'Other lease lengths you offer' : 'Lease lengths you offer')}</Text>
      <View style={s.row}>
        {LEASE_TERM_OPTIONS.map((o) => (
          <Chip key={o.value} c={c} testID={`lease-offered-${o.value}`} label={o.label} on={cur.includes(o.value)}
            disabled={o.value === mainTerm} onPress={() => toggle(o.value)} />
        ))}
      </View>
      <Text style={[s.help, { color: c.muted }]}>Renters looking for any of these lengths will see a better fit.</Text>
    </View>
  );
}

export default function IdealRenterPrefsFields({ value, onChange, colors }: {
  value: IdealRenterPrefs; onChange: (v: IdealRenterPrefs) => void; colors?: Partial<Colors>;
}) {
  const c = { ...DEFAULT, ...colors };
  const set = (patch: Partial<IdealRenterPrefs>) => onChange(sanitizeIdealRenterPrefs({ ...value, ...patch }));
  const toggleBool = (k: 'quiet' | 'wfhFriendly' | 'nonSmoker') => set({ [k]: !value[k] } as Partial<IdealRenterPrefs>);
  return (
    <View style={{ gap: 14 }} testID="ideal-renter-prefs">
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Ideal renter (optional)</Text>
        <Text style={[s.help, { color: c.muted }]}>
          Lifestyle only. These help rank renters and never hide anyone. Fair housing law means you cannot choose by race, color, religion,
          national origin, sex or gender, family status, disability, age or source of income, so those are never asked.
        </Text>
        <View style={s.row}>
          <Chip c={c} testID="ideal-quiet" label="Quiet home" on={!!value.quiet} onPress={() => toggleBool('quiet')} />
          <Chip c={c} testID="ideal-wfh" label="Work-from-home friendly" on={!!value.wfhFriendly} onPress={() => toggleBool('wfhFriendly')} />
          <Chip c={c} testID="ideal-nonsmoker" label="Non-smoker" on={!!value.nonSmoker} onPress={() => toggleBool('nonSmoker')} />
        </View>
      </View>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Guests</Text>
        <View style={s.row}>
          {GUESTS_MAX_OPTIONS.map((o) => (
            <Chip key={o.value} c={c} testID={`ideal-guests-${o.value}`} label={o.label} on={value.guestsMax === o.value}
              onPress={() => set({ guestsMax: value.guestsMax === o.value ? undefined : o.value })} />
          ))}
        </View>
      </View>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Tidiness (at least)</Text>
        <View style={s.row}>
          {([1, 2, 3, 4, 5] as const).map((n) => (
            <Chip key={n} c={c} testID={`ideal-clean-${n}`} label={String(n)} on={value.cleanlinessMin === n}
              onPress={() => set({ cleanlinessMin: value.cleanlinessMin === n ? undefined : n })} />
          ))}
        </View>
      </View>
      <View style={s.block}>
        <Text style={[s.q, { color: c.ink }]}>Sleep schedule</Text>
        <View style={s.row}>
          {SLEEP_PREF_OPTIONS.map((o) => (
            <Chip key={o.value} c={c} testID={`ideal-sleep-${o.value}`} label={o.label} on={value.sleep === o.value}
              onPress={() => set({ sleep: value.sleep === o.value ? undefined : o.value })} />
          ))}
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  block: { gap: 8 },
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  q: { fontSize: 14, fontWeight: '700' },
  help: { fontSize: 12, lineHeight: 17 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8 },
  chipText: { fontSize: 14, fontWeight: '600' },
});
