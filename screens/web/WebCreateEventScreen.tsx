import React from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { createEvent, EVENT_TYPES } from '../../services/eventService';

const TYPES: { id: string; label: string; emoji: string; desc: string }[] = [
  { id: 'social_hangout', label: 'Social', emoji: '🌇', desc: 'Mixers, drinks, hangouts' },
  { id: 'roommate_meetup', label: 'Roommate Meetup', emoji: '💘', desc: 'Coffee chats, speed-match nights' },
  { id: 'apartment_viewing', label: 'Apartment Viewing', emoji: '🏘️', desc: 'Group property tours' },
  { id: 'open_house', label: 'Open House', emoji: '🔑', desc: 'Showings open to all' },
  { id: 'neighborhood_tour', label: 'Neighborhood Tour', emoji: '🗺️', desc: 'Explore an area together' },
  { id: 'move_in_help', label: 'Move-in Help', emoji: '📦', desc: 'Get a hand on moving day' },
  { id: 'community_event', label: 'Community', emoji: '🌟', desc: 'Workshops, classes, meetups' },
];

const STEPS = ['Type', 'Details', 'When & where', 'Settings'];

function parseWhen(input: string): { startsAt: string | null } {
  if (!input.trim()) return { startsAt: null };
  const ts = Date.parse(input);
  if (!Number.isNaN(ts)) return { startsAt: new Date(ts).toISOString() };
  return { startsAt: null };
}

export default function WebCreateEventScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [step, setStep] = React.useState(0);
  const [type, setType] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [when, setWhen] = React.useState('');
  const [loc, setLoc] = React.useState('');
  const [cap, setCap] = React.useState('30');
  const [pub, setPub] = React.useState(true);
  const [submitting, setSubmitting] = React.useState(false);

  // Make sure types we expose exist in the service registry.
  const validTypes = React.useMemo(() => TYPES.filter((t) => EVENT_TYPES.some((e) => e.key === t.id)), []);

  const next = () => setStep((n) => Math.min(n + 1, STEPS.length - 1));
  const back = () => setStep((n) => Math.max(n - 1, 0));

  const canContinue = () => {
    if (step === 0) return !!type;
    if (step === 1) return title.trim().length > 0;
    if (step === 2) return when.trim().length > 0 && loc.trim().length > 0;
    return true;
  };

  const submit = async () => {
    if (!user) { notify('Please sign in to create events'); return; }
    if (!type) { notify('Pick an event type'); return; }
    if (!title.trim()) { notify('Add a title'); return; }
    const { startsAt } = parseWhen(when);
    if (!startsAt) { notify('Use a date format like "2026-04-27 18:30" or "Apr 27, 2026 6:30 PM"'); return; }
    const capacity = parseInt(cap, 10);
    setSubmitting(true);
    try {
      const event = await createEvent(user.id, {
        title: title.trim(),
        description: desc.trim() || undefined,
        eventType: type,
        locationName: loc.trim() || undefined,
        locationAddress: loc.trim() || undefined,
        startsAt,
        maxAttendees: Number.isFinite(capacity) && capacity > 0 ? capacity : undefined,
        isPublic: pub,
      });
      notify('Event created');
      try { navigation.navigate('WebEventDetail' as any, { id: event.id }); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Failed to create event');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 760, alignSelf: 'center', width: '100%' }}>
        <Button label="←  Back to events" variant="ghost" size="sm" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} style={{ alignSelf: 'flex-start', marginBottom: 14 }} />
        <H2>Create event</H2>
        <Sub style={{ marginTop: 6 }}>Step {step + 1} of {STEPS.length} · {STEPS[step]}</Sub>

        <View style={s.stepRow}>
          {STEPS.map((label, i) => (
            <View key={label} style={{ flex: 1, alignItems: 'center' }}>
              <View style={[s.stepDot, i <= step ? { backgroundColor: C.primary } : { backgroundColor: C.bg3 }]}>
                <Text style={{ color: i <= step ? '#fff' : C.ink3, fontWeight: '800', fontSize: 13 }}>{i + 1}</Text>
              </View>
              <Text style={{ fontSize: 12, color: i <= step ? C.ink : C.ink3, marginTop: 6, fontWeight: '600' }}>{label}</Text>
            </View>
          ))}
        </View>

        <Card style={{ marginTop: 18 }}>
          {step === 0 && (
            <View style={{ gap: 10 }}>
              <H3>Pick a type</H3>
              {validTypes.map((t) => (
                <Pressable key={t.id} onPress={() => setType(t.id)} style={[s.typeRow, type === t.id && s.typeRowActive]}>
                  <Text style={{ fontSize: 28 }}>{t.emoji}</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: '700', color: C.ink }}>{t.label}</Text>
                    <Sub style={{ fontSize: 12 }}>{t.desc}</Sub>
                  </View>
                  <View style={[s.radio, type === t.id && { borderColor: C.primary, backgroundColor: C.primary }]} />
                </Pressable>
              ))}
            </View>
          )}

          {step === 1 && (
            <View style={{ gap: 14 }}>
              <H3>Event details</H3>
              <Field label="Title"><TextInput value={title} onChangeText={setTitle} placeholder="Williamsburg Rooftop Mixer" placeholderTextColor={C.ink4} style={s.input} /></Field>
              <Field label="Description">
                <TextInput value={desc} onChangeText={setDesc} multiline placeholder="Tell people what to expect…" placeholderTextColor={C.ink4} style={[s.input, { minHeight: 110, textAlignVertical: 'top' as any }]} />
              </Field>
            </View>
          )}

          {step === 2 && (
            <View style={{ gap: 14 }}>
              <H3>When & where</H3>
              <Field label="Date & time">
                <TextInput value={when} onChangeText={setWhen} placeholder="2026-04-27 18:30" placeholderTextColor={C.ink4} style={s.input} />
                <Sub style={{ fontSize: 12, marginTop: 6 }}>Tip: use ISO format (2026-04-27 18:30) or "Apr 27, 2026 6:30 PM".</Sub>
              </Field>
              <Field label="Location"><TextInput value={loc} onChangeText={setLoc} placeholder="132 N 8th St, Brooklyn, NY" placeholderTextColor={C.ink4} style={s.input} /></Field>
            </View>
          )}

          {step === 3 && (
            <View style={{ gap: 14 }}>
              <H3>Settings</H3>
              <Field label="Capacity"><TextInput value={cap} onChangeText={setCap} keyboardType="numeric" style={s.input} /></Field>
              <Pressable onPress={() => setPub((v) => !v)} style={s.toggleRow}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: C.ink }}>Public event</Text>
                  <Sub style={{ fontSize: 12 }}>Anyone on Rhome can discover it</Sub>
                </View>
                <View style={[s.switch, pub && s.switchOn]}>
                  <View style={[s.switchKnob, pub && s.switchKnobOn]} />
                </View>
              </Pressable>
            </View>
          )}
        </Card>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 18 }}>
          <Button label="Back" variant="outline" onPress={back} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {submitting ? <ActivityIndicator color={C.primary} /> : null}
            {step < STEPS.length - 1 ? (
              <Button label="Continue" onPress={() => { if (!canContinue()) { notify('Fill in required fields first'); return; } next(); }} />
            ) : (
              <Button label={submitting ? 'Publishing…' : 'Publish event'} onPress={submit} />
            )}
          </View>
        </View>
      </ScrollView>
    </WebPage>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6, letterSpacing: 0.4, textTransform: 'uppercase' }}>{label}</Text>
      {children}
    </View>
  );
}

const s = StyleSheet.create({
  stepRow: { flexDirection: 'row', marginTop: 22, marginBottom: 4 },
  stepDot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  typeRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  typeRowActive: { borderColor: C.primary, backgroundColor: C.primaryLight },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: C.line },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  toggleRow: { flexDirection: 'row', alignItems: 'center', padding: 14, borderRadius: R.md, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  switch: { width: 44, height: 26, borderRadius: 13, backgroundColor: C.bg3, padding: 2 },
  switchOn: { backgroundColor: C.primary },
  switchKnob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
  switchKnobOn: { transform: [{ translateX: 18 }] },
});
