import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput } from 'react-native';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Badge, Btn, Avatar } from './_shell';

const SUGGESTED = [
  { i: 'AK', n: 'Alex K.', age: '27 · Designer', budget: '$1,800', match: 94, c: '#FF6B6B', tags: ['Quiet', 'Clean', 'Pets ok'] },
  { i: 'JT', n: 'Jordan T.', age: '29 · Engineer', budget: '$2,000', match: 91, c: '#4ECDC4', tags: ['Social', 'Cooks', 'Early bird'] },
  { i: 'MR', n: 'Maya R.', age: '26 · Marketing', budget: '$1,750', match: 88, c: '#FFA500', tags: ['Quiet', 'Plants', 'Yoga'] },
  { i: 'NK', n: 'Nora K.', age: '30 · Doctor', budget: '$2,200', match: 86, c: '#A855F7', tags: ['Clean', 'Pets ok'] },
  { i: 'TC', n: 'Tara C.', age: '25 · Writer', budget: '$1,600', match: 84, c: '#5B7FFF', tags: ['Creative', 'Night owl'] },
  { i: 'SR', n: 'Sam R.', age: '28 · Architect', budget: '$2,100', match: 82, c: '#3ECF8E', tags: ['Tidy', 'Coffee'] },
];

export default function WebAgentBuildGroupScreen() {
  const [picked, setPicked] = useState<string[]>(['AK', 'JT']);
  const toggle = (i: string) =>
    setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));

  return (
    <AgentShell activeKey="WebAgentBuildGroup">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Build a Group</H1>
          <Sub style={{ marginTop: 8 }}>Mix and match renters into a high-compatibility group.</Sub>
        </View>
        <Btn label="Save Draft" variant="outline" />
      </View>

      <View style={s.twoCol}>
        <Card style={{ flex: 1 }}>
          <H3 style={{ marginBottom: 16 }}>Group Setup</H3>
          <Field label="Group name">
            <TextInput
              defaultValue="Brooklyn Bunch"
              placeholderTextColor={A.ink4}
              style={s.input}
            />
          </Field>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Target neighborhood" style={{ flex: 1 }}>
              <TextInput
                defaultValue="Crown Heights, Bed-Stuy"
                placeholderTextColor={A.ink4}
                style={s.input}
              />
            </Field>
            <Field label="Move-in date" style={{ flex: 1 }}>
              <TextInput
                defaultValue="Feb 1, 2026"
                placeholderTextColor={A.ink4}
                style={s.input}
              />
            </Field>
          </View>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Field label="Group size" style={{ flex: 1 }}>
              <TextInput defaultValue="4" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <Field label="Budget per person" style={{ flex: 1 }}>
              <TextInput defaultValue="$1,800-$2,200" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
          </View>

          <H4 style={{ marginTop: 20, marginBottom: 10 }}>Group preferences</H4>
          <View style={s.chipsRow}>
            {['Pet friendly', 'Non-smoker', 'Cleanliness: high', 'Quiet hours', 'Cooks at home'].map((c) => (
              <View key={c} style={s.chip}>
                <Text style={{ fontSize: 12, color: A.primaryDark, fontWeight: '600' }}>{c}</Text>
              </View>
            ))}
          </View>

          <View style={s.summaryBox}>
            <Text style={{ fontSize: 13, fontWeight: '700', color: A.ink, marginBottom: 6 }}>
              Selected: {picked.length} of 4
            </Text>
            <Small>Combined budget: ${picked.length * 1900}/mo · Avg compatibility 91%</Small>
            <Btn label="Create Group" full style={{ marginTop: 14 }} />
          </View>
        </Card>

        <View style={{ flex: 1.4 }}>
          <View style={s.subHeader}>
            <H3>Suggested Renters</H3>
            <Badge variant="info">AI-ranked</Badge>
          </View>
          <View style={{ gap: 12 }}>
            {SUGGESTED.map((r) => {
              const isPicked = picked.includes(r.i);
              return (
                <Card key={r.i} style={[s.renterCard, isPicked && { borderColor: A.primary, borderWidth: 2 }]}>
                  <Avatar initials={r.i} size={48} color={r.c} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <H4>{r.n}</H4>
                      <Badge variant="success">{r.match}% match</Badge>
                    </View>
                    <Small style={{ marginTop: 2 }}>{r.age} · Budget {r.budget}</Small>
                    <View style={{ flexDirection: 'row', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                      {r.tags.map((t) => (
                        <View key={t} style={s.tag}>
                          <Text style={{ fontSize: 11, color: A.ink3, fontWeight: '600' }}>{t}</Text>
                        </View>
                      ))}
                    </View>
                  </View>
                  <Btn
                    label={isPicked ? '✓ Added' : '+ Add'}
                    size="sm"
                    variant={isPicked ? 'success' : 'outline'}
                    onPress={() => toggle(r.i)}
                  />
                </Card>
              );
            })}
          </View>
        </View>
      </View>
    </AgentShell>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: any }) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: A.ink2, marginBottom: 6, letterSpacing: 0.3 }}>
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  twoCol: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  input: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: A.line,
    backgroundColor: A.bg2, fontSize: 14, color: A.ink,
    ...(({ outlineStyle: 'none' } as any)),
  },
  chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: A.primaryLight },
  summaryBox: { marginTop: 24, padding: 16, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderColor: A.line },
  subHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 },
  renterCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14 },
  tag: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 999, backgroundColor: A.bg2, borderWidth: 1, borderColor: A.line },
});
