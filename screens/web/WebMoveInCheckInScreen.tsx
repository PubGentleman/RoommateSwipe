import React, { useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import { C, R, Card, Button, H2, Sub, WebPage } from './_shell';

import { palette } from '../../constants/tokens';
const STEPS = ['Move-in date', 'Experience', 'Roommates', 'Property'] as const;

const SCALE = [
  { v: 1, label: 'Bad' },
  { v: 2, label: 'Meh' },
  { v: 3, label: 'OK' },
  { v: 4, label: 'Good' },
  { v: 5, label: 'Great' },
];

const ROOMMATE_TAGS = ['Clean', 'Respectful', 'Quiet', 'Communicative', 'Friendly', 'Easygoing'];
const PROPERTY_TAGS = ['As described', 'Move-in ready', 'Responsive host', 'Good value', 'Quiet building', 'Great location'];

export default function WebMoveInCheckInScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const listingId = route.params?.listingId;

  const [step, setStep] = useState(0);
  const [movedIn, setMovedIn] = useState<'yes' | 'not_yet' | 'cancelled' | null>(null);
  const [moveDate, setMoveDate] = useState('');
  const [overall, setOverall] = useState<number | null>(null);
  const [roommateScore, setRoommateScore] = useState<number | null>(null);
  const [roommateTags, setRoommateTags] = useState<string[]>([]);
  const [propertyScore, setPropertyScore] = useState<number | null>(null);
  const [propertyTags, setPropertyTags] = useState<string[]>([]);
  const [notes, setNotes] = useState('');

  const toggle = (arr: string[], setArr: (v: string[]) => void, t: string) => {
    setArr(arr.includes(t) ? arr.filter((x) => x !== t) : [...arr, t]);
  };

  const canContinue = () => {
    if (step === 0) return movedIn !== null && (movedIn !== 'yes' || moveDate.trim().length > 0);
    if (step === 1) return overall !== null;
    if (step === 2) return roommateScore !== null;
    if (step === 3) return propertyScore !== null;
    return false;
  };

  const next = () => {
    if (step < STEPS.length - 1) {
      setStep(step + 1);
    } else {
      nav.navigate('WebMoveInSuccess', { listingId });
    }
  };

  const back = () => {
    if (step > 0) setStep(step - 1);
    else nav.goBack();
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <Pressable onPress={back} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 16 }}>
          <Feather name="arrow-left" size={18} color={C.ink2} />
          <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }}>Back</Text>
        </Pressable>

        <H2>Move-in check-in</H2>
        <Sub style={{ marginTop: 4 }}>How did your move-in go? Your feedback helps Pi match better.</Sub>

        {/* progress */}
        <View style={{ flexDirection: 'row', gap: 6, marginTop: 20, marginBottom: 20 }}>
          {STEPS.map((label, i) => (
            <View key={label} style={{ flex: 1 }}>
              <View style={{ height: 4, borderRadius: 2, backgroundColor: i <= step ? C.primary : C.line }} />
              <Text style={{ fontSize: 11, fontWeight: '600', color: i === step ? C.ink : C.ink3, marginTop: 6 }}>
                {i + 1}. {label}
              </Text>
            </View>
          ))}
        </View>

        <Card>
          {step === 0 ? (
            <View>
              <Text style={s.q}>Did you move in?</Text>
              <View style={{ gap: 10, marginTop: 12 }}>
                {[
                  { v: 'yes', label: 'Yes — I moved in', icon: 'check-circle' as const, color: C.success },
                  { v: 'not_yet', label: 'Not yet — still planning', icon: 'clock' as const, color: C.warning },
                  { v: 'cancelled', label: "Plans changed — didn't move in", icon: 'x-circle' as const, color: C.error },
                ].map((o) => {
                  const active = movedIn === o.v;
                  return (
                    <Pressable
                      key={o.v}
                      onPress={() => setMovedIn(o.v as any)}
                      style={[s.option, active && { borderColor: o.color, backgroundColor: o.color + '10' }]}
                    >
                      <Feather name={o.icon} size={20} color={active ? o.color : C.ink3} />
                      <Text style={{ fontSize: 14, fontWeight: '700', color: active ? C.ink : C.ink2 }}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>

              {movedIn === 'yes' ? (
                <View style={{ marginTop: 16 }}>
                  <Text style={s.label}>Move-in date</Text>
                  <TextInput
                    value={moveDate}
                    onChangeText={setMoveDate}
                    placeholder="e.g. April 1, 2026"
                    placeholderTextColor={C.ink4}
                    style={s.input}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {step === 1 ? (
            <View>
              <Text style={s.q}>How was the experience overall?</Text>
              <ScaleRow value={overall} onChange={setOverall} />
            </View>
          ) : null}

          {step === 2 ? (
            <View>
              <Text style={s.q}>How are your roommates working out?</Text>
              <ScaleRow value={roommateScore} onChange={setRoommateScore} />
              <Text style={[s.label, { marginTop: 20 }]}>What stands out? (optional)</Text>
              <TagRow tags={ROOMMATE_TAGS} selected={roommateTags} onToggle={(t) => toggle(roommateTags, setRoommateTags, t)} />
            </View>
          ) : null}

          {step === 3 ? (
            <View>
              <Text style={s.q}>How is the property?</Text>
              <ScaleRow value={propertyScore} onChange={setPropertyScore} />
              <Text style={[s.label, { marginTop: 20 }]}>What stands out? (optional)</Text>
              <TagRow tags={PROPERTY_TAGS} selected={propertyTags} onToggle={(t) => toggle(propertyTags, setPropertyTags, t)} />
              <Text style={[s.label, { marginTop: 20 }]}>Anything else? (optional)</Text>
              <TextInput
                value={notes}
                onChangeText={setNotes}
                placeholder="Share what worked or what you'd change…"
                placeholderTextColor={C.ink4}
                multiline
                numberOfLines={4}
                style={[s.input, { height: 96, paddingTop: 12, textAlignVertical: 'top' as any }]}
              />
            </View>
          ) : null}
        </Card>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 20 }}>
          <Button label={step === 0 ? 'Cancel' : 'Back'} variant="ghost" onPress={back} />
          <Button
            label={step === STEPS.length - 1 ? 'Submit check-in' : 'Continue'}
            onPress={next}
            disabled={!canContinue()}
            icon={step === STEPS.length - 1 ? undefined : undefined}
          />
        </View>
      </ScrollView>
    </WebPage>
  );
}

function ScaleRow({ value, onChange }: { value: number | null; onChange: (v: number) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
      {SCALE.map((o) => {
        const active = value === o.v;
        return (
          <Pressable
            key={o.v}
            onPress={() => onChange(o.v)}
            style={[s.scale, active && { borderColor: C.primary, backgroundColor: 'rgba(255,107,107,0.10)' }]}
          >
            <Text style={{ fontSize: 18, fontWeight: '800', color: active ? C.primary : C.ink2 }}>{o.v}</Text>
            <Text style={{ fontSize: 11, fontWeight: '600', color: active ? C.primary : C.ink3, marginTop: 2 }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function TagRow({ tags, selected, onToggle }: { tags: string[]; selected: string[]; onToggle: (t: string) => void }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
      {tags.map((t) => {
        const active = selected.includes(t);
        return (
          <Pressable
            key={t}
            onPress={() => onToggle(t)}
            style={[s.tag, active && { backgroundColor: 'rgba(255,107,91,0.15)', borderColor: 'rgba(255,107,91,0.3)' }]}
          >
            <Text style={{ fontSize: 12, fontWeight: '600', color: active ? palette.coral : C.ink2 }}>{t}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  q: { fontSize: 16, fontWeight: '700', color: C.ink },
  label: { fontSize: 13, fontWeight: '600', color: C.ink2, marginBottom: 8 },
  input: {
    height: 48,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.bg,
    fontSize: 14,
    color: C.ink,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}),
  },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderRadius: R.md,
    borderWidth: 1.5,
    borderColor: C.line,
    backgroundColor: C.bg,
  },
  scale: {
    minWidth: 70,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: R.md,
    borderWidth: 1.5,
    borderColor: C.line,
    alignItems: 'center',
    backgroundColor: C.bg,
  },
  tag: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.bg3,
  },
});
