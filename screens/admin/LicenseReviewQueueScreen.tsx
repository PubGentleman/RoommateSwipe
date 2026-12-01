/**
 * Admin: manual license review queue (admin-license-review Edge Function). Each item links to the
 * state's own lookup so the reviewer checks the primary source; names are wiped on resolve (migration 0700).
 */
import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Linking, TextInput } from 'react-native';
import { useTheme } from '@/hooks/useTheme';
import type { ThemeColors } from '@/constants/theme';

export interface ReviewItem {
  id: string; state: string; license_type: string; license_number: string; legal_name?: string | null;
  sponsoring_brokerage?: string | null; representative_broker?: string | null; reason?: string | null;
  failed_checks: string[]; lookup_url?: string | null; created_at: string;
}

export function LicenseReviewQueueScreen({ items, onDecide }: { items: ReviewItem[]; onDecide: (id: string, decision: 'approve' | 'reject', note: string, expiresOn?: string) => Promise<void> }) {
  const { theme } = useTheme();
  const s = useMemo(() => makeStyles(theme), [theme]);
  const [done, setDone] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [expiry, setExpiry] = useState<Record<string, string>>({});
  const open = items.filter((i) => !done[i.id]);

  async function decide(i: ReviewItem, d: 'approve' | 'reject') {
    await onDecide(i.id, d, notes[i.id] ?? '', expiry[i.id] || undefined);
    setDone((x) => ({ ...x, [i.id]: d }));
  }

  return (
    <ScrollView style={s.root} contentContainerStyle={s.content}>
      <Text style={s.h1} accessibilityRole="header">License review ({open.length} open)</Text>
      <Text style={s.small}>Check each license on the state's own lookup before deciding. Approving records the expiry you see there.</Text>
      {open.length === 0 ? <Text style={s.body}>Nothing to review.</Text> : null}
      {open.map((i) => (
        <View key={i.id} style={s.card} testID={`review-${i.id}`}>
          <Text style={s.title}>{i.state} · {i.license_type.replace('_', ' ')} · {i.license_number}</Text>
          {i.legal_name ? <Text style={s.body}>Name on claim: {i.legal_name}</Text> : null}
          {i.sponsoring_brokerage ? <Text style={s.body}>Sponsor: {i.sponsoring_brokerage}</Text> : null}
          {i.representative_broker ? <Text style={s.body}>Representative broker: {i.representative_broker}</Text> : null}
          <Text style={s.small}>Why: {i.reason ?? 'manual state'}{i.failed_checks.length ? ` (did not match: ${i.failed_checks.join(', ')})` : ''}</Text>
          {i.lookup_url ? (
            <Pressable onPress={() => Linking.openURL(i.lookup_url!)} accessibilityRole="link" accessibilityLabel={`Open ${i.state} license lookup`} style={s.link}>
              <Text style={s.linkText}>Open {i.state} lookup</Text>
            </Pressable>
          ) : null}
          <TextInput accessibilityLabel="Expiry on state record (YYYY-MM-DD)" placeholder="Expiry on state record (YYYY-MM-DD)" placeholderTextColor={theme.textSecondary}
            value={expiry[i.id] ?? ''} onChangeText={(v) => setExpiry((x) => ({ ...x, [i.id]: v }))} style={s.input} />
          <TextInput accessibilityLabel="Reviewer note" placeholder="Note (no personal details)" placeholderTextColor={theme.textSecondary}
            value={notes[i.id] ?? ''} onChangeText={(v) => setNotes((x) => ({ ...x, [i.id]: v }))} style={s.input} />
          <View style={s.row}>
            <Pressable testID={`approve-${i.id}`} onPress={() => decide(i, 'approve')} accessibilityRole="button" accessibilityLabel="Approve license" style={[s.btn, s.approve]}><Text style={s.btnTextOn}>Approve</Text></Pressable>
            <Pressable testID={`reject-${i.id}`} onPress={() => decide(i, 'reject')} accessibilityRole="button" accessibilityLabel="Reject license" style={[s.btn, s.reject]}><Text style={s.btnText}>Reject</Text></Pressable>
          </View>
        </View>
      ))}
    </ScrollView>
  );
}

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  root: { flex: 1, backgroundColor: t.background },
  content: { padding: 20, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center' },
  h1: { color: t.text, fontSize: 22, fontWeight: '700' },
  title: { color: t.text, fontSize: 16, fontWeight: '700' },
  body: { color: t.text, fontSize: 15 },
  small: { color: t.textSecondary, fontSize: 14 },
  card: { backgroundColor: t.card, borderRadius: 12, borderWidth: 1, borderColor: t.border, padding: 14, gap: 8 },
  input: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: t.border, color: t.text, paddingHorizontal: 12, fontSize: 15 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: t.info, fontSize: 15, fontWeight: '600', textDecorationLine: 'underline' },
  row: { flexDirection: 'row', gap: 10 },
  btn: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  approve: { backgroundColor: t.primary },
  reject: { borderWidth: 1, borderColor: t.error },
  btnTextOn: { color: t.buttonText, fontSize: 15, fontWeight: '700' },
  btnText: { color: t.error, fontSize: 15, fontWeight: '700' },
});

export default LicenseReviewQueueScreen;
