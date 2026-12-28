/**
 * Roommate gender preference opt-in (Errol, Dec 24 2026 voice call).
 *
 * A clear toggle, OFF by default. While it is OFF the preference choices are hidden and the saved values are
 * household_gender_preference = 'any' + gender_filter_opt_in = false, so the person is neither filtered by gender nor
 * filters anyone (someone else's own opt-in is still honored by the server rule in filter_roommate_candidates).
 * Turning it ON shows the choices (No preference / Female / Male / Non-binary / Same gender as me) and, the first time,
 * the existing one-time explainer. Nothing is turned on until the person confirms.
 *
 * Works on web and native. Roommate matching only; never used for listings.
 */
import React from 'react';
import { View, Text, Pressable, Switch, StyleSheet } from 'react-native';
import { GENDER_PREFERENCE_HELP, GENDER_PREFERENCE_CONFIRM } from '../constants/genderFieldCopy';
import { ROOMMATE_GENDER_PREFERENCE_OPTIONS } from '../constants/roommateGenderPreferenceOptions';
import { gateGenderPreferenceChange } from '../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../utils/genderPreferenceConfirmStore';
import { SETTINGS_TOGGLE_COLORS } from '../constants/settingsToggleColors';

import { palette } from '../constants/tokens';
export type GenderOptInState = { optedIn: boolean; preference: string };

/** Saved values for a toggle state. OFF always saves 'any' + false. */
export function genderOptInSavedFields(state: GenderOptInState): { household_gender_preference: string; gender_filter_opt_in: boolean } {
  if (!state.optedIn) return { household_gender_preference: 'any', gender_filter_opt_in: false };
  const known = ROOMMATE_GENDER_PREFERENCE_OPTIONS.some((o) => o.value === state.preference) || state.preference === 'women_and_nonbinary';
  return { household_gender_preference: known ? state.preference : 'any', gender_filter_opt_in: true };
}

/** Initial toggle state from the stored row: ON only when the stored opt-in is explicitly true. */
export function genderOptInFromStored(pref: unknown, optIn: unknown): GenderOptInState {
  const optedIn = optIn === true;
  return { optedIn, preference: optedIn && typeof pref === 'string' && pref ? pref : 'any' };
}

type Props = {
  value: GenderOptInState;
  onChange: (next: GenderOptInState) => void;
  userId?: string | null;
  ask: (opts: { title: string; message: string; confirmText: string; cancelText: string }) => Promise<boolean>;
  colors?: { ink?: string; muted?: string; primary?: string; border?: string };
  title?: string;
  testIDPrefix?: string;
};

export function RoommateGenderOptIn({ value, onChange, userId, ask, colors, title = 'Use gender in my roommate matches', testIDPrefix = 'gender-opt-in' }: Props) {
  const ink = colors?.ink ?? '#111111';
  const muted = colors?.muted ?? '#4B5563';
  const primary = colors?.primary ?? palette.coral;
  const border = colors?.border ?? '#E4E6EB';

  const setOn = async (on: boolean) => {
    if (!on) { onChange({ optedIn: false, preference: 'any' }); return; }
    const ok = await gateGenderPreferenceChange({
      prev: 'any', next: 'opt_in', userId: userId ?? undefined, store: genderPreferenceConfirmStore,
      ask: () => ask({ ...GENDER_PREFERENCE_CONFIRM }),
    });
    if (ok) onChange({ optedIn: true, preference: value.preference && value.preference !== 'any' ? value.preference : 'any' });
  };

  return (
    <View style={st.wrap} testID={testIDPrefix}>
      <View style={st.row}>
        <View style={{ flex: 1 }}>
          <Text style={[st.title, { color: ink }]}>{title}</Text>
          <Text style={[st.hint, { color: muted }]}>Optional. Off unless you turn it on, and separate from accepting the Terms.</Text>
        </View>
        <Switch
          testID={testIDPrefix + '-toggle'}
          value={value.optedIn}
          onValueChange={(v) => { void setOn(v); }}
          accessibilityLabel={title}
          trackColor={{ false: SETTINGS_TOGGLE_COLORS.trackOff, true: SETTINGS_TOGGLE_COLORS.trackOn }}
          thumbColor={SETTINGS_TOGGLE_COLORS.thumb}
          {...({ activeThumbColor: SETTINGS_TOGGLE_COLORS.thumb } as any)}
        />
      </View>
      {value.optedIn ? (
        <View style={st.chips} testID={testIDPrefix + '-choices'}>
          {ROOMMATE_GENDER_PREFERENCE_OPTIONS.map((o) => {
            const on = value.preference === o.value;
            return (
              <Pressable
                key={o.value}
                testID={testIDPrefix + '-' + o.value}
                accessibilityRole="radio"
                accessibilityState={{ checked: on, selected: on }}
                onPress={() => onChange({ optedIn: true, preference: o.value })}
                style={[st.chip, { borderColor: on ? primary : border }, on ? { backgroundColor: '#FFE9E6' } : null]}
              >
                <Text style={{ color: on ? '#C62F28' : ink, fontWeight: on ? '700' : '500', fontSize: 14 }}>{o.label}</Text>
              </Pressable>
            );
          })}
        </View>
      ) : null}
      <Text style={[st.hint, { color: muted, marginTop: 6 }]}>{GENDER_PREFERENCE_HELP}</Text>
      <Text style={[st.hint, { color: muted, marginTop: 4 }]} testID={testIDPrefix + '-clarity'}>
        Turn it on only if you want gender to narrow your roommate matches. It only affects roommate matching and filtering; roommate cards still show the gender label another renter chose to share. You can turn it off or change it any time in Settings.
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  title: { fontSize: 15, fontWeight: '700' },
  hint: { fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
});
