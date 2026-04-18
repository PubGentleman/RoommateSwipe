import React, { useState } from 'react';
import { View, Text, ScrollView, TextInput, Pressable, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const SECTIONS = ['Photos', 'Basics', 'About me', 'Lifestyle', 'Roommate prefs', 'Interests'];

export default function WebProfileQuestionnaireScreen() {
  const navigation = useNavigation<any>();
  const [section, setSection] = useState(SECTIONS[0]);
  return (
    <WebPage>
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: C.bg }}>
      <View style={s.nav}>
        <H3>Edit profile</H3>
        <Sub>{Math.round((SECTIONS.indexOf(section) + 1) / SECTIONS.length * 100)}% complete</Sub>
        <View style={{ marginTop: 16, gap: 4 }}>
          {SECTIONS.map((sec) => (
            <Pressable key={sec} onPress={() => setSection(sec)} style={[s.navItem, section === sec && s.navItemActive]}>
              <Text style={[s.navText, section === sec && s.navTextActive]}>{sec}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 32, maxWidth: 720, width: '100%' }}>
        <H2>{section}</H2>
        <Sub>Update what people see on your profile</Sub>

        {section === 'Photos' ? <PhotosSection /> : null}
        {section === 'Basics' ? <BasicsSection /> : null}
        {section === 'About me' ? <AboutSection /> : null}
        {section === 'Lifestyle' ? <LifestyleSection /> : null}
        {section === 'Roommate prefs' ? <PrefsSection /> : null}
        {section === 'Interests' ? <InterestsSection /> : null}

        <View style={{ flexDirection: 'row', gap: 8, marginTop: 24 }}>
          <Button label="Save changes" onPress={() => { notify('Profile saved'); try { navigation.goBack(); } catch { /* no-op */ } }} />
          <Button label="Cancel" variant="outline" onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} />
        </View>
      </ScrollView>
    </View>
    </WebPage>
  );
}

const PHOTO_GRADS = ['#FF6B6B', '#4ECDC4', '#A855F7', '#3ECF8E', '#FFA500', '#5B7FFF'];

function PhotosSection() {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 16 }}>
      {PHOTO_GRADS.map((g, i) => (
        <View key={i} style={{ width: 140, aspectRatio: 1, borderRadius: 12, backgroundColor: g, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: '#fff', fontSize: 13, fontWeight: '700' }}>Photo {i + 1}</Text>
        </View>
      ))}
      <View style={{ width: 140, aspectRatio: 1, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: C.line, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 32, color: C.ink3 }}>+</Text>
      </View>
    </View>
  );
}

function BasicsSection() {
  return (
    <View style={{ marginTop: 16, gap: 14 }}>
      <Field label="First name" placeholder="Jane" />
      <Field label="Last name" placeholder="Doe" />
      <Field label="Age" placeholder="26" />
      <Field label="Occupation" placeholder="Designer" />
      <Field label="City" placeholder="Brooklyn, NY" />
    </View>
  );
}

function AboutSection() {
  return (
    <View style={{ marginTop: 16 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>Bio</Text>
      <TextInput multiline numberOfLines={6} placeholder="Tell roommates about yourself…" placeholderTextColor={C.ink4} style={[s.input, { height: 140, textAlignVertical: 'top', paddingTop: 12 }]} />
    </View>
  );
}

function LifestyleSection() {
  return (
    <View style={{ marginTop: 16, gap: 16 }}>
      {[
        { label: 'Cleanliness', val: 4 },
        { label: 'Social', val: 3 },
        { label: 'Sleep schedule', val: 'Early bird' },
        { label: 'Work from home', val: 'Hybrid' },
      ].map((it) => (
        <Card key={it.label}>
          <Text style={{ fontSize: 14, fontWeight: '600', color: C.ink2 }}>{it.label}</Text>
          <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 4 }}>{String(it.val)}</Text>
        </Card>
      ))}
    </View>
  );
}

function PrefsSection() {
  return (
    <View style={{ marginTop: 16, gap: 12 }}>
      {['Smoking', 'Pets', '420 friendly', 'Gender preferences', 'Age range', 'Budget range'].map((p) => (
        <View key={p} style={s.prefRow}><Text style={{ fontSize: 14, color: C.ink }}>{p}</Text><Text style={{ fontSize: 13, color: C.ink3 }}>Edit ›</Text></View>
      ))}
    </View>
  );
}

function InterestsSection() {
  const tags = ['Yoga', 'Running', 'Cooking', 'Coffee', 'Art', 'Music', 'Hiking', 'Travel', 'Reading', 'Gaming'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 16 }}>
      {tags.map((t, i) => <Badge key={t} variant={i < 4 ? 'primary' : 'neutral'}>{t}</Badge>)}
    </View>
  );
}

function Field({ label, placeholder }: { label: string; placeholder: string }) {
  return (
    <View>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput placeholder={placeholder} placeholderTextColor={C.ink4} style={s.input} />
    </View>
  );
}

const s = StyleSheet.create({
  nav: { width: 220, padding: 24, borderRightWidth: 1, borderRightColor: C.lineLight, backgroundColor: C.bg },
  navItem: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8 },
  navItemActive: { backgroundColor: C.primaryLight },
  navText: { fontSize: 14, color: C.ink2, fontWeight: '600' },
  navTextActive: { color: C.primaryDark },
  input: { height: 44, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  prefRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', padding: 14, borderRadius: 10, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
