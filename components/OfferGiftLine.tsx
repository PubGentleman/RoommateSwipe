/** CTO-245: Account > Plan gift line, inside the Subscription card (Designer 12-offer-links spec section 7). */
import React, { useEffect, useState } from 'react';
import { View, StyleSheet } from 'react-native';
import { OfferText as Text } from './offerLinks/OfferMotion';
import { Feather } from '../components/VectorIcons';
import { getMyOfferGifts, getMyEffectivePlan, MyOfferGift } from '../services/offerLinkService';
import { OFFER_COPY as T } from '../constants/offerLinksCopy';
import { durationText, planLabel, formatDate } from '../utils/offerLinksFormat';

export function giftLineText(gifts: MyOfferGift[], audience: 'renter' | 'host'): string | null {
  const mine = gifts.filter((g) => g.audience === audience);
  if (!mine.length) return null;
  const live = mine.filter((g) => !g.revoked_at);
  const now = Date.now();
  const active = live.filter((g) => !g.pending && g.ends_at && new Date(g.ends_at).getTime() > now)
    .sort((a, b) => new Date(b.ends_at!).getTime() - new Date(a.ends_at!).getTime())[0];
  if (active) return T.giftActive(planLabel(active.plan, 'short'), formatDate(active.ends_at, false));
  const pending = live.filter((g) => g.pending);
  if (pending.length) {
    // Sum pending gifts of the same plan (they chain).
    const top = pending[pending.length - 1];
    const same = pending.filter((g) => g.plan === top.plan && g.duration_unit === top.duration_unit);
    const total = same.reduce((a, g) => a + g.duration_value, 0);
    return T.giftPending(durationText(total, top.duration_unit), planLabel(top.plan, 'short'));
  }
  if (live.length === 0 && mine.some((g) => g.revoked_at)) return T.giftTurnedOff;
  return null;
}

export default function OfferGiftLine({ audience, onGiftPlan }: { audience: 'renter' | 'host'; onGiftPlan?: (plan: string | null) => void }) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getMyOfferGifts();
        if (cancelled || res?.status !== 'ok') return;
        setText(giftLineText(res.gifts || [], audience));
        if (onGiftPlan) {
          const eff = await getMyEffectivePlan().catch(() => null);
          const side = eff?.[audience];
          const launched = !!res.billing_launched_at;
          onGiftPlan(launched && side?.source === 'gift' ? side.plan : null);
        }
      } catch { /* gift line is optional */ }
    })();
    return () => { cancelled = true; };
  }, [audience]);
  if (!text) return null;
  return (
    <View style={st.line} accessible accessibilityLabel={`${T.giftPrefix} ${text}`} testID="offer-gift-line">
      <Feather name="gift" size={18} color="#111111" />
      <Text style={st.text}><Text style={{ fontWeight: '700' }}>{T.giftPrefix}</Text> {text}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: 'rgba(255,90,74,.35)', borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, marginTop: 10 },
  text: { flex: 1, fontSize: 15, lineHeight: 21, color: '#111111' },
});
