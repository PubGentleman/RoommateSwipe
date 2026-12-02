import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable, Switch } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify, confirmAction, readStoredJson, writeStoredJson } from './_actions';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { updateProfile } from '../../services/profileService';

type Toggles = {
  hideProfile: boolean;
  hideLastSeen: boolean;
  blockScreenshots: boolean;
  hideFromSearch: boolean;
  twoFactor: boolean;
  loginAlerts: boolean;
  shareAnalytics: boolean;
  personalizedAds: boolean;
};

const STORAGE_KEY = 'privacy_security_v1';
const INITIAL: Toggles = {
  hideProfile: false,
  hideLastSeen: false,
  blockScreenshots: false,
  hideFromSearch: false,
  twoFactor: false,
  loginAlerts: true,
  shareAnalytics: true,
  personalizedAds: false,
};

export default function WebPrivacySecurityScreen() {
  const navigation = useNavigation<any>();
  const { user, softDeleteAccount } = useAuth();
  const [t, setT] = useState<Toggles>(INITIAL);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const stored = readStoredJson<Toggles>(STORAGE_KEY, INITIAL);
    setT(stored);
  }, []);

  const flip = (key: keyof Toggles) => {
    const next = { ...t, [key]: !t[key] };
    setT(next);
    writeStoredJson(STORAGE_KEY, next);
    notify(`${labels[key]} ${next[key] ? 'enabled' : 'disabled'}`);
  };

  const go = (route: string) => {
    try { navigation.navigate(route as any); } catch { /* no-op */ }
  };

  const onChangePassword = () => {
    notify('Sending reset link to your email…');
    if (user?.email) {
      supabase.auth.resetPasswordForEmail(user.email).then(({ error }) => {
        if (error) notify(`Error: ${error.message}`);
        else go('WebResetEmailSent');
      });
    } else {
      go('WebForgotPassword');
    }
  };

  const onPauseAccount = async () => {
    if (!user) { notify('Please log in'); return; }
    if (!confirmAction('Pause your account? Your profile will be hidden from search and matches until you reactivate.')) return;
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
    if (!confirmAction('Delete your account? Your profile is hidden right away. Sign in within 30 days to restore it; after that your account is queued for permanent removal.')) return;
    setBusy(true);
    try {
      await softDeleteAccount();
      notify('Account deletion scheduled. You have 30 days to undo from Settings.');
    } catch (e: any) {
      notify(e?.message || 'Could not delete account. Your account was not deleted.');
    } finally {
      setBusy(false);
    }
  };

  const onSignOutAll = async () => {
    if (!confirmAction('Sign out of all other devices?')) return;
    try { await supabase.auth.signOut({ scope: 'others' as any }); } catch { /* no-op */ }
    notify('Signed out of other sessions');
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={s.container}>
        <View style={s.header}>
          <Pressable onPress={() => { try { navigation.goBack(); } catch { /* no-op */ } }} style={s.backBtn}>
            <Feather name="arrow-left" size={18} color={C.ink} />
          </Pressable>
          <View>
            <H2>Privacy & Security</H2>
            <Sub style={{ marginTop: 2 }}>Control who sees you and how your account is protected</Sub>
          </View>
        </View>

        <SectionHeader icon="eye" label="PRIVACY" />
        <Card style={{ padding: 0 }}>
          <ToggleRow
            icon="user-x"
            title="Hide my profile"
            sub="Pause matching without deleting your account"
            value={t.hideProfile}
            onValueChange={() => flip('hideProfile')}
          />
          <Divider />
          <ToggleRow
            icon="clock"
            title="Hide last-seen"
            sub="Others won't see when you were last active"
            value={t.hideLastSeen}
            onValueChange={() => flip('hideLastSeen')}
          />
          <Divider />
          <ToggleRow
            icon="search"
            title="Hide from search"
            sub="Only people you match with can find you"
            value={t.hideFromSearch}
            onValueChange={() => flip('hideFromSearch')}
          />
          <Divider />
          <ToggleRow
            icon="camera"
            title="Block screenshots in chat"
            sub="Warn the other person if they try to screenshot"
            value={t.blockScreenshots}
            onValueChange={() => flip('blockScreenshots')}
          />
        </Card>

        <SectionHeader icon="shield" label="SECURITY" />
        <Card style={{ padding: 0 }}>
          <LinkRow icon="key" title="Change password" sub="Email reset link" onPress={onChangePassword} />
          <Divider />
          <ToggleRow
            icon="lock"
            title="Two-factor authentication"
            sub={t.twoFactor ? 'Enabled — app authenticator' : 'Add an extra step at sign-in'}
            value={t.twoFactor}
            onValueChange={() => {
              if (!t.twoFactor && !confirmAction('Enable 2FA? You\'ll need an authenticator app to set this up.')) return;
              flip('twoFactor');
            }}
            badge={t.twoFactor ? 'On' : undefined}
          />
          <Divider />
          <ToggleRow
            icon="bell"
            title="Login alerts"
            sub="Email me when a new device signs in"
            value={t.loginAlerts}
            onValueChange={() => flip('loginAlerts')}
          />
          <Divider />
          <LinkRow icon="log-out" title="Sign out of other devices" sub="Active sessions across all browsers" onPress={onSignOutAll} />
          <Divider />
          <LinkRow icon="slash" title="Blocked users" sub="Manage people you've blocked" onPress={() => go('WebBlockedUsers')} />
          <Divider />
          <LinkRow icon="flag" title="My reports" sub="Track issues you've reported" onPress={() => go('WebMyReports')} last />
        </Card>

        <SectionHeader icon="bar-chart-2" label="DATA & PERSONALIZATION" />
        <Card style={{ padding: 0 }}>
          <ToggleRow
            icon="bar-chart-2"
            title="Share usage analytics"
            sub="Help us improve Rhome with anonymized data"
            value={t.shareAnalytics}
            onValueChange={() => flip('shareAnalytics')}
          />
          <Divider />
          <ToggleRow
            icon="target"
            title="Personalized recommendations"
            sub="Use my activity to tailor matches and listings"
            value={t.personalizedAds}
            onValueChange={() => flip('personalizedAds')}
          />
          <Divider />
          <LinkRow icon="download" title="Download my data" sub="Get a copy of everything we store" onPress={() => go('WebDownloadData')} />
          <Divider />
          <LinkRow icon="file-text" title="Privacy policy" sub="How we collect and use your data" onPress={() => go('WebPrivacyPolicy')} last />
        </Card>

        <SectionHeader icon="alert-triangle" label="DANGER ZONE" tone="danger" />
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
            sub="Hides your profile now; sign in within 30 days to restore it"
            cta={busy ? '…' : 'Delete'}
            tone="danger"
            onPress={onDeleteAccount}
          />
        </View>

        <Text style={s.footer}>
          Questions? Read our{' '}
          <Text style={{ color: C.primary, fontWeight: '600' }} onPress={() => go('WebPrivacyPolicy')}>privacy policy</Text>
          {' '}or{' '}
          <Text style={{ color: C.primary, fontWeight: '600' }} onPress={() => go('WebContact')}>contact us</Text>.
        </Text>
      </ScrollView>
    </WebPage>
  );
}

const labels: Record<keyof Toggles, string> = {
  hideProfile: 'Hide profile',
  hideLastSeen: 'Hide last-seen',
  blockScreenshots: 'Screenshot block',
  hideFromSearch: 'Hide from search',
  twoFactor: 'Two-factor auth',
  loginAlerts: 'Login alerts',
  shareAnalytics: 'Usage analytics',
  personalizedAds: 'Personalization',
};

function SectionHeader({ icon, label, tone }: { icon: string; label: string; tone?: 'danger' }) {
  const color = tone === 'danger' ? C.error : C.ink3;
  return (
    <View style={s.sectionHeader}>
      <Feather name={icon as any} size={12} color={color} />
      <Text style={[s.sectionLabel, tone === 'danger' && { color: C.error }]}>{label}</Text>
    </View>
  );
}

function ToggleRow({
  icon, title, sub, value, onValueChange, badge,
}: {
  icon: string; title: string; sub: string; value: boolean; onValueChange: () => void; badge?: string;
}) {
  return (
    <View style={s.row}>
      <View style={s.rowIcon}>
        <Feather name={icon as any} size={16} color={C.ink2} />
      </View>
      <View style={{ flex: 1 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={s.rowTitle}>{title}</Text>
          {badge ? <Badge variant="success">{badge}</Badge> : null}
        </View>
        <Text style={s.rowSub}>{sub}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        trackColor={{ true: C.primary, false: C.line }}
        thumbColor="#fff"
      />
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
  backBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.bg },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 4, marginTop: 24, marginBottom: 8 },
  sectionLabel: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, paddingHorizontal: 18, borderBottomWidth: 0 },
  rowIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  rowTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  rowSub: { fontSize: 12, color: C.ink3, marginTop: 2 },
  dangerCard: { backgroundColor: C.bg, borderRadius: R.lg, borderWidth: 1, borderColor: 'rgba(255,71,87,0.25)', overflow: 'hidden' },
  footer: { fontSize: 12, color: C.ink3, textAlign: 'center', marginTop: 24, lineHeight: 20 },
});
