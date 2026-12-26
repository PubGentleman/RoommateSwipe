import React, { useRef, useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { createGroup, friendlyGroupCreateError, GroupData } from '../../services/groupService';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';
import { formatGroupBudget } from '../../utils/groupBudget';

const VIBES = ['Quiet', 'Social', 'Creative', 'Pet-friendly', 'Foodie', 'Fitness'];

const num = (s: string) => {
  const n = Number(String(s).replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
};

export default function WebGroupSetupScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState('');
  const [budgetMin, setBudgetMin] = useState('');
  const [budgetMax, setBudgetMax] = useState('');
  const [moveIn, setMoveIn] = useState('');
  const [maxMembers, setMaxMembers] = useState('4');
  const [vibes, setVibes] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const creatingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const toggleVibe = (v: string) => setVibes((cur) => (cur.includes(v) ? cur.filter((x) => x !== v) : [...cur, v]));

  const advance = async () => {
    setError(null);
    if (step === 1 && !name.trim()) { setError('Add a group name to continue'); return; }
    if (step === 2 && !city.trim()) { setError('Tell us which city you’re searching'); return; }
    if (step < 4) { setStep(step + 1); return; }
    if (!user) { notify('Please log in to create a group'); return; }
    if (creatingRef.current) return;
    creatingRef.current = true;
    setSaving(true);
    try {
      const payload: GroupData = {
        name: name.trim(),
        description: description.trim() || undefined,
        city: city.trim(),
        budget_min: budgetMin ? num(budgetMin) : undefined,
        budget_max: budgetMax ? num(budgetMax) : undefined,
        move_in_date: moveIn.trim() || undefined,
        max_members: maxMembers ? num(maxMembers) : 4,
        type: 'roommate' as any,
      };
      const created: any = await createGroup(user.id, payload);
      notify('Group created');
      if (created?.id) navigation.navigate('WebMyGroup' as any, { groupId: created.id, newlyCreated: true });
      else navigation.navigate('WebGroups' as any);
    } catch (e: any) {
      setError(friendlyGroupCreateError(e));
    } finally {
      creatingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <H2>Create a group</H2>
        <Sub>Step {step} of 4 · Build a group, then invite roommates</Sub>

        <View style={{ flexDirection: 'row', gap: 4, marginTop: 16, marginBottom: 20 }}>
          {[1, 2, 3, 4].map((n) => (
            <View key={n} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: n <= step ? C.primary : C.lineLight }} />
          ))}
        </View>

        <Card>
          {step === 1 ? (
            <>
              <H3>Group basics</H3>
              <Field label="Group name" value={name} onChangeText={setName} placeholder="The Brooklyn Crew" />
              <Field label="Description" value={description} onChangeText={setDescription} placeholder="A chill, clean group looking for a 3BR in Brooklyn" multiline />
            </>
          ) : null}
          {step === 2 ? (
            <>
              <H3>Where & when</H3>
              <Field label="City" value={city} onChangeText={setCity} placeholder="Brooklyn, NY" />
              <View style={{ flexDirection: 'row', gap: 12 }}>
                <View style={{ flex: 1 }}><Field label="Min budget" value={budgetMin} onChangeText={setBudgetMin} placeholder="2800" keyboardType="numeric" /></View>
                <View style={{ flex: 1 }}><Field label="Max budget" value={budgetMax} onChangeText={setBudgetMax} placeholder="3400" keyboardType="numeric" /></View>
              </View>
              <Field label="Move-in date (YYYY-MM-DD)" value={moveIn} onChangeText={setMoveIn} placeholder="2026-05-01" />
            </>
          ) : null}
          {step === 3 ? (
            <>
              <H3>Group size & vibe</H3>
              <Field label="Max members" value={maxMembers} onChangeText={setMaxMembers} placeholder="4" keyboardType="numeric" />
              <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginTop: 16, marginBottom: 8 }}>Group vibe</Text>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {VIBES.map((t) => {
                  const on = vibes.includes(t);
                  return (
                    <Pressable key={t} onPress={() => toggleVibe(t)}>
                      <Badge variant={on ? 'primary' : 'neutral'}>{t}</Badge>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
          {step === 4 ? (
            <>
              <H3>Review</H3>
              <View style={{ gap: 8, marginTop: 12 }}>
                <Row label="Name" value={name || '—'} />
                <Row label="City" value={city || '—'} />
                <Row label="Budget" value={budgetMin || budgetMax ? formatGroupBudget({ budget_min: num(budgetMin) || null, budget_max: num(budgetMax) || null }) : '—'} />
                <Row label="Move-in" value={formatFriendlyMoveInDate(moveIn) || 'Flexible'} />
                <Row label="Description" value={description.trim() || '—'} />
                <Row label="Size" value={`Up to ${num(maxMembers) || 4} members`} />
                <Row label="Vibe" value={vibes.join(', ') || '—'} />
              </View>
            </>
          ) : null}
          {error ? <Text style={{ color: C.error, marginTop: 12, fontSize: 13 }}>{error}</Text> : null}
        </Card>

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 24, alignItems: 'center' }}>
          {step > 1 ? <Button label="Back" variant="outline" onPress={() => setStep(step - 1)} /> : null}
          <View style={{ flex: 1 }} />
          {saving ? <ActivityIndicator color={C.primary} style={{ marginRight: 12 }} /> : null}
          <Button label={step < 4 ? 'Continue' : saving ? 'Creating…' : 'Create group'} onPress={advance} disabled={saving} />
        </View>
      </ScrollView>
    </WebPage>
  );
}

function Field({ label, value, onChangeText, placeholder, multiline, keyboardType }: any) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.ink4}
        multiline={multiline}
        keyboardType={keyboardType}
        numberOfLines={multiline ? 4 : 1}
        style={[s.input, multiline && { height: 100, textAlignVertical: 'top', paddingTop: 12 }]}
      />
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
      <Text style={{ fontSize: 13, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, flex: 1, textAlign: 'right' }}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  input: { height: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
});
