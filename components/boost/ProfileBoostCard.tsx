/** CTO-66: Boost card in renter Profile (spec 1.2). Hosts never see it (callers render it for renters only). */
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useProfileBoostStatus } from '../../hooks/useProfileBoost';
import { formatBoostClock, formatEtDayTime } from '../../services/profileBoostGrantsService';
import { BOOST_COPY } from '../../constants/boostDraftStrings';
import { Bar, BBtn, Bolt, BoltTile, BODY, BODY_700, T, cardShadow } from './BoostKit';
import { BoostConfirmSheet, BoostToast } from './BoostConfirmSheet';
import { BOOST_ROUTES, goTo } from './boostNav';

export function ProfileBoostCard() {
  const navigation = useNavigation<any>();
  const { status, secondsLeft, activate } = useProfileBoostStatus();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  if (!status || !status.available || !status.eligible) return null;

  const openBoost = () => goTo(navigation, BOOST_ROUTES.boost);
  const active = status.isBoosted && secondsLeft > 0;
  const tint = active || status.weeklyAvailable;
  let title: string = BOOST_COPY.cardTitle;
  let line: string;
  if (active) {
    title = BOOST_COPY.cardActiveTitle;
    line = BOOST_COPY.cardActiveLine(formatBoostClock(secondsLeft), formatEtDayTime(status.expiresAt));
  } else if (status.weeklyAvailable) line = BOOST_COPY.cardFreeLine;
  else if (status.bankedEarned > 0) line = BOOST_COPY.cardEarnedLine(status.bankedEarned);
  else line = status.profileComplete ? BOOST_COPY.cardNoneLine : BOOST_COPY.cardUsedLine;

  const start = async () => {
    setBusy(true);
    const r = await activate();
    setBusy(false);
    setConfirm(false);
    if (r.status === 'already_active') {
      setToast(BOOST_COPY.alreadyRunning);
      setTimeout(() => setToast(null), 3500);
    }
  };
  const fraction = active ? secondsLeft / 86400 : 0;

  return (
    <View style={{ marginTop: 12 }}>
      <Pressable
        testID="profile-boost-card"
        onPress={openBoost}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${line}`}
        style={[{
          backgroundColor: tint ? T.tint : T.card, borderRadius: 16, padding: 16, borderWidth: 1,
          borderColor: tint ? T.tintLine : T.line,
        }, cardShadow]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <BoltTile />
          <View style={{ flex: 1 }}>
            <Text style={[BODY_700, { fontSize: 17, lineHeight: 22, color: T.ink }]}>{title}</Text>
            <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 2, fontVariant: ['tabular-nums'] }]}>{line}</Text>
          </View>
          {!active && !status.weeklyAvailable ? <Feather name="chevron-right" size={22} color={T.sub} /> : null}
        </View>
        {active ? <View style={{ marginTop: 12 }}><Bar fraction={fraction} /></View> : null}
        {active ? (
          <BBtn label={BOOST_COPY.cardSeeStats} kind="outline" onPress={openBoost} style={{ marginTop: 12 }} testID="profile-boost-stats" />
        ) : status.weeklyAvailable ? (
          <BBtn label={BOOST_COPY.cardActivate} icon={<Bolt size={18} />} onPress={() => setConfirm(true)} style={{ marginTop: 12 }} testID="profile-boost-activate" />
        ) : null}
      </Pressable>
      <BoostConfirmSheet visible={confirm} earned={false} busy={busy} onStart={start} onCancel={() => setConfirm(false)} />
      <BoostToast message={toast} />
    </View>
  );
}
