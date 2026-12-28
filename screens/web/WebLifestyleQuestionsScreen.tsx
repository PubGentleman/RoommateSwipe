import { WAVE2_D3 } from '../../theme/wave2D3';
import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import type { User } from '../../types/models';

type Preferences = NonNullable<NonNullable<User['profileData']>['preferences']>;
type SleepSchedule = NonNullable<Preferences['sleepSchedule']>;
type Cleanliness = NonNullable<Preferences['cleanliness']>;
type NoiseTolerance = NonNullable<Preferences['noiseTolerance']>;
type GuestPolicy = NonNullable<Preferences['guestPolicy']>;

type Q = { id: string; q: string; opts: { v: string; label: string; emoji: string }[] };

const QUESTIONS: Q[] = [
  { id: 'sleepSchedule', q: 'When do you usually go to bed?', opts: [
    { v: 'early_sleeper', label: 'Early bird (before 10 PM)', emoji: '🌅' },
    { v: 'late_sleeper', label: 'Night owl (after midnight)', emoji: '🦉' },
    { v: 'flexible', label: 'Flexible', emoji: '🔄' },
    { v: 'irregular', label: 'Irregular', emoji: '🌗' },
  ]},
  { id: 'cleanliness', q: 'How clean do you keep shared spaces?', opts: [
    { v: 'very_tidy', label: 'Very clean — daily', emoji: '✨' },
    { v: 'moderately_tidy', label: 'Pretty tidy — weekly', emoji: '🧹' },
    { v: 'relaxed', label: 'Relaxed — when needed', emoji: '😌' },
  ]},
  { id: 'noiseTolerance', q: 'How loud is your home environment?', opts: [
    { v: 'prefer_quiet', label: 'Library quiet', emoji: '📚' },
    { v: 'normal_noise', label: 'Some music / TV', emoji: '🎵' },
    { v: 'loud_environments', label: 'Lively', emoji: '🎉' },
  ]},
  { id: 'guestPolicy', q: 'How often do you have guests over?', opts: [
    { v: 'prefer_no_guests', label: 'No guests', emoji: '🚪' },
    { v: 'occasionally', label: 'Occasionally', emoji: '📅' },
    { v: 'frequently', label: 'Guests welcome', emoji: '🥳' },
    { v: 'rarely', label: 'Rarely', emoji: '🌙' },
  ]},
];

export default function WebLifestyleQuestionsScreen() {
  const navigation = useNavigation<any>();
  const { user, updateUser } = useAuth();
  const prefs: any = user?.profileData?.preferences ?? {};
  const normSleep = (v: any): string => {
    const m: Record<string, string> = { early_bird: 'early_sleeper', early_sleeper: 'early_sleeper', night_owl: 'late_sleeper', late_sleeper: 'late_sleeper', flexible: 'flexible', normal: 'flexible', irregular: 'irregular' };
    return v ? (m[String(v)] ?? String(v)) : '';
  };
  const normClean = (v: any): string => {
    if (v === '' || v == null) return '';
    if (typeof v === 'number' || /^\d+$/.test(String(v))) { const n = Number(v); return n >= 5 ? 'very_tidy' : n >= 3 ? 'moderately_tidy' : 'relaxed'; }
    return String(v);
  };
  const normNoise = (v: any): string => {
    if (v === '' || v == null) return '';
    if (typeof v === 'number' || /^\d+$/.test(String(v))) { const n = Number(v); return n <= 2 ? 'prefer_quiet' : n >= 4 ? 'loud_environments' : 'normal_noise'; }
    return String(v);
  };
  const normGuest = (v: any): string => {
    const m: Record<string, string> = { prefer_no_guests: 'prefer_no_guests', no_guests: 'prefer_no_guests', rarely: 'rarely', occasionally: 'occasionally', sometimes: 'occasionally', often: 'frequently', frequently: 'frequently' };
    return v ? (m[String(v)] ?? String(v)) : '';
  };
  const [answers, setAnswers] = React.useState<Record<string, string>>({
    sleepSchedule: normSleep(prefs.sleepSchedule),
    cleanliness: normClean(prefs.cleanliness),
    noiseTolerance: normNoise(prefs.noiseTolerance),
    guestPolicy: normGuest(prefs.guestPolicy ?? prefs.guests),
  });
  React.useEffect(() => {
    setAnswers((cur) => ({
      sleepSchedule: cur.sleepSchedule || normSleep(prefs.sleepSchedule),
      cleanliness: cur.cleanliness || normClean(prefs.cleanliness),
      noiseTolerance: cur.noiseTolerance || normNoise(prefs.noiseTolerance),
      guestPolicy: cur.guestPolicy || normGuest(prefs.guestPolicy ?? prefs.guests),
    }));
  }, [prefs.sleepSchedule, prefs.cleanliness, prefs.noiseTolerance, prefs.guestPolicy, prefs.guests]);
  const [saving, setSaving] = React.useState(false);

  const answeredCount = Object.values(answers).filter(Boolean).length;
  const pct = Math.round((answeredCount / QUESTIONS.length) * 100);

  const onSave = async () => {
    if (!user) { notify('Please sign in'); return; }
    setSaving(true);
    try {
      const nextPrefs: Preferences = {
        ...(user.profileData?.preferences ?? {}),
      };
      if (answers.sleepSchedule) nextPrefs.sleepSchedule = answers.sleepSchedule as SleepSchedule;
      if (answers.cleanliness) nextPrefs.cleanliness = answers.cleanliness as Cleanliness;
      if (answers.noiseTolerance) nextPrefs.noiseTolerance = answers.noiseTolerance as NoiseTolerance;
      if (answers.guestPolicy) nextPrefs.guestPolicy = answers.guestPolicy as GuestPolicy;

      await updateUser({
        profileData: {
          ...(user.profileData ?? {}),
          preferences: nextPrefs,
        },
      });
      notify('Lifestyle answers saved');
      try { navigation.goBack(); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 32, maxWidth: 820, alignSelf: 'center', width: '100%' }}>
        <H2>Lifestyle questions</H2>
        <Sub style={{ marginTop: 6 }}>Better answers = better matches. Updates your compatibility score in real time.</Sub>

        <View style={s.progBar}>
          <View style={[s.progFill, { width: `${pct}%` as any }]} />
        </View>
        <Sub style={{ marginTop: 8, fontSize: 14 }}>{answeredCount} of {QUESTIONS.length} answered · {pct}% complete</Sub>

        <View style={{ gap: 16, marginTop: 22 }}>
          {QUESTIONS.map((q, idx) => (
            <Card key={q.id}>
              <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink3, letterSpacing: 0.5 }}>QUESTION {idx + 1}</Text>
              <H3 style={{ marginTop: 4 }}>{q.q}</H3>
              <View style={{ marginTop: 14, gap: 8 }}>
                {q.opts.map((o) => {
                  const sel = answers[q.id] === o.v;
                  return (
                    <Pressable
                      key={o.v}
                      onPress={() => setAnswers((prev) => ({ ...prev, [q.id]: prev[q.id] === o.v ? '' : o.v }))}
                      style={[s.opt, sel && s.optActive]}
                    >
                      <Text style={{ fontSize: 22 }}>{o.emoji}</Text>
                      <Text style={{ flex: 1, color: C.ink, fontWeight: '600' }}>{o.label}</Text>
                      <View style={[s.radio, sel && { borderColor: C.primary, backgroundColor: C.primary }]} />
                    </Pressable>
                  );
                })}
              </View>
            </Card>
          ))}
        </View>

        <View style={{ marginTop: 22, flexDirection: 'row', justifyContent: 'flex-end', gap: 10, alignItems: 'center' }}>
          {saving ? <ActivityIndicator color={C.primary} /> : null}
          <Button label="Back" variant="outline" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} />
          <Button label={saving ? 'Saving…' : 'Save answers'} onPress={onSave} />
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  progBar: { marginTop: 16, height: 8, borderRadius: 4, backgroundColor: C.bg3, overflow: 'hidden' },
  progFill: { height: '100%', backgroundColor: C.primary },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  optActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.line },
});
