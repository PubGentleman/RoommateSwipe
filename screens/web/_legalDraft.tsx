import React from 'react';
import { View, Text, ScrollView, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, H2, H3, Sub, WebPage } from './_shell';
import { MarketingShell } from './marketing/_shell';
import { useAuth } from '../../contexts/AuthContext';

/**
 * Shared layout for the legal pages (/privacy, /terms, /data-deletion). Legal (Nov 30 2026); copy updated for Errol's review Dec 24 2026.
 * The loud orange draft/attorney-review banner was replaced with one subtle line. No attorney-review or approval claim is made.
 * Remove the line (LEGAL_REVIEW_NOTE = '') when Errol approves publishing.
 */
export const LEGAL_REVIEW_NOTE = 'Updated December 24, 2026. Prepared for review before publishing.';
export const LEGAL_LAST_UPDATED = 'Last updated: December 24, 2026';

export function LegalDraftPage({ title, intro, sections, otherLabel, otherRoute, extraLinks = [] }: {
  title: string;
  intro: string;
  sections: { title: string; body: string | string[] }[];
  otherLabel: string;
  otherRoute: string;
  extraLinks?: { label: string; route: string }[];
}) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const go = (route: string) => { try { navigation.navigate(route as never); } catch { /* no-op */ } };
  // Signed-out visitors get the public marketing shell, signed-in users the app shell.
  const Shell: any = user ? WebPage : MarketingShell;
  return (
    <Shell>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 32, maxWidth: 760, width: '100%', alignSelf: 'center' }}>
        {LEGAL_REVIEW_NOTE ? (
          <Text style={{ color: C.ink2, fontSize: 12, marginBottom: 16 }}>{LEGAL_REVIEW_NOTE}</Text>
        ) : null}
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
        <Pressable onPress={() => go(otherRoute)} style={{ marginTop: 32 }} accessibilityRole="link">
          <Text style={{ color: C.primary, fontWeight: '700' }}>{otherLabel}</Text>
        </Pressable>
        {extraLinks.map((l) => (
          <Pressable key={l.route} onPress={() => go(l.route)} style={{ marginTop: 12 }} accessibilityRole="link">
            <Text style={{ color: C.primary, fontWeight: '700' }}>{l.label}</Text>
          </Pressable>
        ))}
      </ScrollView>
    </Shell>
  );
}
