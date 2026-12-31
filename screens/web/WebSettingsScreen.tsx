import {
  BOOST_SUPER_NAV_COPY, BOOST_EXPLAINER_PROFILE, SUPER_EXPLAINER, EXPLAINER_COLOR,
  SUPER_STAR_COLOR, SUPER_BORDER_COLOR,
} from '../../constants/boostVsSuperCopy';
import { BoostedBadge, BoostTile, BODY, BODY_600, BODY_700, T as BT } from '../../components/boost/BoostKit';
import { useProfileBoostStatus } from '../../hooks/useProfileBoost';
import { getMySuperMessageBalance } from '../../services/superMessageService';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { BETA_MODE } from '../../constants/betaConfig';
import { Feather } from '@expo/vector-icons';
import OfferGiftLine from '../../components/OfferGiftLine';
import { OFFER_COPY } from '../../constants/offerLinksCopy';
import { planLabel as offerPlanLabel } from '../../utils/offerLinksFormat';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { a11yState } from '../../utils/a11y';
import React, { useState } from 'react';
import { hostPlanBadge } from '../../utils/sidebarStats';
import { MyVerificationCard } from '../../components/verification/VerificationStatusBadges';
import { PHONE_VERIFICATION_ACTIVE } from '../../constants/verificationFlags';
import { getMyInvitePreference, setMyInvitePreference } from '../../services/inviteToApplyService';
import { INVITE_NOT_LIVE_TEXT } from '../../utils/inviteToApply';
import { useMonetizationFlags, BETA_PAID_OFF_COPY } from '../../hooks/useMonetizationFlags';
import { View, Text, ScrollView, StyleSheet, Pressable, Platform, useWindowDimensions } from 'react-native';
import { AppearancePicker } from '../../components/AppearancePicker';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { resolveAppRole, isHostSide } from '../../utils/roleAccess';
import { RoommateGenderSettingsToggle } from '../../components/RoommateGenderSettingsToggle';
import { PiLearningSettingsToggle } from '../../components/PiLearningSettingsToggle';
import { SearchModeSwitcherPill } from '../../components/SearchModeSwitcherPill';
import { MatchingExtrasSettingsCard } from '../../components/MatchingExtrasSettingsCard';
import { SETTINGS_TOGGLE_COLORS } from '../../constants/settingsToggleColors';
import { HostShell } from './host/_shell';
import { notify, confirmAction } from './_actions';
import { supabase } from '../../lib/supabase';
import { requestWebPasswordReset } from '../../utils/webPasswordReset';
import { forceLocalSignOut } from '../../utils/authSignOut';
import EmailSettingsSheet from '../../components/EmailSettingsSheet';
import { emailRowSubtitle } from '../../utils/emailSettings';
import { ownNameParts } from '../../utils/displayName';
import { DELETION_COPY } from '../../constants/deletionCopy';
import { storeAccountDeletedNotice, finishAccountDeletion } from '../../utils/postDeleteNotice';
import { HOST_MATCH_ALERTS_PREF, showHostMatchAlertsPref } from '../../constants/matchingGapsFlags';
import { hostAlertsWanted } from '../../supabase/functions/_shared/matching/hostAlerts.ts';

// Profile audit (Wave 1): these toggles used to live only in this browser (localStorage) and nothing read them.
// Notifications now read/write the same server field as the phone (users.notification_preferences). The fake privacy toggles
// (show in search, online status, read receipts) are removed: nothing enforced them.
type NotifKey = 'matches' | 'messages' | 'groupUpdates' | 'hostMatchAlerts';
const NOTIF_ROWS: { key: NotifKey; title: string }[] = [
  { key: 'matches', title: 'New matches' },
  { key: 'messages', title: 'Messages' },
  { key: 'groupUpdates', title: 'Group activity' },
];
const NOTIF_DEFAULTS = { matches: true, superLikes: true, messages: true, groupInvites: true, groupUpdates: true, propertyUpdates: true, boostReminders: true, systemAlerts: true };

function Toggle({ on, onPress, label }: { on: boolean; onPress: () => void; label?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="switch" accessibilityLabel={label} {...a11yState({ checked: on })} hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }} style={s.toggleHit}>
      <View style={[s.toggle, { backgroundColor: on ? SETTINGS_TOGGLE_COLORS.trackOn : SETTINGS_TOGGLE_COLORS.trackOff }]}>
        <View style={[s.toggleKnob, on ? { right: 2 } : { left: 2 }]} />
      </View>
    </Pressable>
  );
}


/** Boost vs Super spec, surface 10: one accessible link row per feature, at least 44px tall. */
function BoostSuperSettingsRow({ kind, title, explainer, status, onPress, testID }: {
  kind: 'boost' | 'super'; title: string; explainer: string; status?: React.ReactNode; onPress: () => void; testID: string;
}) {
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={`${title}. ${explainer}`}
      style={{ backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', padding: 16, marginBottom: 12, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 12 }}
    >
      {kind === 'boost' ? (
        <BoostTile />
      ) : (
        <View aria-hidden style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: SUPER_BORDER_COLOR, alignItems: 'center', justifyContent: 'center' }}>
          <Feather name="star" size={22} color={SUPER_STAR_COLOR} />
        </View>
      )}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Text style={[BODY_700, { fontSize: 17, lineHeight: 22, color: BT.ink }]}>{title}</Text>
          {status}
        </View>
        <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 4 }]}>{explainer}</Text>
      </View>
      <Feather name="chevron-right" size={22} color={BT.sub} />
    </Pressable>
  );
}

function Row({ title, subtitle, action, last }: { title: string; subtitle?: string; action: React.ReactNode; last?: boolean }) {
  return (
    <View style={[s.row, last ? null : s.rowDivider]}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '600', color: C.ink, fontSize: 14 }}>{title}</Text>
        {subtitle ? <Sub style={{ marginTop: 4, fontSize: 14 }}>{subtitle}</Sub> : null}
      </View>
      <View style={s.rowAction}>{action}</View>
    </View>
  );
}

function LinkRow({ title, onPress, last }: { title: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable onPress={onPress} style={[s.row, last ? null : s.rowDivider]}>
      <Text style={{ flex: 1, fontWeight: '500', color: C.ink, fontSize: 14 }}>{title}</Text>
      <Text style={{ color: C.ink3, fontSize: 16 }}>→</Text>
    </Pressable>
  );
}

export default function WebSettingsScreen() {
  const isNarrow = useWindowDimensions().width < 768;
  const navigation = useNavigation<any>();
  const { user, logout, updateUser, canSwitchMode, switchMode, softDeleteAccount, cancelSubscriptionAtPeriodEnd } = useAuth();
  const monetization = useMonetizationFlags();
  const profileBoostLive = monetization.profileBoostLive;
  const boostStatus = useProfileBoostStatus();
  const [superBal, setSuperBal] = React.useState<Awaited<ReturnType<typeof getMySuperMessageBalance>>>(null);
  React.useEffect(() => { let alive = true; getMySuperMessageBalance().then((b) => { if (alive) setSuperBal(b); }).catch(() => {}); return () => { alive = false; }; }, [user?.id]);
  const boostActive = !!boostStatus.status?.isBoosted && boostStatus.secondsLeft > 0;
  const boostPill = boostActive ? <BoostedBadge msLeft={boostStatus.secondsLeft * 1000} /> : null;
  const superLeftLine = superBal
    ? (
      <Text testID="settings-super-left" style={[BODY_600, { fontSize: 14, color: BT.sub }]}>
        {BETA_MODE || !superBal.chargingEnabled || !(superBal.weeklyAllowance > 0)
          ? SUPER_MESSAGE_COPY.dailyLeftLine(superBal.dailyRemaining, superBal.dailyLimit)
          : `${superBal.weeklyRemaining} of ${superBal.weeklyAllowance} left this week`}
      </Text>
    )
    : null;
  const notifPrefs = { ...NOTIF_DEFAULTS, ...(user?.notificationPreferences || {}) };
  const [savingNotif, setSavingNotif] = React.useState<NotifKey | null>(null);
  // bugfix-batch-1222: host "Strong renter matches" switch, same rule and storage as the phone (Notification preferences).
  const showHostAlerts = showHostMatchAlertsPref(user as any);
  const notifOn = (k: NotifKey) => (k === 'hostMatchAlerts' ? hostAlertsWanted(notifPrefs as any) : !!notifPrefs[k]);
  const flipNotif = async (k: NotifKey) => {
    if (savingNotif) return;
    setSavingNotif(k);
    const next = { ...notifPrefs, [k]: !notifOn(k) };
    if (k === 'groupUpdates') next.groupInvites = next.groupUpdates;
    try {
      await updateUser({ notificationPreferences: next });
    } catch (e: any) {
      notify(e?.message || 'Could not save this setting.');
    } finally {
      setSavingNotif(null);
    }
  };
  const [invitePref, setInvitePref] = React.useState<{ available: boolean; allow: boolean }>({ available: false, allow: false });
  React.useEffect(() => {
    if (user?.role !== 'renter') return;
    getMyInvitePreference().then(setInvitePref).catch(() => undefined);
  }, [user?.role]);
  const flipInvitePref = async () => {
    if (!invitePref.available) { notify(INVITE_NOT_LIVE_TEXT); return; }
    const next = !invitePref.allow;
    setInvitePref({ available: true, allow: next });
    try { await setMyInvitePreference(next); } catch (e: any) {
      setInvitePref({ available: true, allow: !next });
      notify(e?.message || 'Could not save this setting.');
    }
  };
  const go = (k: string, p?: any) => { try { navigation.navigate(k as any, p); } catch { /* no-op */ } };

  const email = user?.email || '';
  const hostPaidPlan: string | null = (() => { const sub = (user as any)?.hostSubscription; const pl = sub?.plan; return pl && pl !== 'free' && !(pl === 'basic' && !sub?.stripeSubscriptionId && !sub?.stripe_subscription_id) ? String(pl) : null; })();
  const appRole = resolveAppRole(user as any);
  const [offerGiftPlan, setOfferGiftPlan] = useState<string | null>(null); // CTO-245
  const isHostMode = isHostSide(appRole);
  const hasHostPlan = !!(user as any)?.hostSubscription || (user as any)?.role === 'host' || !!(user as any)?.hostType;
  const hostPlanStatus: string = String((user as any)?.hostSubscription?.status || '');

  // Email row opens the same email flow as the phone (status, resend with cooldown, change via updateUser).
  const [emailSheetOpen, setEmailSheetOpen] = React.useState(false);
  const emailVerified = !!(user as any)?.emailVerified;
  const own = ownNameParts(user);
  const f = own.first || 'Your';
  const l = own.last || (own.first ? '' : 'Profile');
  const fullName = (l ? `${f} ${l}` : f).trim();

  // It used to log out only this browser. scope 'global' revokes every session (phone and web), then this browser signs out.
  const onLogoutAll = async () => {
    if (!(await confirmAction('Log out of all devices?'))) return;
    try {
      // qa17: best-effort global revoke (bounded) + guaranteed local wipe, even if the server call fails.
      await forceLocalSignOut(supabase.auth, { remoteScope: 'global' });
    } catch { /* local session is cleared regardless */ }
    try { await logout(); } catch { /* no-op */ }
  };
  const onDelete = async () => {
    if (!(await confirmAction(DELETION_COPY.confirmMessage))) return;
    try {
      await softDeleteAccount();
      const notice = storeAccountDeletedNotice();
      notify(notice);
      finishAccountDeletion(() => { navigation.navigate('Login' as any, { deletedNotice: notice }); });
    } catch (e: any) {
      notify(e?.message || 'Could not delete account. Your account was not deleted.');
    }
  };
  const onCancelPlan = async () => {
    if (!(await confirmAction('Cancel your subscription? It will remain active until the end of the billing period.'))) return;
    try {
      await cancelSubscriptionAtPeriodEnd();
      notify('Subscription will end on the next billing date');
    } catch (e: any) {
      notify(e?.message || 'Could not cancel subscription');
    }
  };

  const isRenter = !isHostMode;
  const onBecomeHost = async () => {
    if (!user) return;
    if (!(await confirmAction('Switch to Host mode? You can list rooms and find renters. You can switch back anytime.'))) return;
    try {
      const { setMyHostSetup } = await import('../../services/accountSetupService');
      await setMyHostSetup({ role: 'host', hostType: 'individual', lock: true });
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
      await updateUser({
        role: 'host',
        hostType: 'individual',
        hostTypeLockedAt: new Date().toISOString(),
        hasCompletedHostOnboarding: true,
        activeMode: 'host',
        hostSubscription: { plan: 'free', status: 'active' },
      } as any);
      try { navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not switch to host mode');
    }
  };
  const onSwitchToRenter = async () => {
    if (switchMode) {
      try { await switchMode('renter'); } catch { /* no-op */ }
    }
    try { navigation.navigate('WebExplore' as any); } catch { /* no-op */ }
  };
  const onSwitchToHost = async () => {
    if (switchMode) {
      try { await switchMode('host'); } catch { /* no-op */ }
    }
    try { navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ }
  };

  const isHost = isHostMode;
  const Shell: any = isHost ? HostShell : WebPage;
  const shellProps: any = isHost ? { activeKey: 'WebSettings', noPadding: true, bg: WAVE2_D3.canvas } : { bg: WAVE2_D3.canvas };

  return (
    <Shell {...shellProps}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: isNarrow ? 16 : 32, maxWidth: 880, alignSelf: 'center', width: '100%' }}>
        <H2 style={{ marginBottom: 24 }}>Settings</H2>

        {/* Account */}
        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 8 }}>Account</H3>
          <Row title="Name" subtitle={fullName} action={<Button label="Edit" variant="ghost" size="sm" onPress={() => go('WebProfileQuestionnaire')} />} />
          <Row title="Email" subtitle={emailRowSubtitle(email, emailVerified)} action={<Button label="Manage" variant="ghost" size="sm" onPress={() => setEmailSheetOpen(true)} />} />
          <EmailSettingsSheet visible={emailSheetOpen} onClose={() => setEmailSheetOpen(false)} fallbackEmail={email}
            colors={{ bg: C.bg, card: C.bg2, ink: C.ink, muted: C.ink3, line: C.line, accent: C.primary, good: '#166534', bad: C.error }} />
          {/* Phone check entry: hidden while the phone check is OFF (default), so it never leads to a dead end. */}
          {PHONE_VERIFICATION_ACTIVE ? (
          <Row title="Phone" subtitle="Verify your phone number" action={<Button label="Verify" variant="outline" size="sm" onPress={() => { try { (navigation as any).navigate('WebVerification'); } catch { /* no-op */ } }} />} />
          ) : null}
          <MyVerificationCard userId={user?.id} onPress={() => { try { (navigation as any).navigate('WebVerification'); } catch { /* no-op */ } }} />
          <Row
            title="Password"
            subtitle="We'll email you a secure reset link"
            action={
              <Button
                label="Change"
                variant="ghost"
                size="sm"
                onPress={async () => {
                  if (!user?.email) { notify('No email on file'); return; }
                  if (!(await confirmAction(`Send a password reset link to ${user.email}?`))) return;
                  try {
                    const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
                      ? `${window.location.origin}/auth/new-password`
                      : undefined;
                    const { error } = await requestWebPasswordReset(supabase.auth,
                      user.email.trim().toLowerCase(),
                      redirectTo ? { redirectTo } : undefined,
                    );
                    if (error) throw error;
                    notify('Reset link sent — check your email');
                  } catch (err: any) { notify(err?.message || 'Could not send reset link'); }
                }}
              />
            }
            last
          />
        </Card>

        {/* Mode */}
        {isRenter || canSwitchMode ? (
          <Card style={{ marginBottom: 18 }}>
            <H3 style={{ marginBottom: 8 }}>Mode</H3>
            {canSwitchMode ? (
              <Row
                title={isHost ? 'Switch to Renter' : 'Switch to Host'}
                subtitle={isHost ? 'Browse roommates and places as a renter' : 'Manage your listings and inquiries'}
                action={<Button label="Switch" variant="outline" size="sm" onPress={isHost ? onSwitchToRenter : onSwitchToHost} />}
                last
              />
            ) : isRenter ? (
              <Row
                title="Become a Host"
                subtitle="List a room and find great renters"
                action={<Button label="Become a Host" variant="primary" size="sm" onPress={onBecomeHost} />}
                last
              />
            ) : null}
          </Card>
        ) : null}

        {/* Boost vs Super spec (surface 10): separate Boosts and Super messages rows. Boosts: renters only, as before. */}
        {isRenter ? (
          <BoostSuperSettingsRow
            kind="boost"
            title={BOOST_SUPER_NAV_COPY.boostsRow}
            explainer={BOOST_EXPLAINER_PROFILE}
            status={boostPill}
            onPress={() => go('WebProfileBoost')}
            testID="settings-boosts-row"
          />
        ) : null}
        <BoostSuperSettingsRow
          kind="super"
          title={BOOST_SUPER_NAV_COPY.superRow}
          explainer={SUPER_EXPLAINER}
          status={superLeftLine}
          onPress={() => go('WebSuperMessages')}
          testID="settings-super-messages-row"
        />

        {/* Notifications */}
        <Card style={{ marginBottom: 18 }}>
          <AppearancePicker />
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 8 }}>Notifications</H3>
          {NOTIF_ROWS.map((r, i) => (
            <Row key={r.key} title={r.title} action={<Toggle label={r.title} on={!!notifPrefs[r.key]} onPress={() => flipNotif(r.key)} />} last={!showHostAlerts && i === NOTIF_ROWS.length - 1} />
          ))}
          {showHostAlerts ? (
            <View testID="settings-host-match-alerts">
              <Row title={HOST_MATCH_ALERTS_PREF.label} subtitle={HOST_MATCH_ALERTS_PREF.description} action={<Toggle label={HOST_MATCH_ALERTS_PREF.label} on={notifOn('hostMatchAlerts')} onPress={() => flipNotif('hostMatchAlerts')} />} last />
            </View>
          ) : null}
        </Card>

        {isRenter ? (
          <View style={{ marginBottom: 18 }}>
            <SearchModeSwitcherPill variant="card" d3 />
          </View>
        ) : null}

        {/* Privacy */}
        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 8 }}>Privacy</H3>
          {isRenter ? (
            <Row
              title="Invites to apply from hosts"
              subtitle={invitePref.available
                ? 'Let hosts on a paid plan invite you to apply to their listings. You can decline any invite silently.'
                : 'Invite to apply is not switched on yet.'}
              action={<Toggle label="Invites to apply from hosts" on={invitePref.available && invitePref.allow} onPress={flipInvitePref} />}
            />
          ) : null}
          <RoommateGenderSettingsToggle />
          <MatchingExtrasSettingsCard />
          <PiLearningSettingsToggle ink={C.ink} muted={C.ink3} />
          <LinkRow title="Privacy & Security settings" onPress={() => go('WebPrivacySecurity')} last />
        </Card>

        {/* Subscription (CTO-69): renters are free, so no renter plan, upsell or Cancel here. A host plan shows only if there is one. */}
        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Subscription</H3>
          <View style={s.planBox}>
            {!(isHostMode && (hostPaidPlan || hasHostPlan)) ? (
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>Renter</Text>
                  <Sub style={{ fontSize: 14, marginTop: 2 }}>Free. Searching, matching and messaging cost nothing.</Sub>
                </View>
                <Badge variant="success">{offerGiftPlan ? OFFER_COPY.currentPlanGift(offerPlanLabel(offerGiftPlan, 'short')) : 'Free'}</Badge>
              </View>
            ) : null}
            {hostPaidPlan || hasHostPlan ? (
              <View style={!(isHostMode && (hostPaidPlan || hasHostPlan)) ? { marginTop: 14, paddingTop: 14, borderTopWidth: 1, borderTopColor: C.line } : undefined}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ fontWeight: '700', color: C.ink, fontSize: 15 }}>Host plan: {hostPlanBadge((user as any)?.hostSubscription?.plan)}</Text>
                  <Badge variant={hostPlanStatus === 'active' ? 'success' : 'warning'}>{hostPlanStatus === 'active' ? 'Active' : hostPlanStatus === 'cancelling' ? 'Ends at period end' : hostPlanStatus || 'Inactive'}</Badge>
                </View>
                <View style={{ flexDirection: 'row', gap: 8, marginTop: 12 }}>
                  <Button label="Manage" variant="outline" size="sm" onPress={() => go('WebHostSubscription')} style={{ flex: 1 }} />
                  {hostPaidPlan && hostPlanStatus === 'active' ? (
                    <Button label="Cancel" variant="ghost" size="sm" onPress={onCancelPlan} style={{ flex: 1 }} />
                  ) : null}
                </View>
              </View>
            ) : null}
          </View>
          {/* CTO-245: gift line from offer links, inside the Subscription card. */}
          <OfferGiftLine audience={isHostMode ? 'host' : 'renter'} onGiftPlan={setOfferGiftPlan} />
        </Card>

        {/* Support */}
        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 8 }}>Support</H3>
          <LinkRow title="Help center" onPress={() => go('WebContact')} />
          <LinkRow title="Report a bug" onPress={() => go('WebContact', { subject: 'Report a Bug' })} />
          <LinkRow title="Terms of service" onPress={() => go('WebTermsOfService')} />
          <LinkRow title="Privacy policy" onPress={() => go('WebPrivacyPolicy')} />
          <LinkRow title="Fair Housing notice" onPress={() => go(Platform.OS === 'web' ? 'WebFairHousing' : 'FairHousing', { section: 'fair-housing' })} />
          <LinkRow title="About Rhome" onPress={() => go('WebAboutInApp')} last />
        </Card>

        {/* Danger zone */}
        <Card style={{ borderColor: C.error }}>
          <H3 style={{ color: C.error, marginBottom: 14 }}>Danger zone</H3>
          <View style={{ gap: 10 }}>
            <Button label="Log out of all devices (including this one)" variant="outline" full onPress={onLogoutAll} />
            <Button label="Delete account" variant="danger" full onPress={onDelete} />
          </View>
        </Card>

        <View style={{ height: 32 }} />
      </ScrollView>
    </Shell>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, minHeight: 44 },
  rowAction: { minHeight: 44, justifyContent: 'center', flexShrink: 0, maxWidth: '60%' },
  toggleHit: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  rowDivider: { borderBottomWidth: 1, borderBottomColor: C.lineLight },
  toggle: { width: 44, height: 24, borderRadius: 12, position: 'relative' as any },
  toggleKnob: { position: 'absolute' as any, top: 2, width: 20, height: 20, borderRadius: 10, backgroundColor: '#fff' },
  planBox: { padding: 16, backgroundColor: C.bg3, borderRadius: R.md },
});
