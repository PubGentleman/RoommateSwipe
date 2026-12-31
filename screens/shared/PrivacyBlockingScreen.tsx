import React, { useEffect, useState } from 'react';
import { View, Text, Platform, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { requestWebPasswordReset } from '../../utils/webPasswordReset';
import { updateProfile } from '../../services/profileService';
import { DELETION_COPY, deleteConfirmText } from '../../constants/deletionCopy';
import { getMySuperMessageBalance, setAcceptSuperMessages } from '../../services/superMessageService';
import { getBlockedUsers } from '../../services/moderationService';
import { getMyReports } from '../../services/moderationService';
import { storeAccountDeletedNotice, finishAccountDeletion } from '../../utils/postDeleteNotice';
import { notify, confirmAction } from '../web/_actions';
import {
  B8Page, B8Grid, B8Card, B8ToggleRow, B8LinkRow, B8Pill, B8Text, B8Divider, BODY,
} from '../../components/batch8/b8ui';

// Same local key as the Batch 4 Pi AI Preference Summary modal (AsyncStorage only, no new RPC).
const PI_SUMMARY_CHOICE_KEY = 'rhome_pi_summary_choice_v1';

/** S03 Privacy & blocking. Shared by web and native, renter and host. */
export default function PrivacyBlockingScreen() {
  const navigation = useNavigation<any>();
  const { user, softDeleteAccount } = useAuth() as any;
  const isWeb = Platform.OS === 'web';
  const go = (web: string, native: string) => { try { navigation.navigate((isWeb ? web : native) as any); } catch { /* no-op */ } };

  const [piAllow, setPiAllow] = useState(false);
  const [receiveSuper, setReceiveSuper] = useState(true);
  const [superBusy, setSuperBusy] = useState(false);
  const [blockedCount, setBlockedCount] = useState<number | null>(null);
  const [reportCount, setReportCount] = useState<number | null>(null);
  const [mfaOn, setMfaOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const show = (title: string, message: string) => {
    if (isWeb) notify(message);
    else Alert.alert(title, message);
  };
  const confirm = (title: string, message: string, destructive = false): Promise<boolean> => {
    if (isWeb) return confirmAction(message);
    return new Promise<boolean>((resolve) => Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: title, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { onDismiss: () => resolve(false) }));
  };

  useEffect(() => {
    AsyncStorage.getItem(PI_SUMMARY_CHOICE_KEY).then((v) => setPiAllow(v === 'allow')).catch(() => undefined);
    getMySuperMessageBalance().then((b) => { if (b) setReceiveSuper(!!b.acceptSuperMessages); }).catch(() => undefined);
    (supabase.auth as any).mfa?.listFactors?.().then((res: any) => {
      const all = res?.data?.all ?? [];
      setMfaOn(all.some((f: any) => f.status === 'verified'));
    }).catch(() => setMfaOn(null));
  }, []);
  useEffect(() => {
    if (!user?.id) return;
    getBlockedUsers(user.id).then((r: any) => setBlockedCount((r || []).length)).catch(() => setBlockedCount(null));
    getMyReports(user.id).then((r: any) => setReportCount((r || []).length)).catch(() => setReportCount(null));
  }, [user?.id]);

  const onPi = async (v: boolean) => {
    setPiAllow(v);
    try { await AsyncStorage.setItem(PI_SUMMARY_CHOICE_KEY, v ? 'allow' : 'deny'); } catch { setPiAllow(!v); }
  };
  const onSuper = async (v: boolean) => {
    setReceiveSuper(v);
    setSuperBusy(true);
    try { await setAcceptSuperMessages(v); notify(v ? 'You can now receive Super messages.' : "You won't receive new Super messages."); }
    catch (e: any) { setReceiveSuper(!v); show('Privacy & blocking', e?.message || 'Could not update Super message preference.'); }
    finally { setSuperBusy(false); }
  };

  const onChangePassword = async () => {
    if (user?.email && isWeb) {
      if (!(await confirmAction('Send a password reset link to ' + user.email + '?'))) return;
      const redirectTo = typeof window !== 'undefined' ? window.location.origin + '/auth/new-password' : undefined;
      requestWebPasswordReset(supabase.auth, user.email, redirectTo ? { redirectTo } : undefined).then(({ error }: any) => {
        if (error) show('Privacy & blocking', 'Error: ' + error.message); else go('WebResetEmailSent', 'ForgotPassword');
      });
    } else go('WebForgotPassword', 'ForgotPassword');
  };
  const onSignOutOthers = async () => {
    if (!(await confirm('Sign out other devices', 'Sign out of all other devices?'))) return;
    try {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      show('Privacy & blocking', error ? (error.message || 'Could not sign out other devices.') : 'Signed out of other sessions');
    } catch (e: any) { show('Privacy & blocking', e?.message || 'Could not sign out other devices.'); }
  };
  const onPause = async () => {
    if (!user) { show('Privacy & blocking', 'Please log in'); return; }
    if (!(await confirm('Pause account', 'Pause your account? Your profile will be hidden from search and matches until you reactivate.'))) return;
    setBusy(true);
    try { await updateProfile(user.id, { search_paused: true, search_paused_at: new Date().toISOString() } as any); show('Privacy & blocking', 'Account paused. You can reactivate from Settings any time.'); }
    catch (e: any) { show('Privacy & blocking', e?.message || 'Could not pause account'); }
    finally { setBusy(false); }
  };
  const onDelete = async () => {
    if (busy) return;
    const ok = isWeb
      ? await confirmAction(DELETION_COPY.confirmMessage)
      : await confirm('Delete account', deleteConfirmText(Platform.OS, 'modalBody'), true);
    if (!ok) return;
    setActionError(null);
    setBusy(true);
    try {
      await softDeleteAccount();
      const notice = storeAccountDeletedNotice();
      if (isWeb) notify(notice);
      finishAccountDeletion(() => { navigation.navigate('Login' as any, { deletedNotice: notice }); });
    } catch (e: any) {
      const msg = e?.message || 'Could not delete account. Your account was not deleted.';
      setActionError(msg);
    }
    finally { setBusy(false); }
  };

  return (
    <B8Page title="Privacy & blocking" testID="privacy-blocking">
      <B8Grid>
        <B8Card title="Privacy & blocking" testID="privacy-card">
          <B8ToggleRow title="Pi preference summary" sub="Allow Pi to summarize your roommate preferences" value={piAllow} onChange={onPi} testID="privacy-pi-summary-switch" />
          <B8ToggleRow title="Receive Super messages" sub="Let others attach a short note when they like you" value={receiveSuper} onChange={onSuper} disabled={superBusy} testID="privacy-super-optout-switch" />
          <B8LinkRow title={'Blocked users' + (blockedCount === null ? '' : ' (' + blockedCount + ')')} action="Manage" onPress={() => go('WebBlockedUsers', 'BlockedUsers')} testID="privacy-blocked-users" />
          <B8LinkRow title={'My reports' + (reportCount === null ? '' : ' (' + reportCount + ')')} action="View status" onPress={() => go('WebMyReports', 'MyReports')} testID="privacy-my-reports" last />
        </B8Card>
        <B8Card title="Account data & security" testID="privacy-security-card">
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, minHeight: 52, paddingVertical: 6 }}>
            <View style={{ flex: 1 }}>
              <Text style={[{ fontSize: 15, fontWeight: '600', color: '#111111' }, BODY]}>Two-factor authentication</Text>
              <Text style={[{ fontSize: 14, color: '#5F6368', marginTop: 2 }, BODY]}>Add an extra sign-in check to protect your account.</Text>
            </View>
            {mfaOn === null ? null : <B8Pill label={mfaOn ? 'On' : 'Off'} tone={mfaOn ? 'ok' : 'neutral'} testID="privacy-2fa-status" />}
          </View>
          <B8Divider />
          <B8LinkRow title="Download my data" sub="Export your profile, messages, and saved items" action="Request" onPress={() => go('WebDownloadData', 'DownloadData')} testID="privacy-download-data" />
          <B8LinkRow title="Change password" sub="Email reset link" onPress={onChangePassword} testID="privacy-change-password" />
          <B8LinkRow title="Sign out of other devices" sub="Keeps this device signed in" onPress={onSignOutOthers} testID="privacy-signout-others" />
          <B8LinkRow title="Privacy policy" onPress={() => go('WebPrivacyPolicy', 'PrivacyPolicy')} testID="privacy-policy" last />
        </B8Card>
      </B8Grid>
      <B8Card title="Account controls" testID="privacy-account-controls">
        <B8LinkRow title="Pause my account" sub="Hide your profile temporarily. Reactivate any time." action={busy ? '…' : 'Pause'} onPress={onPause} testID="privacy-pause" />
        {actionError ? <Text accessibilityRole="alert" testID="privacy-delete-error" style={{ color: '#B91C1C', fontSize: 14, paddingVertical: 8 }}>{actionError}</Text> : null}
        <B8LinkRow title="Delete my account" sub="Hides your profile now; sign in within 30 days to restore it." action={busy ? '…' : 'Delete'} destructive onPress={onDelete} testID="privacy-delete" last />
      </B8Card>
      <B8Text muted style={{ textAlign: 'center' }}>Questions? Read our privacy policy or contact us.</B8Text>
    </B8Page>
  );
}
