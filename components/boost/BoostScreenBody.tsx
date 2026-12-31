import { PAID_BOOST_PACKS_NOTE } from '../../constants/boostVsSuperCopy';
/**
 * CTO-66: Boost screen content (spec 1.4–1.7, 2, 3, 6). Shared by web (/profile/boost) and the native Profile stack.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useProfileBoostStatus, useReferralsOverview } from '../../hooks/useProfileBoost';
import {
  formatBoostClock, formatEtDayTime, formatEtMonthDay, formatEtWeekdayDate, formatEtWeekdayDateTime,
} from '../../services/profileBoostGrantsService';
import { getCompletionData } from '../ProfileCompletionCard';
import { SELFIE_CHECK_ACTIVE } from '../../constants/verificationFlags';
import { BOOST_COPY } from '../../constants/boostDraftStrings';
import { BOOST_ACTION_PROFILE, BOOST_EXPLAINER_PROFILE, EXPLAINER_COLOR } from '../../constants/boostVsSuperCopy';
import { BoostedBadge } from './BoostKit';
import {
  Bar, BBtn, TrendUp, BoostTile, Card, Check, Pill, Ring, SectionHead, BODY, BODY_600, BODY_700, DISPLAY, T, useBoostLayout,
} from './BoostKit';
import { BoostConfirmSheet, BoostToast } from './BoostConfirmSheet';
import { BOOST_ROUTES, goTo } from './boostNav';
import { ReferralCelebration } from './ReferralCelebration';

type HeroState = 'active' | 'free' | 'earned' | 'ended' | 'used' | 'none';

function sourceLabel(source: string, friend: string | null): string {
  if (source === 'profile_complete') return BOOST_COPY.sourceProfile;
  if (source === 'id_verification') return BOOST_COPY.sourceId;
  if (source === 'referral_welcome') return BOOST_COPY.sourceWelcome;
  return BOOST_COPY.sourceFriend(friend);
}

export function BoostScreenBody({ scrollToStats }: { scrollToStats?: boolean }) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { desktop } = useBoostLayout();
  const { status, stats, loading, secondsLeft, activate, refresh } = useProfileBoostStatus();
  const { overview } = useReferralsOverview();
  const [confirm, setConfirm] = useState<null | 'free' | 'earned'>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const pct = useMemo(() => {
    try { return user ? Math.round(getCompletionData(user as any).percentage) : 0; } catch { return 0; }
  }, [user]);

  // Refresh when the countdown reaches zero so the "ended" state and finished stats load.
  useEffect(() => { if (status?.isBoosted && secondsLeft <= 0) void refresh(); }, [status?.isBoosted, secondsLeft, refresh]);

  if (loading && !status) return <ActivityIndicator color={T.coral} style={{ marginTop: 40 }} />;
  if (!status || !status.available) {
    return <Card style={{ marginTop: 16 }}><Text style={[BODY, { fontSize: 14, color: T.sub }]}>{BOOST_COPY.heroUnavailable}</Text></Card>;
  }

  const active = status.isBoosted && secondsLeft > 0;
  const endedRecently = !active && !!status.lastBoostEndedAt
    && Date.now() - new Date(status.lastBoostEndedAt).getTime() < 24 * 3600 * 1000
    && new Date(status.lastBoostEndedAt).getTime() <= Date.now();
  let hero: HeroState;
  if (active) hero = 'active';
  else if (status.weeklyAvailable) hero = 'free';
  else if (status.bankedEarned > 0) hero = 'earned';
  else if (endedRecently) hero = 'ended';
  else if (status.profileComplete) hero = 'none';
  else hero = 'used';

  const reset = formatEtWeekdayDateTime(status.weeklyResetsAt);
  const resetDay = formatEtWeekdayDate(status.weeklyResetsAt);
  const underHour = secondsLeft < 3600;
  const fraction = secondsLeft / 86400;

  const start = async () => {
    setBusy(true);
    const r = await activate(confirm === 'earned' ? 'earned' : undefined);
    setBusy(false);
    setConfirm(null);
    if (r.status === 'already_active') {
      setToast(BOOST_COPY.alreadyRunning);
      setTimeout(() => setToast(null), 3500);
    }
  };

  const kicker = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <BoostTile size={44} radius={12} icon={22} />
      <Text style={[DISPLAY, { fontSize: 18, lineHeight: 24, color: T.ink }]}>{BOOST_ACTION_PROFILE}</Text>
    </View>
  );
  const big = (t: string) => (
    <Text accessibilityRole="header" style={[DISPLAY, { fontSize: desktop ? 32 : 26, lineHeight: desktop ? 38 : 32, color: T.ink, letterSpacing: -0.5, marginTop: 12 }]}>{t}</Text>
  );
  const sub = (t: string) => <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 6 }]}>{t}</Text>;

  const heroCard = (
    <Card testID={`boost-hero-${hero}`} style={{ marginTop: 8 }}>
      {kicker}
      <Text testID="boost-explainer" style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 10 }]}>{BOOST_EXPLAINER_PROFILE}</Text>
      {hero === 'active' ? (
        <View style={{ flexDirection: 'row', marginTop: 12 }}><BoostedBadge msLeft={secondsLeft * 1000} /></View>
      ) : null}
      {hero === 'active' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 12 }}>
            <Ring fraction={fraction} size={desktop ? 128 : 112}>
              <TrendUp size={28} color={T.ink} />
            </Ring>
            <View style={{ flex: 1 }}>
              <Text style={[BODY_600, { fontSize: 14, color: T.sub }]}>{BOOST_COPY.heroActiveLabel}{underHour ? BOOST_COPY.heroUnderHour : ''}</Text>
              <Text
                accessibilityElementsHidden
                importantForAccessibility="no"
                style={[DISPLAY, { fontSize: desktop ? 40 : 34, lineHeight: desktop ? 46 : 40, color: T.ink, fontVariant: ['tabular-nums'] }]}
              >{formatBoostClock(secondsLeft)}</Text>
              <Text style={[BODY, { fontSize: 14, color: T.sub }]}>{BOOST_COPY.heroEnds(formatEtDayTime(status.expiresAt))}</Text>
            </View>
          </View>
          <View style={{ marginTop: 14 }}><Bar fraction={fraction} /></View>
          {sub(status.bankedEarned > 0 ? BOOST_COPY.heroActiveSaved(status.bankedEarned) : BOOST_COPY.heroActiveNote)}
        </>
      ) : hero === 'free' ? (
        <>
          {big(BOOST_COPY.heroFreeTitle)}
          {sub(BOOST_COPY.heroFreeSub)}
          <BBtn label={BOOST_ACTION_PROFILE} icon={<TrendUp size={18} />} onPress={() => setConfirm('free')} style={{ marginTop: 16 }} testID="boost-activate" />
        </>
      ) : hero === 'earned' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              {big(BOOST_COPY.heroEarnedTitle(status.bankedEarned))}
              {sub(BOOST_COPY.heroEarnedSub)}
            </View>
            <View style={{ flexDirection: 'row', marginTop: 12 }} accessibilityElementsHidden>
              {Array.from({ length: Math.min(3, status.bankedEarned) }).map((_, i) => (
                <View key={i} style={{ marginLeft: i ? -14 : 0, borderWidth: 2, borderColor: T.tint, borderRadius: 12 }}>
                  <BoostTile size={36} radius={10} icon={20} />
                </View>
              ))}
            </View>
          </View>
          <BBtn label={BOOST_ACTION_PROFILE} icon={<TrendUp size={18} />} onPress={() => setConfirm('earned')} style={{ marginTop: 16 }} testID="boost-use-earned" />
        </>
      ) : hero === 'ended' ? (
        <>
          {big(BOOST_COPY.heroEndedTitle)}
          {sub(BOOST_COPY.heroEndedSub(resetDay))}
        </>
      ) : hero === 'used' ? (
        <>
          {big(BOOST_COPY.heroUsedTitle)}
          {sub(BOOST_COPY.heroUsedSub(reset))}
          <BBtn label={BOOST_COPY.heroUsedBtn} kind="disabled" style={{ marginTop: 16 }} />
        </>
      ) : (
        <>
          {big(BOOST_COPY.heroNoneTitle)}
          {sub(BOOST_COPY.heroNoneSub(reset))}
          <BBtn label={BOOST_COPY.heroNoneBtn} kind="disabled" style={{ marginTop: 16 }} />
        </>
      )}
    </Card>
  );

  const earnedList = status.bankedList.length > 0 ? (
    <View testID="boost-earned-list">
      <SectionHead title={BOOST_COPY.earnedTitle} right={<Pill label={BOOST_COPY.earnedCount(status.bankedList.length)} />} />
      <Card style={{ paddingVertical: 4 }}>
        {status.bankedList.map((g, i) => (
          <View key={g.id} style={[row, i > 0 && divider]}>
            <View style={iconDone}><Check size={18} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[BODY_700, et]}>{sourceLabel(g.source, g.friendFirstName)}</Text>
              <Text style={[BODY, ed]}>{BOOST_COPY.earnedDate(formatEtMonthDay(g.grantedAt))}</Text>
            </View>
            <Pill label={BOOST_COPY.earnedReady} tone="coral" />
          </View>
        ))}
      </Card>
    </View>
  ) : null;

  // ── stats ──
  const hasWindow = !!stats?.available && stats.hasBoostWindow;
  const finished = !!stats?.finished && !active;
  const anyBefore = !!stats && (stats.viewsBeforeBoost > 0 || stats.likesBeforeBoost > 0);
  const metric = (label: string, during: number, before: number, mult: number | null) => {
    const showMult = finished && before > 0 && mult != null;
    const max = Math.max(during, before, 1);
    return (
      <View style={{ flex: 1, minWidth: 0 }} key={label}>
        <Text style={[BODY_600, { fontSize: 14, color: T.sub }]}>{label}</Text>
        <Text style={[DISPLAY, { fontSize: 28, lineHeight: 34, color: T.ink, marginTop: 2 }]}>{showMult ? `${mult!.toFixed(1)}×` : String(during)}</Text>
        <Text style={[BODY, { fontSize: 14, color: T.sub }]}>
          {showMult ? BOOST_COPY.statsVsBefore(during, before) : finished ? BOOST_COPY.statsBeforeZeroCount(before) : before > 0 ? BOOST_COPY.statsVsBeforeProgress(before) : BOOST_COPY.statsBeforeZeroCount(before)}
        </Text>
        {showMult ? <Text testID="boost-stats-caveat" style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 6, marginBottom: 12 }]}>{BOOST_COPY.statsCaveat}</Text> : null}
        {before > 0 || !finished ? (
          <View style={{ gap: 6, marginTop: showMult ? 0 : 10 }}>
            {[[BOOST_COPY.statsBefore, before, T.before], [BOOST_COPY.statsDuring, during, T.coral]].map(([l, v, c]) => (
              <View key={String(l)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[BODY, { fontSize: 14, color: T.sub, width: 52 }]}>{l as string}</Text>
                <View style={{ flex: 1 }}><Bar fraction={(v as number) / max} color={c as string} /></View>
                <Text style={[BODY_600, { fontSize: 14, color: T.ink, width: 32, textAlign: 'right' }]}>{v as number}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    );
  };
  const statsSection = (
    <View testID="boost-stats" nativeID={scrollToStats ? 'boost-stats' : undefined}>
      <SectionHead title={BOOST_COPY.statsTitle} />
      <Card>
        {!hasWindow || (stats!.viewsDuringBoost === 0 && stats!.likesDuringBoost === 0 && !anyBefore) ? (
          <>
            <Text style={[BODY_700, { fontSize: 16, color: T.ink }]}>{BOOST_COPY.statsEmptyTitle}</Text>
            <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 4 }]}>{BOOST_COPY.statsEmptyBody}</Text>
          </>
        ) : (
          <>
            <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub }]}>
              {finished ? (anyBefore ? BOOST_COPY.statsFinished : BOOST_COPY.statsDuringOnly) : BOOST_COPY.statsInProgress}
            </Text>
            <View style={{ flexDirection: desktop ? 'row' : 'column', gap: desktop ? 24 : 18, marginTop: 12 }}>
              {metric(BOOST_COPY.statsViews, stats!.viewsDuringBoost, stats!.viewsBeforeBoost, stats!.viewsMultiplier)}
              {metric(BOOST_COPY.statsLikes, stats!.likesDuringBoost, stats!.likesBeforeBoost, stats!.likesMultiplier)}
            </View>
            {finished && !anyBefore ? (
              <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 12 }]}>{BOOST_COPY.statsNoMultiplier}</Text>
            ) : null}
            {!finished ? (
              <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 12 }]}>{BOOST_COPY.statsInProgressNote}</Text>
            ) : null}
          </>
        )}
      </Card>
    </View>
  );

  // ── earn more ──
  const profileDone = status.profileComplete || pct >= 100 || (status.bankedBySource.profile_complete ?? 0) > 0
    || status.bankedList.some((g) => g.source === 'profile_complete');
  const idDone = (status.bankedBySource.id_verification ?? 0) > 0 || !!(user as any)?.identityVerified;
  const refEarned = status.referralBoostsEarned;
  const earnRow = (
    key: string, title: string, detail: string, trailing: React.ReactNode, onPress?: () => void, done?: boolean, progress?: number,
  ) => (
    <Pressable key={key} testID={`boost-earn-${key}`} onPress={onPress} disabled={!onPress} accessibilityRole={onPress ? 'button' : undefined} style={[row, key !== 'profile' && divider]}>
      <View style={done ? iconDone : icon}>{done ? <Check size={18} /> : key === 'invite' ? <Feather name="users" size={18} color={T.ink} /> : key === 'id' ? <Feather name="shield" size={18} color={T.ink} /> : <Feather name="user" size={18} color={T.ink} />}</View>
      <View style={{ flex: 1 }}>
        <Text style={[BODY_700, et]}>{title}</Text>
        <Text style={[BODY, ed]}>{detail}</Text>
        {progress != null ? <View style={{ marginTop: 8 }}><Bar fraction={progress / 100} height={6} /></View> : null}
      </View>
      {trailing}
    </Pressable>
  );
  const earn = (
    <View testID="boost-earn">
      <SectionHead title={BOOST_COPY.earnTitle} />
      <Card style={{ paddingTop: 4, paddingBottom: 0 }}>
        {earnRow('profile', BOOST_COPY.earnProfileTitle,
          profileDone ? BOOST_COPY.earnProfileDone : BOOST_COPY.earnProfileLine(pct),
          profileDone ? <Pill label={BOOST_COPY.earnEarned} icon={<Check size={14} />} /> : <Pill label={BOOST_COPY.earnFinish} tone="outline" />,
          profileDone ? undefined : () => goTo(navigation, BOOST_ROUTES.profileEdit), profileDone, profileDone ? undefined : pct)}
        {/* Legal ruling 7: the ID and selfie check row stays hidden until the check is live; when live it is +1, once. */}
        {SELFIE_CHECK_ACTIVE
          ? earnRow('id', BOOST_COPY.earnIdTitle, idDone ? BOOST_COPY.earnProfileDone : BOOST_COPY.earnIdLine,
            idDone ? <Pill label={BOOST_COPY.earnEarned} icon={<Check size={14} />} /> : <Pill label={BOOST_COPY.earnStart} tone="outline" />,
            idDone ? undefined : () => goTo(navigation, BOOST_ROUTES.verification), idDone)
          : null}
        {earnRow('invite', BOOST_COPY.earnInviteTitle, BOOST_COPY.earnInviteLine(refEarned),
          <Pill label={BOOST_COPY.earnInvite} tone="outline" />, () => goTo(navigation, BOOST_ROUTES.invite))}
        {/* Designer-approved placement: last line of Earn more boosts, directly under the last earn row,
            left-aligned with the row text (40px icon + 12px gap), 12px above, 24px below, no icon or box. */}
        <Text testID="boost-free-earned-note" style={[BODY, { fontSize: 14, lineHeight: 20, color: T.sub, marginLeft: 52, marginTop: 0, marginBottom: 20 }]}>
          {BOOST_COPY.freeEarnedNeverCost}
        </Text>
      </Card>
    </View>
  );

  const lateRow = overview?.available && overview.canEnterCodeLate ? (
    <Pressable testID="boost-late-row" accessibilityRole="button" onPress={() => goTo(navigation, BOOST_ROUTES.inviteCode)} style={{ marginTop: 16 }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={icon}><Feather name="gift" size={18} color={T.ink} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[BODY_700, et]}>{BOOST_COPY.lateRowTitle}</Text>
            <Text style={[BODY, ed]}>{BOOST_COPY.lateRowSub}</Text>
          </View>
          <Feather name="chevron-right" size={22} color={T.sub} />
        </View>
      </Card>
    </Pressable>
  ) : null;

  const paid = <LongerBoosts />;

  return (
    <View>
      {heroCard}
      {earnedList}
      {statsSection}
      {earn}
      {lateRow}
      {paid}
      <BoostConfirmSheet visible={!!confirm} earned={confirm === 'earned'} busy={busy} onStart={start} onCancel={() => setConfirm(null)} />
      <BoostToast message={toast} />
      <ReferralCelebration />
    </View>
  );
}

/** Spec 6 + Legal ruling 4: three disabled Coming-soon cards, no prices, nothing buyable. */
export function LongerBoosts() {
  const { narrow, desktop } = useBoostLayout();
  return (
    <View testID="boost-paid-coming-soon">
      <SectionHead title={BOOST_COPY.paidTitle} />
      <Card>
        {/* Spec 6: stacked full width on mobile web, iOS, Android and 320; three equal columns on desktop. */}
        <View style={{ flexDirection: desktop ? 'row' : 'column', gap: desktop ? 12 : 10 }}>
          {BOOST_COPY.paidDurations.map((d) => (
            <View
              key={d}
              accessible
              accessibilityState={{ disabled: true }}
              {...({ 'aria-disabled': true } as any)}
              style={{ flex: desktop ? 1 : undefined, backgroundColor: T.canvas, borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', borderRadius: 14, padding: narrow ? 12 : 14, gap: 8 }}
            >
              <View style={{ flexDirection: desktop ? 'column' : 'row', alignItems: desktop ? 'flex-start' : 'center', justifyContent: 'space-between', gap: desktop ? 10 : 8, flexWrap: 'wrap' }}>
                <Text style={[DISPLAY, { fontSize: narrow ? 26 : desktop ? 32 : 28, lineHeight: desktop ? 38 : 34, color: T.ink, letterSpacing: -0.5 }]}>{d}</Text>
                <View style={{ backgroundColor: T.track, borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', borderRadius: 999, paddingVertical: 2, paddingHorizontal: 10 }}>
                  <Text style={[BODY_700, { fontSize: 14, lineHeight: 20, color: T.ink2 }]}>{BOOST_COPY.paidTag}</Text>
                </View>
              </View>
              <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: T.ink2 }]}>{PAID_BOOST_PACKS_NOTE}</Text>
            </View>
          ))}
        </View>
      </Card>
    </View>
  );
}

const row = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, paddingVertical: 12, minHeight: 64 };
const divider = { borderTopWidth: 1, borderTopColor: T.line };
const icon = { width: 40, height: 40, borderRadius: 12, backgroundColor: T.canvas, alignItems: 'center' as const, justifyContent: 'center' as const };
const iconDone = { ...icon, backgroundColor: T.tint };
const et = { fontSize: 15, lineHeight: 20, color: T.ink };
const ed = { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 2 };
