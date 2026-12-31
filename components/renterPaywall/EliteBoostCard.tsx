import { BOOST_EXPLAINER_PROFILE as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
/**
 * Elite "one free profile boost a month" card (paid renter plans). Shown on the Boost your profile page (web and app).
 * Elite: claim this month's free 24-hour boost (server: public.claim_my_elite_boost, which reuses the paid boost system
 * and can only succeed once per New York calendar month). Plus / Free: a short note that Elite includes it.
 * Renders nothing while the switch is OFF or for accounts the renter paywall does not apply to.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { requestRenterPaywall } from '../../utils/renterPaywallEvents';
import {
  getEliteBoost, claimEliteBoost, nextBoostLabel, EliteBoostError, NO_ELITE_BOOST, type EliteBoostState,
} from '../../services/renterEliteService';

import { palette } from '../../constants/tokens';
export type EliteBoostCardMode = 'teaser' | 'ready' | 'used' | 'loading';

export function eliteBoostCardMode(isElite: boolean, state: EliteBoostState | null): EliteBoostCardMode {
  if (!isElite) return 'teaser';
  if (!state) return 'loading';
  return state.claimedAt ? 'used' : 'ready';
}

export function EliteBoostCardView({
  mode, state, busy, message, onClaim, onSeePlans,
}: {
  mode: EliteBoostCardMode; state: EliteBoostState | null; busy?: boolean; message?: string | null;
  onClaim?: () => void; onSeePlans?: () => void;
}) {
  const until = state?.boostExpiresAt ? new Date(state.boostExpiresAt) : null;
  return (
    <View style={s.card} testID={'elite-boost-card-' + mode}>
      <View style={s.row}>
        <Feather name="trending-up" size={18} color="#111111" />
        <Text style={s.title}>{mode === 'teaser' ? 'Free monthly boost with Elite' : 'Your free Elite boost'}</Text>
      </View>
<Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8 }}>{LegalBoostExplainer}</Text>
      {mode === 'teaser' ? (
        <>
          <Text style={s.body}>Rhome Elite includes one free 24-hour profile boost every month.</Text>
          <Pressable style={[s.btn, s.btnGhost]} onPress={onSeePlans} accessibilityRole="button" testID="elite-boost-see-plans">
            <Text style={[s.btnText, { color: palette.amber }]}>See Elite</Text>
          </Pressable>
        </>
      ) : mode === 'loading' ? (
        <ActivityIndicator style={{ marginTop: 10 }} />
      ) : mode === 'ready' ? (
        <>
          <Text style={s.body}>This month's 24-hour boost is ready. It moves you up in other renters' decks, the same as a paid boost.</Text>
          <Pressable style={[s.btn, busy ? { opacity: 0.6 } : null]} disabled={busy} onPress={onClaim} accessibilityRole="button" testID="elite-boost-claim">
            <Text style={s.btnText}>{busy ? 'Starting…' : 'Use my free boost'}</Text>
          </Pressable>
        </>
      ) : (
        <>
          <Text style={s.body}>
            {until && until.getTime() > Date.now() ? 'Boost on until ' + until.toLocaleString() + '. ' : "You've used this month's free boost. "}
            {nextBoostLabel(state ?? NO_ELITE_BOOST) ?? ''}
          </Text>
        </>
      )}
      {message ? <Text style={s.msg}>{message}</Text> : null}
    </View>
  );
}

export function EliteBoostCard({ onClaimed }: { onClaimed?: () => void }) {
  if (!RENTER_PAYWALL_ENABLED) return null;
  return <EliteBoostCardOn onClaimed={onClaimed} />;
}

function EliteBoostCardOn({ onClaimed }: { onClaimed?: () => void }) {
  const ra = useRenterAccess();
  const isElite = ra.access.gated && ra.access.tier === 'elite';
  const [state, setState] = useState<EliteBoostState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => { if (isElite) setState(await getEliteBoost()); }, [isElite]);
  useEffect(() => { load(); }, [load]);

  if (ra.loading || !ra.access.gated) return null;

  const claim = async () => {
    if (busy) return;
    setBusy(true); setMessage(null);
    try {
      await claimEliteBoost();
      await load();
      onClaimed?.();
    } catch (e) {
      setMessage(e instanceof EliteBoostError ? e.message : 'Could not start your boost. Please try again.');
      await load();
    } finally { setBusy(false); }
  };

  return (
    <EliteBoostCardView
      mode={eliteBoostCardMode(isElite, state)}
      state={state}
      busy={busy}
      message={message}
      onClaim={claim}
      onSeePlans={() => requestRenterPaywall('monthly_boost')}
    />
  );
}

const s = StyleSheet.create({
  card: { marginTop: 18, padding: 18, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 2, borderColor: '#DDD6FE' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 16, fontWeight: '800', color: '#1F2937' },
  body: { marginTop: 6, fontSize: 14, color: '#4B5563', lineHeight: 20 },
  btn: { marginTop: 12, alignSelf: 'flex-start', paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10, backgroundColor: palette.amber },
  btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: palette.amber },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 14 },
  msg: { marginTop: 8, fontSize: 13, color: '#B42318' },
});
