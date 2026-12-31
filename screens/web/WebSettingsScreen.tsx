import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { useThemeContext } from '@/contexts/ThemeContext';
import { THEME_OPTIONS } from '@/contexts/themePreference';
import OfferGiftLine from '../../components/OfferGiftLine';
import { RoommateGenderSettingsToggle } from '../../components/RoommateGenderSettingsToggle';
import { PiLearningSettingsToggle } from '../../components/PiLearningSettingsToggle';
import { MatchingExtrasSettingsCard } from '../../components/MatchingExtrasSettingsCard';
import EmailSettingsSheet from '../../components/EmailSettingsSheet';
import { emailRowSubtitle, EMAIL_COPY, cooldownLeft } from '../../utils/emailSettings';
import { getAuthUser } from '../../lib/authUser';
import { ownNameParts } from '../../utils/displayName';
import { DELETION_COPY } from '../../constants/deletionCopy';
import { storeAccountDeletedNotice, finishAccountDeletion } from '../../utils/postDeleteNotice';
import { HOST_MATCH_ALERTS_PREF, showHostMatchAlertsPref } from '../../constants/matchingGapsFlags';
import { hostAlertsWanted } from '../../supabase/functions/_shared/matching/hostAlerts.ts';
import { hostPlanBadge } from '../../utils/sidebarStats';
import { OFFER_COPY } from '../../constants/offerLinksCopy';
import { planLabel as offerPlanLabel } from '../../utils/offerLinksFormat';
import { getMyInvitePreference, setMyInvitePreference } from '../../services/inviteToApplyService';
import {
  getMyMarketingPreferencesV2,
  setMyMarketingPreferences,
  setMyMarketingPush,
} from '../../services/marketingPrefsService';
import { getMyProfile } from '../../services/profileService';
import { setMyHostSetup } from '../../services/accountSetupService';
import { supabase } from '../../lib/supabase';
import { requestWebPasswordReset } from '../../utils/webPasswordReset';
import { forceLocalSignOut } from '../../utils/authSignOut';
import { resolveAppRole, isHostSide } from '../../utils/roleAccess';
import { confirmAction, notify, hasToastListeners } from './_actions';
import { WebPage } from './_shell';
import { HostShell } from './host/_shell';
import { B1, D3Button, D3Card, D3ErrorBanner, D3SkeletonCard, focusRingWeb } from '../../components/d3/batch1Tokens';
import { HostToRenterQuickSetupModal, hasRenterQuickProfile } from '../../components/roleSwitch/HostToRenterQuickSetupModal';
import { persistRoleSwitch } from '../../services/roleSwitchService';

export type SettingsSectionKey = 'account' | 'notifications' | 'privacy' | 'plan' | 'support';

type NotifKey = 'matches' | 'messages' | 'groupUpdates' | 'hostMatchAlerts';
const NOTIF_DEFAULTS = {
  matches: true,
  superLikes: true,
  messages: true,
  groupInvites: true,
  groupUpdates: true,
  propertyUpdates: true,
  boostReminders: true,
  systemAlerts: true,
};

const VALID_SECTIONS: SettingsSectionKey[] = ['account', 'notifications', 'privacy', 'plan', 'support'];

export function parseSettingsSection(searchOrParam?: string | null): SettingsSectionKey | null {
  if (!searchOrParam) return null;
  let val = searchOrParam.trim().toLowerCase();
  if (val.includes('?') || val.includes('section=')) {
    const q = val.startsWith('?') ? val.slice(1) : val;
    val = (new URLSearchParams(q).get('section') || '').trim().toLowerCase();
  }
  return (VALID_SECTIONS as string[]).includes(val) ? (val as SettingsSectionKey) : null;
}

/** Batch 1 spec: Light | Dark | System segmented control. Same saved-per-device preference as AppearancePicker. */
function AppearanceSegmented() {
  const { themePreference, setThemePreference } = useThemeContext();
  return (
    <View style={s.seg} accessibilityRole="radiogroup" accessibilityLabel="Appearance" testID="appearance-segmented">
      {THEME_OPTIONS.map((o) => {
        const on = themePreference === o.value;
        return (
          <Pressable
            key={o.value}
            onPress={() => setThemePreference(o.value)}
            testID={`appearance-${o.value}`}
            accessibilityRole="radio"
            accessibilityState={{ checked: on, selected: on }}
            accessibilityLabel={o.label}
            style={({ focused }: any) => [s.segItem, on && s.segItemActive, focused && focusRingWeb]}
          >
            <Text style={[s.segText, on && s.segTextActive]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function SettingsSwitch({
  label,
  checked,
  onToggle,
  disabled = false,
  testID,
}: {
  label: string;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable
      onPress={disabled ? undefined : onToggle}
      disabled={disabled}
      testID={testID}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked, disabled }}
      hitSlop={{ top: 10, bottom: 10, left: 4, right: 4 }}
      style={({ focused }: any) => [
        s.switchHit,
        disabled && { opacity: 0.55 },
        focused && focusRingWeb,
      ]}
    >
      <View style={[s.switchTrack, { backgroundColor: checked ? B1.switchOn : B1.switchOff }]}>
        <View style={[s.switchThumb, checked && s.switchThumbOn]} />
      </View>
    </Pressable>
  );
}

function SectionRow({
  title,
  subtitle,
  action,
  children,
  last = false,
}: {
  title: string;
  subtitle?: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
  last?: boolean;
}) {
  return (
    <View style={[s.row, !last && s.rowHairline]}>
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        {subtitle ? <Text style={s.rowSub}>{subtitle}</Text> : null}
        {children}
      </View>
      {action ? <View style={s.rowAction}>{action}</View> : null}
    </View>
  );
}

function TextLinkAction({ label, onPress, disabled, testID }: { label: string; onPress: () => void; disabled?: boolean; testID?: string }) {
  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      disabled={disabled}
      testID={testID}
      accessibilityRole="button"
      style={({ focused }: any) => [s.linkActionBtn, disabled && { opacity: 0.55 }, focused && focusRingWeb]}
    >
      <Text style={s.linkActionText}>{label}</Text>
    </Pressable>
  );
}

function ChevronRow({ title, subtitle, onPress, last = false, testID }: { title: string; subtitle?: string; onPress: () => void; last?: boolean; testID?: string }) {
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole="button"
      style={({ hovered, pressed, focused }: any) => [
        s.chevronRow,
        !last && s.rowHairline,
        hovered && { backgroundColor: B1.coralTint },
        pressed && { opacity: 0.85 },
        focused && focusRingWeb,
      ]}
    >
      <View style={s.rowText}>
        <Text style={s.rowTitle}>{title}</Text>
        {subtitle ? <Text style={s.rowSub}>{subtitle}</Text> : null}
      </View>
      <Feather name="chevron-right" size={18} color={B1.inkSecondary} />
    </Pressable>
  );
}

/**
 * The 6 shared D3 settings cards used identically on Screen 1 ("Profile & settings")
 * and Screen 2 ("/settings") across mobile web, desktop web, iOS, and Android.
 */
export function D3SettingsCards({
  isHost,
  onNavigate,
  onSectionLayout,
  loading = false,
  highlightedSection = null,
}: {
  isHost: boolean;
  onNavigate: (webKey: string, nativeKey?: string, params?: any) => void;
  onSectionLayout?: (section: SettingsSectionKey, y: number) => void;
  loading?: boolean;
  highlightedSection?: SettingsSectionKey | null;
}) {
  const {
    user,
    logout,
    updateUser,
    canSwitchMode,
    switchMode,
    softDeleteAccount,
  } = useAuth();
  const monetization = useMonetizationFlags();

  const [emailSheetOpen, setEmailSheetOpen] = useState(false);
  const [resendingConfirmation, setResendingConfirmation] = useState(false);
  const resendingRef = useRef(false);
  const lastConfirmationSent = useRef<number | null>(null);
  const [quickSetupOpen, setQuickSetupOpen] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [notifError, setNotifError] = useState<string | null>(null);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  const notifPrefs = { ...NOTIF_DEFAULTS, ...(user?.notificationPreferences || {}) };
  const showHostAlerts = showHostMatchAlertsPref(user as any);
  const notifOn = (k: NotifKey) => (k === 'hostMatchAlerts' ? hostAlertsWanted(notifPrefs as any) : !!notifPrefs[k]);

  const [mktEmail, setMktEmail] = useState<boolean>(false);
  const [mktPush, setMktPush] = useState<boolean>(false);
  const [invitePref, setInvitePref] = useState<{ available: boolean; allow: boolean }>({ available: false, allow: false });

  useEffect(() => {
    let alive = true;
    if (!user?.id) return;
    getMyMarketingPreferencesV2()
      .then((prefs) => {
        if (!alive || !prefs) return;
        setMktEmail(!!prefs.email_marketing);
        setMktPush(!!prefs.push_marketing);
      })
      .catch(() => {});
    if (!isHost) {
      getMyInvitePreference()
        .then((p) => { if (alive && p) setInvitePref(p); })
        .catch(() => {});
    }
    return () => { alive = false; };
  }, [user?.id, isHost]);

  const flashSaved = useCallback((msg = 'Saved') => {
    setSavedToast(msg);
    setTimeout(() => setSavedToast((prev) => (prev === msg ? null : prev)), 2400);
  }, []);

  const flipNotif = async (k: NotifKey) => {
    if (savingKey) return;
    setSavingKey(k);
    setNotifError(null);
    const next = { ...notifPrefs, [k]: !notifOn(k) };
    if (k === 'groupUpdates') next.groupInvites = next.groupUpdates;
    try {
      await updateUser({ notificationPreferences: next });
      flashSaved();
    } catch (e: any) {
      setNotifError(e?.message || 'Could not update notification preferences.');
    } finally {
      setSavingKey(null);
    }
  };

  const flipMarketingEmail = async () => {
    if (savingKey) return;
    const nextVal = !mktEmail;
    setSavingKey('mkt_email');
    setNotifError(null);
    try {
      const res = await setMyMarketingPreferences({ emailMarketing: nextVal });
      if (!res || (res as any).ok === false) throw new Error('Could not update email preferences.');
      setMktEmail(nextVal);
      flashSaved();
    } catch (e: any) {
      setNotifError(e?.message || 'Could not update email preferences.');
    } finally {
      setSavingKey(null);
    }
  };

  const flipMarketingPush = async () => {
    if (savingKey) return;
    const nextVal = !mktPush;
    setSavingKey('mkt_push');
    setNotifError(null);
    try {
      const res = await setMyMarketingPush(nextVal, 'settings');
      if (!res || (res as any).ok === false) throw new Error('Could not update push notification preferences.');
      setMktPush(nextVal);
      flashSaved();
    } catch (e: any) {
      setNotifError(e?.message || 'Could not update push notification preferences.');
    } finally {
      setSavingKey(null);
    }
  };

  const flipInvitePref = async () => {
    if (savingKey || !invitePref.available) return;
    const nextVal = !invitePref.allow;
    setSavingKey('invite_pref');
    setPrivacyError(null);
    try {
      await setMyInvitePreference(nextVal);
      setInvitePref((prev) => ({ ...prev, allow: nextVal }));
      flashSaved();
    } catch (e: any) {
      setPrivacyError(e?.message || 'Could not update host invite preference.');
    } finally {
      setSavingKey(null);
    }
  };

  const onChangePassword = async () => {
    if (!user?.email) { notify('No email on file'); return; }
    if (!(await confirmAction(`Send a password reset link to ${user.email}?`))) return;
    try {
      const redirectTo = Platform.OS === 'web' && typeof window !== 'undefined'
        ? `${window.location.origin}/auth/new-password`
        : undefined;
      const { error } = await requestWebPasswordReset(
        supabase.auth,
        user.email.trim().toLowerCase(),
        redirectTo ? { redirectTo } : undefined,
      );
      if (error) throw error;
      notify('Reset link sent — check your email');
    } catch (err: any) {
      notify(err?.message || 'Could not send reset link');
    }
  };

  const onSwitchToHost = async () => {
    if (!user) return;
    if (canSwitchMode && switchMode) {
      try { await switchMode('host'); } catch { /* no-op */ }
      onNavigate('WebHostDashboard', 'Dashboard');
      return;
    }
    if (!(await confirmAction('Switch to hosting? You can list rooms and find NYC renters. You can switch back anytime.'))) return;
    try {
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      await setMyHostSetup({ role: 'host', hostType: 'individual', lock: true });
      await AsyncStorage.setItem(`@rhome/active_mode:${user.id}`, 'host');
      await updateUser({
        role: 'host',
        hostType: 'individual',
        hostTypeLockedAt: new Date().toISOString(),
        hasCompletedHostOnboarding: true,
        activeMode: 'host',
        hostSubscription: { plan: 'free', status: 'active' },
      } as any);
      onNavigate('WebHostDashboard', 'Dashboard');
    } catch (e: any) {
      notify(e?.message || 'Could not switch to hosting');
    }
  };

  const onSwitchToRenter = async () => {
    if (!user?.id) return;
    try {
      const me = await getMyProfile(user.id);
      if (!hasRenterQuickProfile(me?.profile)) {
        setQuickSetupOpen(true);
        return;
      }
    } catch { /* fall through */ }
    if (switchMode) {
      try { await switchMode('renter'); } catch { /* no-op */ }
    }
    onNavigate('WebExplore', 'Discover');
  };

  const onSignOut = async () => {
    if (!(await confirmAction('Sign out of Rhome?', { title: 'Sign out', confirmText: 'Sign out' }))) return;
    try { await logout(); } catch { /* no-op */ }
  };

  const onLogoutAll = async () => {
    if (!(await confirmAction('Log out of all devices?'))) return;
    try {
      await forceLocalSignOut(supabase.auth, { remoteScope: 'global' });
    } catch { /* local session is cleared regardless */ }
    try { await logout(); } catch { /* no-op */ }
  };

  const onDeleteAccount = async () => {
    if (!(await confirmAction(DELETION_COPY.confirmMessage))) return;
    try {
      await softDeleteAccount();
      const notice = storeAccountDeletedNotice();
      notify(notice);
      finishAccountDeletion(() => { onNavigate('Login', 'Login', { deletedNotice: notice }); });
    } catch (e: any) {
      notify(e?.message || 'Could not delete account. Your account was not deleted.');
    }
  };

  if (loading) {
    return (
      <View style={{ gap: 16 }} testID="settings-cards-loading">
        <D3SkeletonCard height={220} />
        <D3SkeletonCard height={220} />
        <D3SkeletonCard height={220} />
        <D3SkeletonCard height={180} />
        <D3SkeletonCard height={200} />
        <D3SkeletonCard height={110} />
      </View>
    );
  }

  const own = ownNameParts(user);
  const fullName = [own.first, own.last].filter(Boolean).join(' ').trim() || 'Your Profile';
  const email = user?.email || '';
  const emailVerified = !!(user as any)?.emailVerified;
  const offerGiftPlan = (user as any)?.offerGiftPlan || (user as any)?.activeGiftPlan || null;
  const hostPlan = (user as any)?.hostSubscription?.plan;

  const resendConfirmation = async () => {
    if (resendingRef.current) return;
    const feedback = (message: string) => {
      if (Platform.OS === 'web' && hasToastListeners()) notify(message);
      else {
        flashSaved(message);
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(message);
      }
    };
    const left = cooldownLeft(lastConfirmationSent.current, Date.now());
    if (left > 0) { feedback(EMAIL_COPY.cooldown(left)); return; }
    resendingRef.current = true;
    setResendingConfirmation(true);
    try {
      const { data } = await getAuthUser();
      const address = data?.user?.email || email;
      if (!address) throw new Error('No email on this account');
      const { error } = await supabase.auth.resend({ type: 'signup', email: address });
      if (error) throw error;
      lastConfirmationSent.current = Date.now();
      feedback(EMAIL_COPY.resent(address));
    } catch (e: any) {
      feedback(e?.message || 'Could not send the verification email. Try again in a minute.');
    } finally {
      resendingRef.current = false;
      setResendingConfirmation(false);
    }
  };

  const bindLayout = (key: SettingsSectionKey) => (e: any) => {
    onSectionLayout?.(key, e?.nativeEvent?.layout?.y ?? 0);
  };

  return (
    <View style={s.stack} testID="d3-settings-cards">
      {savedToast ? (
        <View accessibilityLiveRegion="polite" style={s.savedToast} testID="settings-saved-toast">
          <Text style={s.savedToastText}>{savedToast}</Text>
        </View>
      ) : null}

      {/* 1. Account */}
      <View onLayout={bindLayout('account')} nativeID="section-account">
        <D3Card
          testID="settings-card-account"
          style={highlightedSection === 'account' ? s.highlightCard : undefined}
        >
          <Text style={s.cardTitle} accessibilityRole="header">Account</Text>
          <SectionRow
            title="Name"
            subtitle={fullName}
            action={<TextLinkAction label="Edit" onPress={() => onNavigate('WebProfileQuestionnaire', 'ProfileQuestionnaire')} testID="settings-edit-name" />}
          />
          <SectionRow
            title="Email"
            subtitle={emailRowSubtitle(email, emailVerified)}
            action={<TextLinkAction label="Manage" onPress={() => setEmailSheetOpen(true)} testID="settings-manage-email" />}
          >
            {email && !emailVerified ? (
              <Pressable
                onPress={() => { void resendConfirmation(); }}
                disabled={resendingConfirmation}
                accessibilityRole="link"
                accessibilityState={{ disabled: resendingConfirmation, busy: resendingConfirmation }}
                testID="settings-resend-confirmation"
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                style={({ focused }: any) => [{ alignSelf: 'flex-start', minHeight: 32, justifyContent: 'center' }, resendingConfirmation && { opacity: 0.55 }, focused && focusRingWeb]}
              >
                <Text style={{ fontSize: 14, lineHeight: 20, color: '#C62F28', fontFamily: B1.fontBody, textDecorationLine: 'underline' }}>Resend confirmation</Text>
              </Pressable>
            ) : null}
          </SectionRow>
          <EmailSettingsSheet
            visible={emailSheetOpen}
            onClose={() => setEmailSheetOpen(false)}
            fallbackEmail={email}
            colors={{ bg: B1.card, card: B1.canvas, ink: B1.ink, muted: B1.inkSecondary, line: B1.border, accent: B1.coral, good: B1.activePillText, bad: B1.link }}
          />
          <SectionRow
            title="Password"
            subtitle="Send a password reset link to your email"
            action={<TextLinkAction label="Change" onPress={() => { void onChangePassword(); }} testID="settings-change-password" />}
          />
          <SectionRow
            title="Optional ID check"
            subtitle="Identity only — not a background check"
            action={<D3Button label="Start" variant="outline" onPress={() => onNavigate('WebVerification', 'Verification')} testID="settings-id-check" style={s.compactBtn} />}
          />
          <SectionRow
            title={isHost ? 'Switch to renting' : 'Switch to hosting'}
            subtitle={isHost ? 'Browse NYC rooms, apartments, and roommates.' : 'List a room or apartment for NYC renters.'}
            action={
              <D3Button
                label="Switch"
                variant="outline"
                onPress={() => { void (isHost ? onSwitchToRenter() : onSwitchToHost()); }}
                testID="settings-switch-role"
                style={s.compactBtn}
              />
            }
            last
          />
        </D3Card>
      </View>

      {/* 2. Appearance & notifications */}
      <View onLayout={bindLayout('notifications')} nativeID="section-notifications">
        <D3Card
          testID="settings-card-notifications"
          style={highlightedSection === 'notifications' ? s.highlightCard : undefined}
        >
          <View style={s.cardTitleRow}>
            <Text style={s.cardTitle} accessibilityRole="header">Appearance &amp; notifications</Text>
            {savingKey && ['messages', 'hostMatchAlerts', 'mkt_email', 'mkt_push'].includes(savingKey) ? (
              <Text style={s.savingText} accessibilityLiveRegion="polite">Saving…</Text>
            ) : null}
          </View>
          {notifError ? <D3ErrorBanner message={notifError} onRetry={() => setNotifError(null)} /> : null}
          <View style={s.appearanceWrap}>
            <AppearanceSegmented />
          </View>
          <SectionRow
            title="New matches"
            action={
              <SettingsSwitch
                label="New matches"
                checked={notifOn('matches')}
                disabled={savingKey === 'matches'}
                onToggle={() => { void flipNotif('matches'); }}
                testID="toggle-new-matches"
              />
            }
          />
          <SectionRow
            title="Messages & inquiries"
            subtitle="Push and email for new replies"
            action={
              <SettingsSwitch
                label="Messages & inquiries"
                checked={notifOn('messages')}
                disabled={savingKey === 'messages'}
                onToggle={() => { void flipNotif('messages'); }}
                testID="toggle-messages-inquiries"
              />
            }
          />
          <SectionRow
            title="Group activity"
            action={
              <SettingsSwitch
                label="Group activity"
                checked={notifOn('groupUpdates')}
                disabled={savingKey === 'groupUpdates'}
                onToggle={() => { void flipNotif('groupUpdates'); }}
                testID="toggle-group-activity"
              />
            }
          />
          <SectionRow
            title="Rhome updates & offers (email)"
            subtitle="Opt in to product announcements by email"
            action={
              <SettingsSwitch
                label="Rhome updates & offers (email)"
                checked={mktEmail}
                disabled={savingKey === 'mkt_email'}
                onToggle={() => { void flipMarketingEmail(); }}
                testID="toggle-marketing-email"
              />
            }
          />
          <SectionRow
            title="Rhome updates as notifications"
            subtitle="Opt in to marketing push alerts"
            action={
              <SettingsSwitch
                label="Rhome updates as notifications"
                checked={mktPush}
                disabled={savingKey === 'mkt_push'}
                onToggle={() => { void flipMarketingPush(); }}
                testID="toggle-marketing-push"
              />
            }
            last={!showHostAlerts}
          />
          {showHostAlerts ? (
            <View testID="settings-host-match-alerts">
              <SectionRow
                title={HOST_MATCH_ALERTS_PREF.label}
                subtitle={HOST_MATCH_ALERTS_PREF.description}
                action={
                  <SettingsSwitch
                    label={HOST_MATCH_ALERTS_PREF.label}
                    checked={notifOn('hostMatchAlerts')}
                    disabled={savingKey === 'hostMatchAlerts'}
                    onToggle={() => { void flipNotif('hostMatchAlerts'); }}
                    testID="toggle-host-match-alerts"
                  />
                }
                last
              />
            </View>
          ) : null}
        </D3Card>
      </View>

      {/* 3. Privacy & blocking */}
      <View onLayout={bindLayout('privacy')} nativeID="section-privacy">
        <D3Card
          testID="settings-card-privacy"
          style={highlightedSection === 'privacy' ? s.highlightCard : undefined}
        >
          <Text style={s.cardTitle} accessibilityRole="header">Privacy &amp; blocking</Text>
          {privacyError ? <D3ErrorBanner message={privacyError} onRetry={() => setPrivacyError(null)} /> : null}
          <View style={s.embeddedControl}>
            <PiLearningSettingsToggle ink={B1.ink} muted={B1.inkSecondary} />
          </View>
          {!isHost ? (
            <View style={s.embeddedControl}>
              <RoommateGenderSettingsToggle />
            </View>
          ) : null}
          <View style={s.embeddedControl}>
            <MatchingExtrasSettingsCard />
          </View>
          {!isHost ? (
            <SectionRow
              title="Invites to apply from hosts"
              subtitle={invitePref.available
                ? 'Let hosts invite you to apply to their listings. You can decline any invite silently.'
                : 'Invite to apply is not switched on yet.'}
              action={
                <SettingsSwitch
                  label="Invites to apply from hosts"
                  checked={invitePref.available && invitePref.allow}
                  disabled={!invitePref.available || savingKey === 'invite_pref'}
                  onToggle={() => { void flipInvitePref(); }}
                />
              }
            />
          ) : null}
          <ChevronRow
            title="Privacy & security"
            subtitle="Blocked users, my reports, download my data"
            onPress={() => onNavigate('WebPrivacySecurity', 'PrivacySecurity')}
            testID="settings-privacy-security"
            last
          />
        </D3Card>
      </View>

      {/* 4. Plan & billing */}
      <View onLayout={bindLayout('plan')} nativeID="section-plan">
        <D3Card
          testID="settings-card-plan"
          style={highlightedSection === 'plan' ? s.highlightCard : undefined}
        >
          <View style={s.cardTitleRow}>
            <Text style={s.cardTitle} accessibilityRole="header">Plan &amp; billing</Text>
            <View style={s.activePill}>
              <Text style={s.activePillText}>Active</Text>
            </View>
          </View>
          <Text style={s.planHeadline}>
            {isHost ? `Host ${hostPlanBadge(hostPlan) || 'Free'}` : 'Renter Free'}
          </Text>
          <Text style={s.rowSub}>
            {isHost
              ? 'Free to start ($0). Starter $19.99, Pro $39.99, Business $79.99 are off during beta.'
              : 'Free to start for hosts and renters. Paid plans (Plus $14.99/mo, Elite $29.99/mo) are off during beta.'}
          </Text>
          {/* CTO-245 gift line: loads the account's real offer gifts (same component as before). */}
          <View testID="settings-gift-callout" style={s.giftWrap}>
            <OfferGiftLine audience={isHost ? 'host' : 'renter'} />
          </View>
          <View style={s.planActions}>
            <Pressable
              accessibilityRole="link"
              // Batch 8 is not merged here; use the current subscription management routes.
              onPress={() => onNavigate(isHost ? 'WebHostSubscription' : 'WebManageSubscription', isHost ? 'HostSubscription' : 'ManageSubscription')}
              testID="settings-manage-subscription"
              style={({ focused }: any) => [s.linkActionBtn, { justifyContent: 'center' }, focused && focusRingWeb]}
            >
              <Text style={s.linkActionText}>Manage subscription</Text>
            </Pressable>
            <D3Button
              label="Billing history"
              variant="outline"
              onPress={() => onNavigate('WebBillingHistory', 'BillingHistory')}
              testID="settings-billing-history"
            />
          </View>
          {monetization.paywallLive ? null : null}
        </D3Card>
      </View>

      {/* 5. Support & legal */}
      <View onLayout={bindLayout('support')} nativeID="section-support">
        <D3Card
          testID="settings-card-support"
          style={highlightedSection === 'support' ? s.highlightCard : undefined}
        >
          <Text style={s.cardTitle} accessibilityRole="header">Support &amp; legal</Text>
          <ChevronRow title="Help center" onPress={() => onNavigate('WebContact', 'SupportChat', { isSupportChat: true })} testID="settings-help" />
          <ChevronRow title="Report a bug" onPress={() => onNavigate('WebContact', 'SupportChat', { subject: 'Report a bug' })} testID="settings-report-bug" />
          <ChevronRow title="Terms of Service" onPress={() => onNavigate('WebTermsOfService', 'TermsOfService')} testID="settings-terms" />
          <ChevronRow title="Privacy Policy" onPress={() => onNavigate('WebPrivacyPolicy', 'PrivacyPolicy')} testID="settings-privacy-policy" />
          <ChevronRow title="Fair Housing notice" onPress={() => onNavigate('WebFairHousing', 'FairHousing', { section: 'fair-housing' })} testID="settings-fair-housing" />
          <ChevronRow title="About Rhome" onPress={() => onNavigate('WebAboutInApp', 'About')} testID="settings-about" last />
        </D3Card>
      </View>

      {/* 6. Account actions */}
      <D3Card testID="settings-card-actions" style={s.actionsCard}>
        <Text style={[s.cardTitle, { color: B1.link }]} accessibilityRole="header">Account actions</Text>
        <View style={s.actionButtons}>
          <D3Button label="Sign out" variant="outline" onPress={() => { void onSignOut(); }} testID="settings-sign-out" />
          <D3Button label="Log out of all devices" variant="outline" onPress={() => { void onLogoutAll(); }} testID="settings-logout-all" />
          <D3Button label="Delete account" variant="destructive" onPress={() => { void onDeleteAccount(); }} testID="settings-delete-account" />
        </View>
      </D3Card>

      <HostToRenterQuickSetupModal
        visible={quickSetupOpen}
        userId={user?.id}
        onClose={() => setQuickSetupOpen(false)}
        onCompleted={async () => {
          if (user?.id) await persistRoleSwitch(user.id, 'renter');
          setQuickSetupOpen(false);
          if (switchMode) {
            try { await switchMode('renter'); } catch { /* no-op */ }
          }
          onNavigate('WebExplore', 'Discover');
        }}
      />
    </View>
  );
}

/**
 * Screen 2 — Standalone Settings (/settings on web, Settings on native).
 * Shares the exact same 6 D3 cards as Screen 1 ("Profile & settings") and supports ?section= deep links.
 */
export default function WebSettingsScreen() {
  const isNarrow = useWindowDimensions().width < 768;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const isHost = isHostSide(resolveAppRole(user));
  const scrollRef = useRef<ScrollView>(null);
  const sectionY = useRef<Record<string, number>>({});

  const initialSection = parseSettingsSection(
    (route?.params as any)?.section
      || (Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.search : '')
  );
  const [highlighted, setHighlighted] = useState<SettingsSectionKey | null>(initialSection);

  const scrollToTarget = useCallback((sec: SettingsSectionKey) => {
    const y = sectionY.current[sec];
    if (typeof y === 'number') {
      scrollRef.current?.scrollTo({ y: Math.max(0, y - 16), animated: true });
    }
  }, []);

  useEffect(() => {
    if (!initialSection) return;
    const t = setTimeout(() => scrollToTarget(initialSection), 180);
    return () => clearTimeout(t);
  }, [initialSection, scrollToTarget]);

  const onNavigate = useCallback((webKey: string, nativeKey?: string, params?: any) => {
    const target = Platform.OS === 'web' ? webKey : (nativeKey || webKey);
    try { navigation.navigate(target as any, params); } catch { /* no-op */ }
  }, [navigation]);

  const onBackToProfile = () => {
    onNavigate('WebProfile', 'ProfileMain');
  };

  const content = (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, backgroundColor: B1.canvas }}
      contentContainerStyle={{ padding: isNarrow ? 16 : 32, maxWidth: 720, alignSelf: 'center', width: '100%' }}
      testID="standalone-settings-screen"
    >
      <Pressable
        onPress={onBackToProfile}
        accessibilityRole="link"
        testID="settings-back-profile"
        style={({ focused }: any) => [s.backLinkBtn, focused && focusRingWeb]}
      >
        <Text style={s.backLinkText}>← Profile &amp; settings</Text>
      </Pressable>
      <Text style={s.pageH1} accessibilityRole="header">Settings</Text>
      <D3SettingsCards
        isHost={isHost}
        onNavigate={onNavigate}
        highlightedSection={highlighted}
        onSectionLayout={(sec, y) => {
          sectionY.current[sec] = y;
          if (initialSection === sec) {
            scrollToTarget(sec);
          }
        }}
      />
    </ScrollView>
  );

  if (Platform.OS !== 'web') {
    return content;
  }

  const Shell: any = isHost ? HostShell : WebPage;
  const shellProps: any = isHost ? { activeKey: 'WebSettings', noPadding: true, bg: B1.canvas } : { bg: B1.canvas };
  return <Shell {...shellProps}>{content}</Shell>;
}

const s = StyleSheet.create({
  stack: { gap: 16 },
  backLinkBtn: {
    minHeight: 44,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginBottom: 4,
    borderRadius: 8,
  },
  backLinkText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  pageH1: {
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '800',
    color: B1.ink,
    letterSpacing: -0.4,
    marginBottom: 20,
    fontFamily: B1.fontHeading,
  },
  highlightCard: {
    borderColor: B1.coral,
    borderWidth: 1.5,
  },
  savedToast: {
    backgroundColor: B1.coralTint,
    borderWidth: 1,
    borderColor: B1.coralTintBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    alignSelf: 'flex-start',
  },
  savedToastText: {
    color: B1.ink,
    fontSize: 14,
    fontWeight: '600',
    fontFamily: B1.fontBody,
  },
  cardTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: B1.ink,
    marginBottom: 8,
    fontFamily: B1.fontHeading,
  },
  savingText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  rowHairline: {
    borderBottomWidth: 1,
    borderBottomColor: B1.hairline,
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  rowSub: {
    fontSize: 14,
    lineHeight: 20,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  rowAction: {
    flexShrink: 0,
    alignItems: 'flex-end',
  },
  linkActionBtn: {
    minHeight: 44,
    paddingHorizontal: 8,
    justifyContent: 'center',
    borderRadius: 8,
  },
  linkActionText: {
    fontSize: 14,
    fontWeight: '600',
    color: B1.link,
    fontFamily: B1.fontBody,
  },
  compactBtn: {
    minHeight: 40,
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chevronRow: {
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 10,
  },
  switchHit: {
    minWidth: 48,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  switchTrack: {
    width: 48,
    height: 28,
    borderRadius: 14,
    padding: 3,
    justifyContent: 'center',
  },
  switchThumb: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
  },
  switchThumbOn: {
    alignSelf: 'flex-end',
  },
  seg: { flexDirection: 'row', backgroundColor: B1.canvas, borderRadius: 12, padding: 4, gap: 4 },
  segItem: { flex: 1, minHeight: 44, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  segItemActive: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: B1.border },
  segText: { fontSize: 14, fontWeight: '600', color: B1.inkSecondary, fontFamily: B1.fontBody },
  segTextActive: { color: B1.ink, fontWeight: '700' },
  giftWrap: { marginTop: 8 },
  appearanceWrap: {
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: B1.hairline,
  },
  embeddedControl: {
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: B1.hairline,
  },
  activePill: {
    backgroundColor: B1.activePillBg,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  activePillText: {
    fontSize: 14,
    fontWeight: '700',
    color: B1.activePillText,
    fontFamily: B1.fontBody,
  },
  planHeadline: {
    fontSize: 16,
    fontWeight: '700',
    color: B1.ink,
    marginBottom: 4,
    fontFamily: B1.fontBody,
  },
  giftCallout: {
    marginTop: 12,
    backgroundColor: B1.coralTint,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: B1.coralTintBorder,
    padding: 14,
    gap: 2,
  },
  giftTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: B1.ink,
    fontFamily: B1.fontBody,
  },
  giftSub: {
    fontSize: 14,
    color: B1.inkSecondary,
    fontFamily: B1.fontBody,
  },
  planActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 14,
  },
  actionsCard: {
    borderColor: B1.destructiveBorder,
  },
  actionButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 4,
  },
});
