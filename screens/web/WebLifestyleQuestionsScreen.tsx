import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

type Q = { id: string; q: string; opts: { v: string; label: string; emoji: string }[] };

const QUESTIONS: Q[] = [
  { id: 'sleep', q: 'When do you usually go to bed?', opts: [
    { v: 'early', label: 'Early bird (before 10 PM)', emoji: '🌅' },
    { v: 'normal', label: 'Normal (10 PM – 12 AM)', emoji: '🌙' },
    { v: 'night', label: 'Night owl (after 12 AM)', emoji: '🦉' },
    { v: 'varies', label: 'It varies', emoji: '🔄' },
  ]},
  { id: 'clean', q: 'How clean do you keep shared spaces?', opts: [
    { v: 'spotless', label: 'Spotless — clean daily', emoji: '✨' },
    { v: 'tidy', label: 'Tidy — weekly cleaning', emoji: '🧹' },
    { v: 'lived', label: 'Lived-in — bi-weekly', emoji: '🛋️' },
    { v: 'casual', label: 'Casual — when needed', emoji: '😌' },
  ]},
  { id: 'noise', q: 'How loud is your home environment?', opts: [
    { v: 'silent', label: 'Library quiet', emoji: '📚' },
    { v: 'low', label: 'Low — soft music ok', emoji: '🎵' },
    { v: 'medium', label: 'Medium — TV, calls', emoji: '📺' },
    { v: 'high', label: 'High — friends often over', emoji: '🎉' },
  ]},
  { id: 'guests', q: 'How often do you have guests over?', opts: [
    { v: 'rare', label: 'Rarely', emoji: '🚪' },
    { v: 'monthly', label: 'A few times a month', emoji: '📅' },
    { v: 'weekly', label: 'Weekly', emoji: '🗓️' },
    { v: 'often', label: 'Multiple times a week', emoji: '🥳' },
  ]},
  { id: 'work', q: 'Where do you work most often?', opts: [
    { v: 'office', label: 'Office full-time', emoji: '🏢' },
    { v: 'hybrid', label: 'Hybrid', emoji: '🔀' },
    { v: 'remote', label: 'Fully remote from home', emoji: '🏠' },
    { v: 'student', label: 'Student / on campus', emoji: '🎓' },
  ]},
  { id: 'pets', q: 'How do you feel about pets?', opts: [
    { v: 'love', label: 'Love them — have one', emoji: '🐶' },
    { v: 'ok', label: 'Fine with roommate having one', emoji: '🐱' },
    { v: 'no', label: 'Prefer pet-free', emoji: '🚫' },
    { v: 'allergic', label: 'Allergic', emoji: '🤧' },
  ]},
];

export default function WebLifestyleQuestionsScreen() {
  const navigation = useNavigation<any>();
  const [answers, setAnswers] = React.useState<Record<string, string>>({});

  const answered = Object.keys(answers).length;
  const pct = Math.round((answered / QUESTIONS.length) * 100);

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 820, alignSelf: 'center', width: '100%' }}>
        <H2>Lifestyle questions</H2>
        <Sub style={{ marginTop: 6 }}>Better answers = better matches. Updates your compatibility score in real time.</Sub>

        {/* Progress */}
        <View style={s.progBar}>
          <View style={[s.progFill, { width: `${pct}%` as any }]} />
        </View>
        <Sub style={{ marginTop: 8, fontSize: 12 }}>{answered} of {QUESTIONS.length} answered · {pct}% complete</Sub>

        <View style={{ gap: 16, marginTop: 22 }}>
          {QUESTIONS.map((q, idx) => (
            <Card key={q.id}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink3, letterSpacing: 0.5 }}>QUESTION {idx + 1}</Text>
              <H3 style={{ marginTop: 4 }}>{q.q}</H3>
              <View style={{ marginTop: 14, gap: 8 }}>
                {q.opts.map((o) => {
                  const sel = answers[q.id] === o.v;
                  return (
                    <Pressable key={o.v} onPress={() => setAnswers({ ...answers, [q.id]: o.v })} style={[s.opt, sel && s.optActive]}>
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

        <View style={{ marginTop: 22, flexDirection: 'row', justifyContent: 'flex-end', gap: 10 }}>
          <Button label="Back" variant="outline" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} />
          <Button label="Save answers" onPress={() => notify('Lifestyle answers saved')} />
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
