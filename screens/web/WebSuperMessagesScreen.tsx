/**
 * Settings › Super messages (Boost vs Super spec, surface 10). Separate from Boosts.
 * Shows the allowance left and the Super message packs. Packs are display-only during beta:
 * nothing here starts a purchase. Copy comes from constants/boostVsSuperCopy.ts and constants/superMessageCopy.ts.
 */
import React, { useCallback, useState } from 'react';
import { View, Text } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { BoostWebFrame } from './BoostWebFrame';
import { BODY, BODY_600, BODY_700, DISPLAY, T, k } from '../../components/boost/BoostKit';
import { getMySuperMessageBalance, type SuperMessageBalance } from '../../services/superMessageService';
import { SUPER_MESSAGE_PACKS } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import {
  BOOST_SUPER_NAV_COPY, SUPER_EXPLAINER, SUPER_STAR_COLOR, SUPER_BORDER_COLOR, SUPER_SENT_BG, EXPLAINER_COLOR,
} from '../../constants/boostVsSuperCopy';
import { BETA_MODE } from '../../constants/betaConfig';

export function SuperIconCircle({ size = 44, icon = 22 }: { size?: number; icon?: number }) {
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: SUPER_BORDER_COLOR, alignItems: 'center', justifyContent: 'center' }}
    >
      <Feather name="star" size={icon} color={SUPER_STAR_COLOR} />
    </View>
  );
}

export default function WebSuperMessagesScreen() {
  const [bal, setBal] = useState<SuperMessageBalance | null>(null);
  const [loaded, setLoaded] = useState(false);
  useFocusEffect(useCallback(() => {
    let alive = true;
    getMySuperMessageBalance().then((b) => { if (alive) { setBal(b); setLoaded(true); } }).catch(() => { if (alive) setLoaded(true); });
    return () => { alive = false; };
  }, []));

  const beta = BETA_MODE || (bal ? !bal.chargingEnabled : true);
  const leftLine = bal
    ? beta
      ? SUPER_MESSAGE_COPY.dailyLeftLine(bal.dailyRemaining, bal.dailyLimit)
      : bal.weeklyAllowance > 0
        ? `${bal.weeklyRemaining} of ${bal.weeklyAllowance} left this week`
        : SUPER_MESSAGE_COPY.dailyLeftLine(bal.dailyRemaining, bal.dailyLimit)
    : null;

  return (
    <BoostWebFrame title={BOOST_SUPER_NAV_COPY.superDestinationTitle} testID="super-messages-screen">
      <View style={[k.card, { marginTop: 8 }]} testID="super-messages-card">
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <SuperIconCircle />
          <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 20, lineHeight: 26, color: T.ink }]}>{BOOST_SUPER_NAV_COPY.superDestinationTitle}</Text>
        </View>
        <Text testID="super-explainer" style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 12 }]}>{SUPER_EXPLAINER}</Text>

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, gap: 12 }}>
          <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{beta ? 'Left today' : BOOST_SUPER_NAV_COPY.superLeftThisWeek}</Text>
          {leftLine ? <Text testID="super-messages-left" style={[BODY_600, { fontSize: 15, color: T.ink, fontVariant: ['tabular-nums'] }]}>{leftLine}</Text> : null}
        </View>
        {loaded && !bal ? (
          <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 6 }]}>Your Super message balance isn't available right now.</Text>
        ) : null}
        {beta ? (
          <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 6 }]}>{SUPER_MESSAGE_COPY.betaAllowance}</Text>
        ) : null}
        {bal && bal.packCredits > 0 ? (
          <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 6 }]}>{SUPER_MESSAGE_COPY.balanceLine(bal.totalRemaining, bal.weeklyRemaining, bal.packCredits)}</Text>
        ) : null}
        <View style={{ marginTop: 14, backgroundColor: SUPER_SENT_BG, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 14 }}>
          <Text style={[BODY_600, { fontSize: 14, lineHeight: 20, color: T.ink }]}>{SUPER_MESSAGE_COPY.betaLabel}</Text>
        </View>
      </View>

      <View style={[k.card, { marginTop: 16 }]} testID="super-message-packs">
        <Text accessibilityRole="header" style={[DISPLAY, { fontSize: 18, lineHeight: 24, color: T.ink }]}>{BOOST_SUPER_NAV_COPY.superPacksTitle}</Text>
        <View style={{ flexDirection: 'row', marginTop: 10 }}>
          <View style={{ backgroundColor: SUPER_SENT_BG, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
            <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink }]}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text>
          </View>
        </View>
        <View style={{ gap: 10, marginTop: 12 }}>
          {SUPER_MESSAGE_PACKS.map((p) => (
            <View
              key={p.id}
              accessible
              accessibilityState={{ disabled: true }}
              {...({ 'aria-disabled': true } as any)}
              testID={`super-pack-${p.id}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: T.line, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 48 }}
            >
              <Feather name="star" size={18} color={SUPER_STAR_COLOR} />
              <Text style={[BODY_600, { flex: 1, fontSize: 15, color: T.ink }]}>{p.title}</Text>
              <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{p.priceLabel}</Text>
            </View>
          ))}
        </View>
      </View>
    </BoostWebFrame>
  );
}
