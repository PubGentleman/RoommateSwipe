/**
 * CTO-66: two-sided referral reward celebration (spec 5.7). Banked boosts only; nothing auto-starts.
 * "Seen" state is kept on the device per user, so each reward is celebrated once.
 */
import React, { useEffect, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { getMyProfileBoostStatus, getMyReferralsOverview } from '../../services/profileBoostGrantsService';
import { CELEBRATE_COPY } from '../../constants/boostDraftStrings';
import { BOOST_EXPLAINER_PROFILE, EXPLAINER_COLOR } from '../../constants/boostVsSuperCopy';
import { BBtn, BoostTile, BODY, DISPLAY, T } from './BoostKit';
import { BOOST_ROUTES, goTo } from './boostNav';

type Cele = { role: 'inviter' | 'friend'; name: string | null; key: string };

const CONFETTI = [
  { top: 18, left: 40, c: T.coral, r: '20deg' }, { top: 30, left: 250, c: T.ink, r: '-15deg' },
  { top: 70, left: 20, c: T.ink, r: '40deg' }, { top: 60, left: 290, c: T.coral, r: '10deg' },
  { top: 8, left: 150, c: T.coral, r: '-30deg' }, { top: 110, left: 300, c: T.ink, r: '25deg' },
];

export function ReferralCelebration({ toastOnly, onToast }: { toastOnly?: boolean; onToast?: (msg: string) => void }) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [cele, setCele] = useState<Cele | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (!user?.id) return;
      const [st, ov] = await Promise.all([getMyProfileBoostStatus(), getMyReferralsOverview()]);
      if (!st.available || !st.eligible) return;
      const storeKey = `rhome_boost_celebrated:${user.id}`;
      let seen: string[] = [];
      try { seen = JSON.parse((await AsyncStorage.getItem(storeKey)) || '[]'); } catch { seen = []; }
      const earnedFriends = ov.friends.filter((f) => f.status === 'boost_earned');
      const inviterNew = earnedFriends.find((f) => !seen.includes('inv:' + f.referralId));
      const welcome = st.bankedList.find((g) => g.source === 'referral_welcome');
      let next: Cele | null = null;
      if (welcome && !seen.includes('wel:' + welcome.id)) next = { role: 'friend', name: null, key: 'wel:' + welcome.id };
      else if (inviterNew) next = { role: 'inviter', name: inviterNew.firstName, key: 'inv:' + inviterNew.referralId };
      if (!next || !live) return;
      const all = [...seen, next.key, ...earnedFriends.map((f) => 'inv:' + f.referralId)];
      try { await AsyncStorage.setItem(storeKey, JSON.stringify(Array.from(new Set(all)))); } catch { /* ignore */ }
      if (toastOnly && next.role === 'inviter') onToast?.(CELEBRATE_COPY.inviterToast(next.name));
      setCele(next);
    })();
    return () => { live = false; };
  }, [user?.id]);

  if (!cele) return null;
  const title = cele.role === 'inviter' ? CELEBRATE_COPY.inviterTitle(cele.name) : CELEBRATE_COPY.friendTitle;
  const body = cele.role === 'inviter' ? CELEBRATE_COPY.inviterBody : CELEBRATE_COPY.friendBody;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setCele(null)}>
      <View style={s.scrim}>
        <View style={s.modal} accessibilityViewIsModal testID={`boost-celebrate-${cele.role}`}>
          {CONFETTI.map((p, i) => (
            <View key={i} pointerEvents="none" style={{ position: 'absolute', top: p.top, left: p.left, width: 8, height: 8, backgroundColor: p.c, transform: [{ rotate: p.r }] }} />
          ))}
          <BoostTile size={72} radius={12} icon={36} />
          <Text accessibilityRole="header" style={[DISPLAY, s.title]}>{title}</Text>
          <Text style={[BODY, s.body]}>{body}</Text>
          <Text testID="boost-celebrate-explainer" style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 8, textAlign: 'center' }]}>{BOOST_EXPLAINER_PROFILE}</Text>
          <View style={{ gap: 10, marginTop: 20, alignSelf: 'stretch' }}>
            <BBtn label={CELEBRATE_COPY.seeBoosts} onPress={() => { setCele(null); goTo(navigation, BOOST_ROUTES.boost); }} />
            <BBtn label={CELEBRATE_COPY.close} kind="outline" onPress={() => setCele(null)} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: T.scrim, alignItems: 'center', justifyContent: 'center', padding: 20 },
  modal: { width: 360, maxWidth: '100%', backgroundColor: T.card, borderRadius: 20, padding: 24, paddingTop: 32, alignItems: 'center', overflow: 'hidden' },
  title: { fontSize: 24, lineHeight: 30, color: T.ink, marginTop: 16, textAlign: 'center', letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 22, color: T.sub, marginTop: 8, textAlign: 'center' },
});
