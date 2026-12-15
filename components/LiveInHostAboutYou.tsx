/**
 * "About you" for live-in hosts (Errol, Dec 14-15 2026): shown in the listing flow when the host answers "Yes, I live here".
 * The same matching questions renters answer (sleep, cleanliness, noise, guests, smoking, drinking, pets, work from home,
 * dealbreakers, optional roommate preference). Budget, neighborhoods and move-in are not asked: the listing covers them.
 * Answers save to the host's own profile (same columns as renters), so a later roommate profile already has them.
 * Web and iOS. Hidden while LIVE_IN_HOST_MATCHING_ENABLED is off.
 */
import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { useConfirm } from '../contexts/ConfirmContext';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../constants/liveInHostFlag';
import { GENDER_PREFERENCES_ENABLED } from '../constants/featureFlags';
import { GENDER_PREFERENCE_HELP, GENDER_PREFERENCE_CONFIRM } from '../constants/genderFieldCopy';
import { gateGenderPreferenceChange } from '../utils/genderPreferenceConfirm';
import { genderPreferenceConfirmStore } from '../utils/genderPreferenceConfirmStore';
import { loadMyAboutYou, saveMyAboutYou } from '../services/liveInHostService';
import {
  ABOUT_YOU_QUESTIONS, ABOUT_YOU_KEYS, ABOUT_YOU_DEALBREAKERS, ABOUT_YOU_HOUSEHOLD_PREF_OPTIONS, aboutYouCoreCount, ABOUT_YOU_MIN_CORE,
  type AboutYouAnswers, type AboutYouKey,
} from '../supabase/functions/_shared/liveInHost';

/** Load / edit / save the host's About you answers. save() is called by the listing form after the listing itself saved. */
export function useLiveInAboutYou(active: boolean, enabled: boolean = LIVE_IN_HOST_MATCHING_ENABLED) {
  const [answers, setAnswers] = React.useState<AboutYouAnswers>({ dealbreakers: [] });
  const [loaded, setLoaded] = React.useState(false);
  const touched = React.useRef(false);
  React.useEffect(() => {
    if (!enabled || !active || loaded) return;
    let alive = true;
    loadMyAboutYou().then((a) => { if (alive && !touched.current) setAnswers(a); }).catch(() => undefined).finally(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, [enabled, active, loaded]);
  const update = React.useCallback((next: AboutYouAnswers) => { touched.current = true; setAnswers(next); }, []);
  const save = React.useCallback(async (userId: string) => {
    if (!enabled || !active || !userId) return null;
    return saveMyAboutYou(userId, answers);
  }, [enabled, active, answers]);
  return { enabled, answers, setAnswers: update, loaded, save };
}

type Colors = { ink: string; muted: string; line: string; accent: string; chipBg: string };
const DARK: Colors = { ink: '#F2F2F2', muted: '#A0A4AA', line: 'rgba(255,255,255,0.14)', accent: '#FF6B5B', chipBg: 'rgba(255,107,91,0.14)' };

export default function LiveInHostAboutYou({
  value, onChange, colors = DARK, enabled = LIVE_IN_HOST_MATCHING_ENABLED, userId,
}: { value: AboutYouAnswers; onChange: (v: AboutYouAnswers) => void; colors?: Partial<Colors>; enabled?: boolean; userId?: string | null }) {
  const c = { ...DARK, ...colors };
  const { confirm } = useConfirm();
  if (!enabled) return null;
  const set = (k: AboutYouKey, v: any) => onChange({ ...value, [k]: (value as any)[k] === v ? null : v });
  const toggleDeal = (d: string) => {
    const cur = value.dealbreakers ?? [];
    onChange({ ...value, dealbreakers: cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d] });
  };
  const core = aboutYouCoreCount(value);
  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="radio" accessibilityState={{ checked: on }}
      style={[st.chip, { borderColor: on ? c.accent : c.line, backgroundColor: on ? c.chipBg : 'transparent' }]}>
      <Text style={[st.chipText, { color: on ? c.accent : c.ink }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View testID="livein-about-you" style={[st.wrap, { borderColor: c.line }]}>
      <Text style={[st.title, { color: c.ink }]}>About you</Text>
      <Text style={[st.sub, { color: c.muted }]}>
        Since you live here, renters will be living with you. Answer the same questions renters do and they'll see how well you'd live together.
        Your answers stay private: renters only see the match and short reasons like "both early birds".
      </Text>
      {ABOUT_YOU_KEYS.map((k) => (
        <View key={k} style={st.q}>
          <Text style={[st.qLabel, { color: c.ink }]}>{ABOUT_YOU_QUESTIONS[k].label}</Text>
          <View style={st.chips}>
            {(ABOUT_YOU_QUESTIONS[k].options as ReadonlyArray<{ value: any; label: string }>).map((o) =>
              chip(k + String(o.value), o.label, (value as any)[k] === o.value, () => set(k, o.value)))}
          </View>
        </View>
      ))}
      <View style={st.q}>
        <Text style={[st.qLabel, { color: c.ink }]}>Dealbreakers in your home</Text>
        <View style={st.chips}>
          {ABOUT_YOU_DEALBREAKERS.map((d) => chip('db' + d.value, d.label, (value.dealbreakers ?? []).includes(d.value), () => toggleDeal(d.value)))}
        </View>
      </View>
      {GENDER_PREFERENCES_ENABLED ? (
        <View style={st.q}>
          <Text style={[st.qLabel, { color: c.ink }]}>Roommate preference (optional)</Text>
          <View style={st.chips}>
            {ABOUT_YOU_HOUSEHOLD_PREF_OPTIONS.map((o) => chip('hp' + o.value, o.label, (value.household_gender_preference ?? 'any') === o.value, async () => {
              const prev = value.household_gender_preference ?? 'any';
              const ok = await gateGenderPreferenceChange({ prev, next: o.value, userId: userId ?? undefined, store: genderPreferenceConfirmStore, ask: () => confirm({ ...GENDER_PREFERENCE_CONFIRM }) });
              if (ok) onChange({ ...value, household_gender_preference: o.value });
            }))}
          </View>
          <Text style={[st.hint, { color: c.muted }]}>{GENDER_PREFERENCE_HELP} It never changes who can see your listing.</Text>
        </View>
      ) : null}
      <Text style={[st.hint, { color: core >= ABOUT_YOU_MIN_CORE ? '#3ECF8E' : c.muted }]} testID="livein-about-you-status">
        {core >= ABOUT_YOU_MIN_CORE
          ? 'Renters will see "You & the host" on this listing.'
          : 'Answer at least ' + ABOUT_YOU_MIN_CORE + ' of sleep, tidiness, noise, guests and smoking to show "You & the host". You can skip this.'}
      </Text>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { marginTop: 20, padding: 14, borderRadius: 12, borderWidth: 1, gap: 4 },
  title: { fontSize: 16, fontWeight: '800' },
  sub: { fontSize: 13, lineHeight: 18, marginBottom: 6 },
  q: { marginTop: 10 },
  qLabel: { fontSize: 14, fontWeight: '700', marginBottom: 6 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13, fontWeight: '600' },
  hint: { fontSize: 12, lineHeight: 17, marginTop: 8 },
});
