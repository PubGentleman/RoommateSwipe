/**
 * Top-ups for agents and companies (flag topUps.enabled). Fixed-price bundles, paid up front,
 * with the expiry shown before purchase. Legal Addendum B §B6. Stripe test mode only in this build.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Linking, Platform, ActivityIndicator } from 'react-native';
import { a11yState } from '../../utils/a11y';
import { useTheme } from '@/hooks/useTheme';
import type { ThemeColors } from '@/constants/theme';
import {
  TOP_UP_BUNDLES, TOP_UP_TERMS_TEXT, bundleById, topUpExpiry, calendarMonthEnd, formatExpiry,
  activeTopUps, DAILY_ACTION_LIMITS, type TopUpPurchase, type TopUpBundle,
} from '../../supabase/functions/_shared/topUps.ts';

export interface TopUpScreenProps {
  userRole?: string | null;
  hostType?: string | null;
  purchases: TopUpPurchase[];
  billingPeriodEnd?: Date | null;
  now?: Date;
  enabled?: boolean;
  onPurchase?: (bundleId: string) => Promise<{ url?: string } | void>;
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export function TopUpScreen({ userRole, hostType, purchases, billingPeriodEnd, now = new Date(), enabled = true, onPurchase }: TopUpScreenProps) {
  const { theme } = useTheme();
  const s = React.useMemo(() => makeStyles(theme), [theme]);
  const [selected, setSelected] = useState<string | null>(null);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { setAccepted(false); }, [selected]);

  const eligible = (userRole ?? '') === 'host' && ['agent', 'company'].includes((hostType ?? '').toLowerCase());
  const periodEnd = billingPeriodEnd ?? calendarMonthEnd(now);
  const active = useMemo(() => activeTopUps(purchases, now), [purchases, now]);
  const sel = selected ? bundleById(selected) : undefined;

  if (!enabled) return null;
  if (!eligible) {
    return (
      <View style={s.page} testID="topup-not-eligible">
        <Text style={s.h1}>Top-ups</Text>
        <Text style={s.sub}>Top-ups are only for agent and company accounts. Renters never pay for top-ups.</Text>
      </View>
    );
  }

  const buy = async () => {
    if (!sel || !accepted || !onPurchase) return;
    setBusy(true); setMsg(null);
    try {
      const r = await onPurchase(sel.id);
      if (r && r.url) {
        if (Platform.OS === 'web') (globalThis as any).location?.assign?.(r.url); else await Linking.openURL(r.url);
      } else setMsg('Checkout opened in Stripe test mode.');
    } catch (e: any) { setMsg(e?.message ?? 'Could not start checkout'); }
    setBusy(false);
  };

  return (
    <ScrollView style={s.page} contentContainerStyle={{ padding: 20, maxWidth: 760, alignSelf: 'center', width: '100%' }} testID="topup-screen">
      <Text style={s.h1}>Top-ups</Text>
      <Text style={s.sub}>Reached a monthly limit? Add a fixed-price bundle for the rest of this billing month, or a 7-day access pass. Group requests are not sold as top-ups; upgrade your plan for more.</Text>

      <View style={s.card} testID="topup-balance">
        <Text style={s.h2}>Your active top-ups</Text>
        {active.length === 0 ? <Text style={s.muted}>None right now.</Text> : active.map((p) => {
          const b = bundleById(p.bundleId);
          return (
            <View key={p.id} style={s.row}>
              <Text style={s.rowLabel}>{b?.label ?? p.bundleId}</Text>
              <Text style={s.rowValue} testID={`topup-expiry-${p.id}`}>Expires {formatExpiry(new Date(p.expiresAt))}</Text>
            </View>
          );
        })}
        <Text style={[s.muted, { marginTop: 8 }]}>Daily limits always apply: {DAILY_ACTION_LIMITS.claims} group requests and {DAILY_ACTION_LIMITS.outreach} outreach messages per day.</Text>
      </View>

      <Text style={[s.h2, { marginTop: 16 }]}>Choose a bundle</Text>
      <View style={s.grid}>
        {TOP_UP_BUNDLES.map((b: TopUpBundle) => {
          const exp = topUpExpiry(b, now, periodEnd);
          const on = selected === b.id;
          return (
            <Pressable key={b.id} onPress={() => setSelected(b.id)} style={[s.bundle, on && s.bundleOn]} testID={`topup-bundle-${b.id}`}>
              <Text style={s.bundleLabel}>{b.label}</Text>
              <Text style={s.price}>{money(b.priceCents)}</Text>
              <Text style={s.muted}>{b.description}</Text>
              <Text style={s.expiry}>Expires {formatExpiry(exp)}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={s.card} testID="topup-terms">
        <Text style={s.h2}>Terms</Text>
        <Text style={s.terms}>{TOP_UP_TERMS_TEXT}</Text>
      </View>

      {sel ? (
        <View style={s.card} testID="topup-confirm">
          <Text style={s.h2}>Confirm</Text>
          <Text style={s.body}>{sel.label} — {money(sel.priceCents)}, charged once now.</Text>
          <Text style={[s.body, { fontWeight: '700' }]} testID="topup-confirm-expiry">Expires {formatExpiry(topUpExpiry(sel, now, periodEnd))}. Unused allowance does not roll over.</Text>
          <Pressable onPress={() => setAccepted(!accepted)} style={s.check} testID="topup-accept-terms" accessibilityRole="checkbox" {...a11yState({ checked: accepted })}>
            <View style={[s.box, accepted && s.boxOn]} />
            <Text style={s.body}>I've read the top-up terms, including the expiry date.</Text>
          </Pressable>
          <Pressable onPress={buy} disabled={!accepted || busy} style={[s.btn, (!accepted || busy) && { opacity: 0.4 }]} testID="topup-buy">
            {busy ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Pay {money(sel.priceCents)} (Stripe test mode)</Text>}
          </Pressable>
          {msg ? <Text style={s.muted} testID="topup-message">{msg}</Text> : null}
        </View>
      ) : null}
    </ScrollView>
  );
}

export default TopUpScreen;

const makeStyles = (t: ThemeColors) => StyleSheet.create({
  page: { flex: 1, backgroundColor: t.background },
  h1: { fontSize: 26, fontWeight: '800', color: t.text },
  h2: { fontSize: 16, fontWeight: '700', color: t.text, marginBottom: 6 },
  sub: { fontSize: 14, color: t.textSecondary, marginTop: 4, marginBottom: 12 },
  body: { fontSize: 14, color: t.text, marginTop: 4 },
  muted: { fontSize: 14, color: t.textFaint, marginTop: 4 },
  card: { backgroundColor: t.card, borderRadius: 12, padding: 14, marginTop: 12, borderWidth: 1, borderColor: t.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  rowLabel: { fontSize: 14, color: t.text, fontWeight: '600' },
  rowValue: { fontSize: 14, color: t.textSecondary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  bundle: { width: 230, backgroundColor: t.card, borderRadius: 12, padding: 12, borderWidth: 2, borderColor: t.border },
  bundleOn: { borderColor: t.primary },
  bundleLabel: { fontSize: 15, fontWeight: '700', color: t.text },
  price: { fontSize: 20, fontWeight: '800', color: t.primary, marginTop: 2 },
  expiry: { fontSize: 14, color: t.success, marginTop: 6, fontWeight: '600' },
  terms: { fontSize: 14, color: t.textSecondary, lineHeight: 18 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 10 },
  box: { width: 18, height: 18, borderRadius: 4, borderWidth: 2, borderColor: t.textFaint },
  boxOn: { backgroundColor: t.primary, borderColor: t.primary },
  btn: { backgroundColor: t.primary, minHeight: 44, justifyContent: 'center' as const, borderRadius: 10, padding: 12, alignItems: 'center', marginTop: 12 },
  btnText: { color: t.buttonText, fontWeight: '700' },
});
