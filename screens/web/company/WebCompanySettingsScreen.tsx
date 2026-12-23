import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Switch, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { confirmAction, notify } from '../_actions';
import { storeAccountDeletedNotice, finishAccountDeletion } from '../../../utils/postDeleteNotice';
import { CompanyShell, Card, Btn, H1, H3, H4, Sub, Small, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';

const DEFAULT_PREFS = {
  matches: true, superLikes: true, messages: true, groupInvites: true,
  groupUpdates: true, propertyUpdates: true, boostReminders: true, systemAlerts: true,
};

function Field({ label, value, onChangeText, placeholder, editable = true, keyboardType }: { label: string; value: string; onChangeText: (v: string) => void; placeholder?: string; editable?: boolean; keyboardType?: any }) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={{ fontSize: 12, fontWeight: '600', color: C.ink2, marginBottom: 6 }}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={C.ink4}
        editable={editable}
        keyboardType={keyboardType}
        style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: editable ? C.ink : C.ink3, backgroundColor: editable ? C.bg : C.bg2, ...(({ outlineStyle: 'none' } as any)) }}
      />
    </View>
  );
}

function Toggle({ label, hint, value, onValueChange, disabled }: { label: string; hint?: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
      <View style={{ flex: 1 }}>
        <H4>{label}</H4>
        {hint ? <Small style={{ marginTop: 2 }}>{hint}</Small> : null}
      </View>
      <Switch value={value} onValueChange={onValueChange} disabled={disabled} trackColor={{ false: C.bg3, true: C.primary }} />
    </View>
  );
}

export default function WebCompanySettingsScreen() {
  const { user, updateUser, softDeleteAccount, logout } = useAuth();
  const navigation = useNavigation<any>();
  const goPricing = () => { try { navigation.navigate('WebHostPricing'); } catch { /* no-op */ } };
  const goBilling = () => { try { navigation.navigate('WebBillingHistory'); } catch { /* no-op */ } };

  const [companyName, setCompanyName] = useState('');
  const [website, setWebsite] = useState('');
  const [phone, setPhone] = useState('');
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [autoMatch, setAutoMatch] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [togglingPref, setTogglingPref] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setCompanyName(user.companyName || user.name || '');
    const pd: any = user.profileData || {};
    setWebsite(pd.companyWebsite || pd.website || '');
    setPhone(pd.companyPhone || pd.phone || '');
    setPrefs({ ...DEFAULT_PREFS, ...(user.notificationPreferences || {}) });
    setAutoMatch(user.pi_auto_match_enabled !== false);
  }, [user?.id]);

  const dirty = useMemo(() => {
    if (!user) return false;
    const pd: any = user.profileData || {};
    return (
      (companyName || '') !== (user.companyName || user.name || '') ||
      (website || '') !== (pd.companyWebsite || pd.website || '') ||
      (phone || '') !== (pd.companyPhone || pd.phone || '')
    );
  }, [companyName, website, phone, user]);

  const save = useCallback(async () => {
    if (!user || saving) return;
    if (!dirty) return;
    setSaving(true);
    try {
      await updateUser({
        companyName: companyName.trim() || undefined,
        profileData: { ...(user.profileData || {}), companyWebsite: website.trim(), companyPhone: phone.trim() } as any,
      } as any);
      notify('Company profile saved');
    } catch (e: any) {
      notify(e?.message || 'Could not save profile');
    } finally {
      setSaving(false);
    }
  }, [companyName, website, phone, updateUser, user]);

  const togglePref = useCallback(async (key: keyof typeof DEFAULT_PREFS, next: boolean) => {
    setTogglingPref(key);
    const prevPrefs = prefs;
    const newPrefs = { ...prefs, [key]: next };
    setPrefs(newPrefs);
    try {
      await updateUser({ notificationPreferences: newPrefs } as any);
    } catch (e: any) {
      setPrefs(prevPrefs);
      notify(e?.message || 'Could not update preference');
    } finally {
      setTogglingPref(null);
    }
  }, [prefs, updateUser]);

  const toggleAutoMatch = useCallback(async (next: boolean) => {
    setAutoMatch(next);
    try {
      await updateUser({ pi_auto_match_enabled: next } as any);
    } catch (e: any) {
      setAutoMatch(!next);
      notify(e?.message || 'Could not update setting');
    }
  }, [updateUser]);

  const onDelete = useCallback(async () => {
    if (deleting) return;
    if (!(await confirmAction('Delete this company account? You can restore it by signing back in within 30 days.', { variant: 'danger', confirmText: 'Delete' }))) return;
    setDeleting(true);
    try {
      await softDeleteAccount();
      const notice = storeAccountDeletedNotice();
      notify(notice);
      try { await logout(); } catch { /* already signed out */ }
      finishAccountDeletion(() => { try { navigation.navigate('Login' as any, { deletedNotice: notice }); } catch { /* no-op */ } });
    } catch (e: any) {
      notify(e?.message || 'Could not delete account');
    } finally {
      setDeleting(false);
    }
  }, [softDeleteAccount, logout, deleting]);

  // CTO-69: company accounts had no way to sign out on web.
  const [signingOut, setSigningOut] = useState(false);
  const onSignOut = useCallback(async () => {
    if (signingOut) return;
    if (!(await confirmAction('Sign out of Rhome?'))) return;
    setSigningOut(true);
    try { await logout(); } catch (e: any) { setSigningOut(false); notify(e?.message || 'Could not sign out'); }
  }, [signingOut, logout]);

  if (!user) {
    return (
      <CompanyShell activeKey="WebCompanySettings">
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
      </CompanyShell>
    );
  }

  const planRaw: string = (user as any).companyPlan || (user as any).hostPlan || (user.subscription as any)?.tier || 'starter';
  const planLabel = String(planRaw).replace('company_', '').replace(/^./, (c: string) => c.toUpperCase());
  const renewISO: string | undefined = (user.subscription as any)?.expiresAt || (user as any).hostSubscription?.expiresAt;
  const renewStr = renewISO ? new Date(renewISO).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : null;
  const memberEmail = (user as any).email || '';

  return (
    <CompanyShell activeKey="WebCompanySettings">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <View>
          <H1>Settings</H1>
          <Sub style={{ marginTop: 8 }}>Manage your company profile, notifications, and billing</Sub>
        </View>
      </View>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 16 }}>Company Profile</H3>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <View style={{ flex: 1 }}>
            <Field label="Company Name" value={companyName} onChangeText={setCompanyName} placeholder="Your company" />
            <Field label="Website" value={website} onChangeText={setWebsite} placeholder="example.com" />
          </View>
          <View style={{ flex: 1 }}>
            <Field label="Contact Email" value={memberEmail} onChangeText={() => { /* no-op */ }} editable={false} />
            <Field label="Phone" value={phone} onChangeText={setPhone} placeholder="(555) 123-4567" keyboardType="phone-pad" />
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10, marginTop: 8 }}>
          {!dirty ? <Small>No changes to save</Small> : null}
          <Btn label={saving ? 'Saving…' : 'Save Changes'} feather="save" onPress={save} />
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 8 }}>Notifications</H3>
        <Toggle label="New inquiries" hint="Get notified when a renter group inquires about a unit" value={prefs.matches} onValueChange={(v) => togglePref('matches', v)} disabled={togglingPref === 'matches'} />
        <Toggle label="Messages" hint="Direct messages from renters, agents, and team" value={prefs.messages} onValueChange={(v) => togglePref('messages', v)} disabled={togglingPref === 'messages'} />
        <Toggle label="Tour confirmations" hint="Receive updates when tours are booked or rescheduled" value={prefs.groupUpdates} onValueChange={(v) => togglePref('groupUpdates', v)} disabled={togglingPref === 'groupUpdates'} />
        <Toggle label="Listing activity" hint="Price drops, low engagement, and listing recommendations" value={prefs.propertyUpdates} onValueChange={(v) => togglePref('propertyUpdates', v)} disabled={togglingPref === 'propertyUpdates'} />
        <Toggle label="Weekly performance digest" hint="Summary of placements and revenue every Monday" value={prefs.systemAlerts} onValueChange={(v) => togglePref('systemAlerts', v)} disabled={togglingPref === 'systemAlerts'} />
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 8 }}>AI Auto-Fill</H3>
        <Toggle label="Enable AI Auto-Fill" hint="Let Pi AI auto-suggest renter groups for vacant listings" value={autoMatch} onValueChange={toggleAutoMatch} />
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 16 }}>Billing</H3>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <View>
            <H4>{planLabel} Plan</H4>
            <Small>{renewStr ? `Renews ${renewStr}` : 'Active subscription'}</Small>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Btn label="Manage Plan" variant="outline" feather="credit-card" onPress={goPricing} />
            <Btn label="View Invoices" variant="ghost" feather="file-text" onPress={goBilling} />
          </View>
        </View>
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <H3 style={{ marginBottom: 12 }}>Account</H3>
        <Btn label={signingOut ? 'Signing out…' : 'Sign out'} variant="outline" feather="log-out" onPress={onSignOut} />
      </Card>

      <Card style={{ borderColor: C.dangerLight }}>
        <H3 style={{ marginBottom: 8 }}>Danger Zone</H3>
        <Sub>Permanently delete your company account and all associated data. You'll have 30 days to recover.</Sub>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 14 }}>
          <Btn label={deleting ? 'Deleting…' : 'Delete Company Account'} variant="outline" feather="trash-2" onPress={onDelete} />
          {user.isDeleted ? (
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Feather name="alert-triangle" size={14} color={C.danger} />
              <Small style={{ color: C.danger }}>Account scheduled for deletion</Small>
            </View>
          ) : null}
        </View>
      </Card>
    </CompanyShell>
  );
}
