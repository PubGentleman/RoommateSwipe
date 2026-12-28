/**
 * Optional age-range + zodiac matching settings (owner override of Legal R2,
 * Nov 30 2026, 5:35 PM ET). Used in onboarding (optional step with Skip) and in
 * profile preferences. Everything starts OFF and unselected; skipping = off.
 * Only shown when MATCHING_FLAGS.ageZodiacOptIn is on.
 */
import React from 'react';
import { View, Text, Pressable, TextInput, StyleSheet } from 'react-native';
import { a11yState } from '../utils/a11y';
import { useTheme } from '@/hooks/useTheme';
import type { ThemeColors } from '@/constants/theme';
import { MATCHING_FLAGS, ZODIAC_SIGNS_SELECTABLE } from '../utils/matchingCore';

export interface MatchingExtrasValue {
  ageRangeEnabled: boolean;
  preferredAgeMin: string;
  preferredAgeMax: string;
  /** Sign the user picks themselves. Never computed from birthday. */
  zodiacSign: string;
  zodiacShow: boolean;
  zodiacCount: boolean;
}

export const EMPTY_MATCHING_EXTRAS: MatchingExtrasValue = {
  ageRangeEnabled: false, preferredAgeMin: '', preferredAgeMax: '', zodiacSign: '', zodiacShow: false, zodiacCount: false,
};

/** DB columns to save. Turning a setting off clears it. */
export function matchingExtrasToProfileUpdates(v: MatchingExtrasValue): Record<string, unknown> {
  const min = parseInt(v.preferredAgeMin, 10);
  const max = parseInt(v.preferredAgeMax, 10);
  const rangeOk = v.ageRangeEnabled && min >= 18 && max >= min && max < 120;
  return {
    age_range_opt_in: rangeOk,
    preferred_age_min: rangeOk ? min : null,
    preferred_age_max: rangeOk ? max : null,
    zodiac_sign_selected: v.zodiacShow || v.zodiacCount ? (v.zodiacSign || null) : null,
    zodiac_show_opt_in: !!v.zodiacSign && v.zodiacShow,
    zodiac_count_opt_in: !!v.zodiacSign && v.zodiacCount,
  };
}

export function matchingExtrasFromProfile(p: Record<string, any> | null | undefined): MatchingExtrasValue {
  const r = p || {};
  return {
    ageRangeEnabled: r.age_range_opt_in === true,
    preferredAgeMin: r.age_range_opt_in && r.preferred_age_min ? String(r.preferred_age_min) : '',
    preferredAgeMax: r.age_range_opt_in && r.preferred_age_max ? String(r.preferred_age_max) : '',
    zodiacSign: r.zodiac_sign_selected || '',
    zodiacShow: r.zodiac_show_opt_in === true,
    zodiacCount: r.zodiac_count_opt_in === true,
  };
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export function MatchingExtrasOptIn({ value, onChange }: { value: MatchingExtrasValue; onChange: (v: MatchingExtrasValue) => void }) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  if (!MATCHING_FLAGS.ageZodiacOptIn) return null;
  const set = (patch: Partial<MatchingExtrasValue>) => onChange({ ...value, ...patch });
  return (
    <View testID="matching-extras-optin" style={{ gap: 14 }}>
      <View style={s.card}>
        <Toggle
          testID="optin-age-toggle"
          label="Use a preferred roommate age range"
          on={value.ageRangeEnabled}
          onPress={() => set({ ageRangeEnabled: !value.ageRangeEnabled })}
        />
        <Text style={s.help}>
          Optional, and off by default. Turn it on if you'd like roommate matches closer to an age range you choose: people get a small boost only when you're each inside the other's range.
          Nobody is hidden. Only for roommate-to-roommate matching, never shown to hosts, never sent to our AI. Leave it off to match without any age preference. Change it any time in Settings.
        </Text>
        {value.ageRangeEnabled ? (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 10, alignItems: 'center' }}>
            <TextInput testID="optin-age-min" style={s.input} keyboardType="numeric" placeholder="Min (18+)" value={value.preferredAgeMin} onChangeText={(t) => set({ preferredAgeMin: t.replace(/\D/g, '') })} />
            <Text style={s.help}>to</Text>
            <TextInput testID="optin-age-max" style={s.input} keyboardType="numeric" placeholder="Max" value={value.preferredAgeMax} onChangeText={(t) => set({ preferredAgeMax: t.replace(/\D/g, '') })} />
          </View>
        ) : null}
      </View>

      <View style={s.card}>
        <Text style={s.label}>Zodiac (just for fun)</Text>
        <Text style={s.help}>Optional, and off by default. Pick your sign yourself; we never work it out from your birthday. Only for roommate-to-roommate matching, never shown to hosts, never sent to our AI.</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
          {ZODIAC_SIGNS_SELECTABLE.map((z) => (
            <Pressable key={z} onPress={() => set({ zodiacSign: value.zodiacSign === z ? '' : z })} style={[s.chip, value.zodiacSign === z ? s.chipOn : null]}>
              <Text style={[s.chipText, value.zodiacSign === z ? s.chipTextOn : null]}>{cap(z)}</Text>
            </Pressable>
          ))}
        </View>
        {!value.zodiacSign ? <Text style={s.help}>Pick a sign to turn on either zodiac option below.</Text> : null}
        <Toggle testID="optin-zodiac-show" label="Show my sign on my profile" on={value.zodiacShow} disabled={!value.zodiacSign} onPress={() => set({ zodiacShow: !value.zodiacShow })} />
        <Text style={s.help}>Off by default. Shows the sign you picked to other renters on your roommate profile.</Text>
        <Toggle testID="optin-zodiac-count" label="Count zodiac in my matches" on={value.zodiacCount} disabled={!value.zodiacSign} onPress={() => set({ zodiacCount: !value.zodiacCount })} />
        <Text style={s.help}>Off by default. Counts only if you both turn it on, and it can add at most 2 compatibility points. It never overrides dealbreakers. Change zodiac any time in Settings.</Text>
      </View>
    </View>
  );
}

function Toggle({ label, on, onPress, disabled, testID }: { label: string; on: boolean; onPress: () => void; disabled?: boolean; testID?: string }) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  return (
    <Pressable testID={testID} accessibilityRole="switch" {...a11yState({ checked: on, disabled: !!disabled })} disabled={disabled} onPress={onPress} style={[s.toggleRow, disabled ? { opacity: 0.45 } : null]}>
      <View style={[s.box, on ? s.boxOn : null]}>{on ? <Text style={s.tick}>✓</Text> : null}</View>
      <Text style={s.label}>{label}</Text>
    </Pressable>
  );
}

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  card: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: t.border, backgroundColor: t.card },
  label: { fontSize: 15, fontWeight: '700', color: t.text, flexShrink: 1 },
  help: { fontSize: 14, color: t.textSecondary, marginTop: 4, lineHeight: 18 },
  input: { borderWidth: 1, borderColor: t.border, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, width: 100, fontSize: 16, color: t.text, backgroundColor: t.inputBackground },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 10 },
  box: { width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: t.textFaint, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: t.primary, borderColor: t.primary },
  tick: { color: t.buttonText, fontWeight: '800', fontSize: 14 },
  chip: { minHeight: 44, justifyContent: 'center', paddingVertical: 6, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1, borderColor: t.border },
  chipOn: { backgroundColor: t.primary, borderColor: t.primary },
  chipText: { fontSize: 14, color: t.textSecondary },
  chipTextOn: { color: t.buttonText, fontWeight: '700' },
});

export default MatchingExtrasOptIn;
