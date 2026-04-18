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

function todayISODate() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

function combineDateTime(date: string, time: string): Date | null {
  if (!date || !time) return null;
  const dt = new Date(`${date}T${time}`);
  if (Number.isNaN(dt.getTime())) return null;
  return dt;
}

type WhenValidation = {
  startsAt: string | null;
  endsAt: string | null;
  error: string | null;
};

function validateWhen(date: string, startTime: string, endTime: string): WhenValidation {
  if (!date || !startTime) return { startsAt: null, endsAt: null, error: null };
  const start = combineDateTime(date, startTime);
  if (!start) return { startsAt: null, endsAt: null, error: 'Invalid start date or time' };
  if (start.getTime() < Date.now() - 60_000) {
    return { startsAt: null, endsAt: null, error: 'Start time must be in the future' };
  }
  let endsAt: string | null = null;
  if (endTime) {
    const end = combineDateTime(date, endTime);
    if (!end) return { startsAt: null, endsAt: null, error: 'Invalid end time' };
    if (end.getTime() <= start.getTime()) {
      return { startsAt: null, endsAt: null, error: 'End time must be after start time' };
    }
    endsAt = end.toISOString();
  }
  return { startsAt: start.toISOString(), endsAt, error: null };
}

export default function WebCreateEventScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [step, setStep] = React.useState(0);
  const [type, setType] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [date, setDate] = React.useState('');
  const [startTime, setStartTime] = React.useState('');
  const [endTime, setEndTime] = React.useState('');
  const [loc, setLoc] = React.useState('');

  const whenValidation = React.useMemo(() => validateWhen(date, startTime, endTime), [date, startTime, endTime]);
  const minDate = React.useMemo(() => todayISODate(), []);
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
    if (step === 2) return !!whenValidation.startsAt && loc.trim().length > 0;
    return true;
  };

  const submit = async () => {
    if (!user) { notify('Please sign in to create events'); return; }
    if (!type) { notify('Pick an event type'); return; }
    if (!title.trim()) { notify('Add a title'); return; }
    const { startsAt, endsAt, error } = whenValidation;
    if (!startsAt) { notify(error || 'Pick a date and start time'); return; }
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
        endsAt: endsAt || undefined,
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
              <Field label="Date">
                <NativeDateTimeInput type="date" value={date} min={minDate} onChange={setDate} />
              </Field>
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Field label="Start time">
                    <NativeDateTimeInput type="time" value={startTime} onChange={setStartTime} />
                  </Field>
                </View>
                <View style={{ flex: 1 }}>
                  <Field label="End time (optional)">
                    <NativeDateTimeInput type="time" value={endTime} onChange={setEndTime} />
                  </Field>
                </View>
              </View>
              {whenValidation.error ? (
                <Text style={{ color: '#c0392b', fontSize: 13, fontWeight: '600' }}>{whenValidation.error}</Text>
              ) : whenValidation.startsAt ? (
                <Sub style={{ fontSize: 12 }}>
                  Starts {new Date(whenValidation.startsAt).toLocaleString()}
                  {whenValidation.endsAt ? ` · Ends ${new Date(whenValidation.endsAt).toLocaleTimeString()}` : ''}
                </Sub>
              ) : (
                <Sub style={{ fontSize: 12 }}>Pick a date and start time. End time is optional.</Sub>
              )}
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

type NativeDateTimeInputProps = {
  type: 'date' | 'time';
  value: string;
  min?: string;
  onChange: (v: string) => void;
};

function NativeDateTimeInput({ type, value, min, onChange }: NativeDateTimeInputProps) {
  const props: React.InputHTMLAttributes<HTMLInputElement> = {
    type,
    value,
    min,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => onChange(e.target.value),
    style: {
      paddingLeft: 14,
      paddingRight: 14,
      paddingTop: 12,
      paddingBottom: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: C.line,
      backgroundColor: '#fff',
      fontSize: 14,
      color: C.ink,
      width: '100%',
      boxSizing: 'border-box',
      fontFamily: 'inherit',
      outline: 'none',
    },
  };
  return React.createElement<React.InputHTMLAttributes<HTMLInputElement>>('input', props);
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
