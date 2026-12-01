import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, H2, H3, Sub, WebPage } from './_shell';
import { MarketingShell } from './marketing/_shell';
import { useAuth } from '../../contexts/AuthContext';

/** Shared layout for the draft legal pages (/privacy, /terms). Legal (Nov 30 2026). */
export const LEGAL_DRAFT_BANNER = 'Draft — pending attorney review';

export function LegalDraftPage({ title, intro, sections, otherLabel, otherRoute }: {
  title: string;
  intro: string;
  sections: { title: string; body: string | string[] }[];
  otherLabel: string;
  otherRoute: string;
}) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  // Signed-out visitors get the public marketing shell, signed-in users the app shell.
  const Shell: any = user ? WebPage : MarketingShell;
  return (
    <Shell>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 32, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        <View accessibilityRole="alert" style={{ padding: 12, borderRadius: 10, backgroundColor: '#FFF4E5', borderWidth: 1, borderColor: '#F5A623', marginBottom: 20 }}>
          <Text style={{ fontWeight: '800', color: '#8A5300' }}>{LEGAL_DRAFT_BANNER}</Text>
          <Text style={{ color: '#8A5300', marginTop: 4, fontSize: 13 }}>
            This is not the final version. Items marked TBD are still being confirmed.
          </Text>
        </View>
        <H2>{title}</H2>
        <Sub>{intro}</Sub>
        {sections.map((sec) => (
          <View key={sec.title} style={{ marginTop: 24 }}>
            <H3>{sec.title}</H3>
            {(Array.isArray(sec.body) ? sec.body : [sec.body]).map((b, i) => (
              <Text key={i} style={{ fontSize: 14, color: C.ink2, lineHeight: 22, marginTop: 8 }}>{b}</Text>
            ))}
          </View>
        ))}
        <Pressable onPress={() => { try { navigation.navigate(otherRoute as never); } catch { /* no-op */ } }} style={{ marginTop: 32 }} accessibilityRole="link">
          <Text style={{ color: C.primary, fontWeight: '700' }}>{otherLabel}</Text>
        </Pressable>
      </ScrollView>
    </Shell>
  );
}
