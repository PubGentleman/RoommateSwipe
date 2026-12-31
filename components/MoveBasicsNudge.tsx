/**
 * Prompt for EXISTING renters who never gave a move-in date or a real budget (matching gaps item 1/2, Dec 15 2026).
 * Shown on Explore (web + phone) until both are answered. Dismiss hides it for 3 days. Behind MATCHING_GAPS_ENABLED.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../contexts/AuthContext';
import { fetchMyProfileRow } from '../lib/publicColumns';
import { moveBasicsMissing, type MoveBasicsMissing } from '../supabase/functions/_shared/matching/moveBasics';
import { MATCHING_GAPS_ENABLED } from '../constants/matchingGapsFlags';

import { palette } from '../constants/tokens';
const SNOOZE_MS = 3 * 24 * 3600_000;
const snoozeKey = (uid: string) => `rhome.moveBasicsNudge.snoozedAt.${uid}`;

export function moveBasicsNudgeCopy(missing: MoveBasicsMissing[]): string {
  if (missing.includes('moveIn') && missing.includes('budget')) return 'Add your move-in date and budget so hosts with the right place can find you.';
  if (missing.includes('moveIn')) return 'Add your move-in date so we can match you with places available on time.';
  return 'Set your monthly budget (or choose No limit) so we can match you with places you can afford.';
}

export default function MoveBasicsNudge({ onPress, colors, slim = false, slimHideBody = false }: {
  onPress: () => void;
  /** DES-66: 48px slim move-details bar on the redesigned Places page (spec 2.2). */
  slim?: boolean;
  /** Hide the helper text (spec: hidden below 1200). */
  slimHideBody?: boolean;
  colors?: { ink?: string; muted?: string; primary?: string; bg?: string; line?: string; onPrimary?: string };
}) {
  const { user } = useAuth();
  const [missing, setMissing] = useState<MoveBasicsMissing[]>([]);
  const c = { ink: '#111', muted: '#666', primary: palette.coral, bg: '#FFF7F5', line: '#FFD9D2', onPrimary: '#1A1A1A', ...colors };

  useEffect(() => {
    if (!MATCHING_GAPS_ENABLED || !user?.id || user.role !== 'renter') { setMissing([]); return; }
    let alive = true;
    (async () => {
      try {
        const at = Number(await AsyncStorage.getItem(snoozeKey(user.id)).catch(() => null));
        if (at && Date.now() - at < SNOOZE_MS) return;
        const { data } = await fetchMyProfileRow();
        if (alive && data) setMissing(moveBasicsMissing(data));
      } catch { /* the nudge is best effort */ }
    })();
    return () => { alive = false; };
  }, [user?.id, user?.role, (user?.profileData as any)?.moveInDate, user?.profileData?.budget]);

  const dismiss = useCallback(() => {
    setMissing([]);
    if (user?.id) AsyncStorage.setItem(snoozeKey(user.id), String(Date.now())).catch(() => null);
  }, [user?.id]);

  if (!missing.length) return null;
  return (
    <View testID="move-basics-nudge" style={[s.card, slim && s.slimCard, { backgroundColor: slim ? '#FFF1EF' : c.bg, borderColor: slim ? 'rgba(255,90,74,0.25)' : c.line }]}>
      <View style={slim ? { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 8 } : { flex: 1, minWidth: 200 }}>
        <Text style={[s.title, slim && s.slimTitle, { color: c.ink }]}>Finish your move details</Text>
        {slim && slimHideBody ? null : <Text style={[s.body, slim && s.slimBody, { color: slim ? '#4A4F55' : c.muted }]} numberOfLines={slim ? 1 : undefined}>{slim && missing.includes('moveIn') && missing.includes('budget') ? 'Add your move-in date and budget so hosts can find you.' : moveBasicsNudgeCopy(missing)}</Text>}
      </View>
      <View style={[s.actions, slim && { flexShrink: 0 }]}>
        <Pressable testID="move-basics-nudge-add" onPress={onPress} style={[s.btn, slim && s.slimBtn, { backgroundColor: c.primary }]} accessibilityRole="button">
          <Text style={[s.btnText, { color: c.onPrimary }, slim && { color: '#111111', fontWeight: '800' }]}>Add now</Text>
        </Pressable>
        <Pressable testID="move-basics-nudge-later" onPress={dismiss} style={s.later} accessibilityRole="button">
          <Text style={[s.laterText, { color: c.muted }]}>Later</Text>
        </Pressable>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 14, marginHorizontal: 16, marginVertical: 8 },
  title: { fontSize: 15, fontWeight: '700' },
  body: { fontSize: 13, lineHeight: 18, marginTop: 2 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  btn: { borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9 },
  btnText: { fontSize: 14, fontWeight: '700' },
  later: { paddingHorizontal: 8, paddingVertical: 9 },
  laterText: { fontSize: 13, fontWeight: '600' },
  slimCard: { height: 48, flexWrap: 'nowrap', borderRadius: 12, paddingVertical: 0, paddingHorizontal: 16, marginHorizontal: 20, marginTop: 12, marginBottom: 0 },
  slimTitle: { fontSize: 14, fontWeight: '800' },
  slimBody: { fontSize: 14, lineHeight: 20, marginTop: 0, flexShrink: 1 },
  slimBtn: { paddingVertical: 7 },
});
