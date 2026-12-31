/** CTO-66: Boost card in renter Profile (spec 1.2). Hosts never see it (callers render it for renters only). */
import React, { useState } from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useProfileBoostStatus } from '../../hooks/useProfileBoost';
import { formatBoostClock, formatEtDayTime } from '../../services/profileBoostGrantsService';
import { BOOST_COPY } from '../../constants/boostDraftStrings';
import { BOOST_ACTION_PROFILE, BOOST_EXPLAINER_PROFILE, boostedPillFromMs, EXPLAINER_COLOR } from '../../constants/boostVsSuperCopy';
import { BoostedBadge } from './BoostKit';
import { Bar, BBtn, TrendUp, BoostTile, BODY, BODY_700, T, cardShadow } from './BoostKit';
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
  let title: string = BOOST_ACTION_PROFILE;
  let line: string;
  if (active) {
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

  return (
    <View style={{ marginTop: 12 }}>
      <Pressable
        testID="profile-boost-card"
        onPress={openBoost}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${line}`}
        style={[{
          backgroundColor: T.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: T.line,
        }, cardShadow]}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <BoostTile />
          <View style={{ flex: 1 }}>
            <Text style={[BODY_700, { fontSize: 17, lineHeight: 22, color: T.ink }]}>{title}</Text>
          </View>
          {!active && !status.weeklyAvailable ? <Feather name="chevron-right" size={22} color={T.sub} /> : null}
        </View>
        <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 12 }]}>{BOOST_EXPLAINER_PROFILE}</Text>
        {active ? (
          <>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <BoostedBadge msLeft={secondsLeft * 1000} />
            </View>
            <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 8 }]}>{BOOST_COPY.heroEnds(formatEtDayTime(status.expiresAt))}</Text>
          </>
        ) : (
          <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink, marginTop: 12 }]}>{line}</Text>
        )}
        {active ? (
          <BBtn label={BOOST_COPY.cardSeeStats} kind="outline" onPress={openBoost} style={{ marginTop: 12 }} testID="profile-boost-stats" />
        ) : status.weeklyAvailable ? (
          <>
            <BBtn label={BOOST_ACTION_PROFILE} icon={<TrendUp size={18} />} onPress={() => setConfirm(true)} style={{ marginTop: 12 }} testID="profile-boost-activate" />
            <BBtn label={BOOST_COPY.earnInviteTitle} kind="outline" onPress={() => goTo(navigation, BOOST_ROUTES.invite)} style={{ marginTop: 10 }} testID="profile-boost-invite" />
          </>
        ) : null}
      </Pressable>
      <BoostConfirmSheet visible={confirm} earned={false} busy={busy} onStart={start} onCancel={() => setConfirm(false)} />
      <BoostToast message={toast} />
    </View>
  );
}
