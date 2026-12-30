import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Switch } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { supabase } from '../../lib/supabase';
import { requestWebPasswordReset } from '../../utils/webPasswordReset';
import { useAuth } from '../../contexts/AuthContext';
import { updateProfile } from '../../services/profileService';
import { DELETION_COPY } from '../../constants/deletionCopy';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { getMySuperMessageBalance, setAcceptSuperMessages } from '../../services/superMessageService';
import { storeAccountDeletedNotice, finishAccountDeletion } from '../../utils/postDeleteNotice';

// Profile audit (Wave 1): every toggle on this page was saved only in this browser and nothing enforced it (incl. a fake 2FA). Removed.

export default function WebPrivacySecurityScreen() {
  const navigation = useNavigation<any>();
  const { user, softDeleteAccount } = useAuth();
  const [busy, setBusy] = useState(false);
  const [dontAcceptSuper, setDontAcceptSuper] = useState(false);
  const [superToggleBusy, setSuperToggleBusy] = useState(false);
  React.useEffect(() => {
    getMySuperMessageBalance().then((b) => { if (b) setDontAcceptSuper(!b.acceptSuperMessages); }).catch(() => undefined);
  }, []);
  const onToggleDontAcceptSuper = async (nextVal: boolean) => {
    setDontAcceptSuper(nextVal);
    setSuperToggleBusy(true);
    try {
      await setAcceptSuperMessages(!nextVal);
      notify(nextVal ? "You won't receive new Super messages." : 'You can now receive Super messages.');
    } catch (e: any) {
      setDontAcceptSuper(!nextVal);
      notify(e?.message || 'Could not update Super message preference.');
    } finally {
      setSuperToggleBusy(false);
    }
  };
  const [actionError, setActionError] = useState<string | null>(null);

  const go = (route: string) => {
    try { navigation.navigate(route as any); } catch { /* no-op */ }
  };

  const onChangePassword = async () => {
    if (user?.email) {
      if (!(await confirmAction(`Send a password reset link to ${user.email}?`))) return;
      notify('Sending reset link to your email…');
      const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/auth/new-password` : undefined;
      requestWebPasswordReset(supabase.auth,user.email, redirectTo ? { redirectTo } : undefined).then(({ error }) => {
        if (error) notify(`Error: ${error.message}`);
        else go('WebResetEmailSent');
      });
    } else {
      go('WebForgotPassword');
    }
  };

  const onPauseAccount = async () => {
    if (!user) { notify('Please log in'); return; }
    if (!(await confirmAction('Pause your account? Your profile will be hidden from search and matches until you reactivate.'))) return;
    setBusy(true);
    try {
      await updateProfile(user.id, { search_paused: true, search_paused_at: new Date().toISOString() } as any);
      notify('Account paused. You can reactivate from Settings any time.');
    } catch (e: any) {
      notify(e?.message || 'Could not pause account');
    } finally {
      setBusy(false);
    }
  };

  const onDeleteAccount = async () => {
    if (!(await confirmAction(DELETION_COPY.confirmMessage))) return;
    setBusy(true);
    setActionError(null);
    try {
      await softDeleteAccount();
      const notice = storeAccountDeletedNotice();
      notify(notice);
      finishAccountDeletion(() => { navigation.navigate('Login' as any, { deletedNotice: notice }); });
    } catch (e: any) {
      const msg = e?.message || 'Could not delete account. Your account was not deleted.';
      setActionError(msg);
      notify(msg);
    } finally {
      setBusy(false);
    }
  };

  const onSignOutAll = async () => {
    if (!(await confirmAction('Sign out of all other devices?'))) return;
    try {
      const { error } = await supabase.auth.signOut({ scope: 'others' });
      if (error) { notify(error.message || 'Could not sign out other devices.'); return; }
      notify('Signed out of other sessions');
    } catch (e: any) {
      notify(e?.message || 'Could not sign out other devices.');
    }
  };

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={s.container}>
        <View style={s.header}>
          <Pressable onPress={() => { try { if (navigation.canGoBack?.()) navigation.goBack(); else navigation.navigate('WebSettings' as any); } catch { /* no-op */ } }} style={s.backBtn}>
            <Feather name="arrow-left" size={18} color={C.ink} />
          </Pressable>
          <View>
            <H2>Privacy & Security</H2>
            <Sub style={{ marginTop: 2 }}>Control who sees you and how your account is protected</Sub>
          </View>
        </View>

        <SectionHeader icon="star" label="MESSAGING PRIVACY" />
        <Card style={{ padding: 14, marginBottom: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }} testID="privacy-super-optout-row">
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: '600', color: '#111111' }}>{SUPER_MESSAGE_COPY.optOutLabel}</Text>
              <Text style={{ fontSize: 14, color: '#5F6368', marginTop: 2 }}>{SUPER_MESSAGE_COPY.optOutDescription}</Text>
            </View>
            <Switch
              value={dontAcceptSuper}
              onValueChange={onToggleDontAcceptSuper}
              disabled={superToggleBusy}
              trackColor={{ false: '#E5E7EB', true: '#FF5A4A' }}
              thumbColor="#FFFFFF"
              accessibilityLabel={SUPER_MESSAGE_COPY.optOutLabel}
              testID="privacy-super-optout-switch"
            />
          </View>
        </Card>

        <SectionHeader icon="shield" label="SECURITY" />
        <Card style={{ padding: 0 }}>
          <LinkRow icon="key" title="Change password" sub="Email reset link" onPress={onChangePassword} />
          <Divider />
          <LinkRow icon="log-out" title="Sign out of other devices" sub="Keeps this device signed in" onPress={onSignOutAll} />
          <Divider />
          <LinkRow icon="slash" title="Blocked users" sub="Manage people you've blocked" onPress={() => go('WebBlockedUsers')} />
          <Divider />
          <LinkRow icon="flag" title="My reports" sub="Track issues you've reported" onPress={() => go('WebMyReports')} last />
        </Card>

        <SectionHeader icon="bar-chart-2" label="YOUR DATA" />
        <Card style={{ padding: 0 }}>
          <LinkRow icon="download" title="Download my data" sub="Get a copy of everything we store" onPress={() => go('WebDownloadData')} />
          <Divider />
          <LinkRow icon="file-text" title="Privacy policy" sub="How we collect and use your data" onPress={() => go('WebPrivacyPolicy')} last />
        </Card>

        <SectionHeader icon="alert-triangle" label="DANGER ZONE" tone="danger" />
        {actionError ? (
          <View accessibilityRole="alert" style={{ marginBottom: 10, padding: 12, borderRadius: 10, backgroundColor: 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.35)' }}>
            <Text style={{ color: '#DC2626', fontSize: 14, fontWeight: '600' }}>{actionError}</Text>
          </View>
        ) : null}
        <View style={s.dangerCard}>
          <DangerRow
            icon="pause-circle"
            title="Pause my account"
            sub="Hide your profile temporarily — reactivate any time"
            cta={busy ? '…' : 'Pause'}
            onPress={onPauseAccount}
          />
          <Divider />
          <DangerRow
            icon="trash-2"
            title="Delete my account"
            sub="Hides your profile now; sign in within 30 days to restore it. Unused Super messages end when you delete your account."
            cta={busy ? '…' : 'Delete'}
            tone="danger"
            onPress={onDeleteAccount}
          />
        </View>

        <Text style={s.footer}>
          Questions? Read our{' '}
          <Text style={{ color: '#C62F28', fontWeight: '600' }} onPress={() => go('WebPrivacyPolicy')}>privacy policy</Text>
          {' '}or{' '}
          <Text style={{ color: '#C62F28', fontWeight: '600' }} onPress={() => go('WebContact')}>contact us</Text>.
        </Text>
      </ScrollView>
    </WebPage>
  );
}


function SectionHeader({ icon, label, tone }: { icon: string; label: string; tone?: 'danger' }) {
  const color = tone === 'danger' ? C.error : C.ink3;
  return (
    <View style={s.sectionHeader}>
      <Feather name={icon as any} size={12} color={color} />
      <Text style={[s.sectionLabel, tone === 'danger' && { color: C.error }]}>{label}</Text>
    </View>
  );
}


function LinkRow({
  icon, title, sub, onPress, last,
}: {
  icon: string; title: string; sub: string; onPress?: () => void; last?: boolean;
}) {
  return (
    <Pressable onPress={onPress} style={[s.row, last && { borderBottomWidth: 0 }]}>
      <View style={s.rowIcon}>
        <Feather name={icon as any} size={16} color={C.ink2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowTitle}>{title}</Text>
        <Text style={s.rowSub}>{sub}</Text>
      </View>
      <Feather name="chevron-right" size={18} color={C.ink4} />
    </Pressable>
  );
}

function DangerRow({
  icon, title, sub, cta, onPress, tone,
}: {
  icon: string; title: string; sub: string; cta: string; onPress: () => void; tone?: 'danger';
}) {
  return (
    <View style={s.row}>
      <View style={[s.rowIcon, { backgroundColor: tone === 'danger' ? 'rgba(255,71,87,0.08)' : C.bg2 }]}>
        <Feather name={icon as any} size={16} color={tone === 'danger' ? C.error : C.ink2} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[s.rowTitle, tone === 'danger' && { color: C.error }]}>{title}</Text>
        <Text style={s.rowSub}>{sub}</Text>
      </View>
      <Button label={cta} variant={tone === 'danger' ? 'danger' : 'outline'} size="sm" onPress={onPress} />
    </View>
  );
}

function Divider() {
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: C.lineLight, marginLeft: 60 }} />;
}

const s = StyleSheet.create({
  container: { padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center', paddingBottom: 64 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 24 },
  backBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, marginTop: 24, marginBottom: 8 },
  sectionLabel: { fontSize: 14, fontWeight: '700', color: C.ink3, letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 18, borderBottomWidth: 0 },
  rowIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  rowSub: { fontSize: 14, color: C.ink3, marginTop: 2 },
  dangerCard: { backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: 'rgba(255,71,87,0.25)', overflow: 'hidden' },
  footer: { fontSize: 14, color: C.ink3, textAlign: 'center', marginTop: 24, lineHeight: 20 },
});
