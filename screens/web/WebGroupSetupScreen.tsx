import React, { useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebGroupSetupScreen() {
  const [step, setStep] = useState(1);
  const navigation = useNavigation<any>();
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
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
            <Field label="Group name" placeholder="The Brooklyn Crew" />
            <Field label="Description" placeholder="A chill, clean group looking for a 3BR in Brooklyn" multiline />
          </>
        ) : null}
        {step === 2 ? (
          <>
            <H3>Where & when</H3>
            <Field label="City" placeholder="Brooklyn, NY" />
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <View style={{ flex: 1 }}><Field label="Min budget" placeholder="$2,800" /></View>
              <View style={{ flex: 1 }}><Field label="Max budget" placeholder="$3,400" /></View>
            </View>
            <Field label="Move-in date" placeholder="May 1, 2026" />
          </>
        ) : null}
        {step === 3 ? (
          <>
            <H3>Group size & vibe</H3>
            <Field label="Max members" placeholder="4" />
            <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginTop: 16, marginBottom: 8 }}>Group vibe</Text>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {['Quiet', 'Social', 'Creative', 'LGBTQ+', 'Pet-friendly', 'Foodie', 'Fitness'].map((t) => <Badge key={t} variant="neutral">{t}</Badge>)}
            </View>
          </>
        ) : null}
        {step === 4 ? (
          <>
            <H3>Review</H3>
            <View style={{ gap: 8, marginTop: 12 }}>
              <Row label="Name" value="The Brooklyn Crew" />
              <Row label="City" value="Brooklyn, NY" />
              <Row label="Budget" value="$2,800–$3,400" />
              <Row label="Move-in" value="May 1, 2026" />
              <Row label="Size" value="Up to 4 members" />
            </View>
          </>
        ) : null}
      </Card>

      <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
        {step > 1 ? <Button label="Back" variant="outline" onPress={() => setStep(step - 1)} /> : null}
        <View style={{ flex: 1 }} />
        {step < 4 ? <Button label="Continue" onPress={() => setStep(step + 1)} /> : <Button label="Create group" onPress={() => { notify('Group created'); try { navigation.navigate('WebMyGroup'); } catch { /* no-op */ } }} />}
      </View>
    </ScrollView>
    </WebPage>
  );
}

function Field({ label, placeholder, multiline }: { label: string; placeholder: string; multiline?: boolean }) {
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput placeholder={placeholder} placeholderTextColor={C.ink4} multiline={multiline} numberOfLines={multiline ? 4 : 1} style={[s.input, multiline && { height: 100, textAlignVertical: 'top', paddingTop: 12 }]} />
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
      <Text style={{ fontSize: 13, color: C.ink3 }}>{label}</Text>
      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{value}</Text>
    </View>
  );
}

const s = StyleSheet.create({
  input: { height: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
});
