import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, StyleSheet, TextInput, Switch, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { A, R, AgentShell, Card, H1, H3, H4, Sub, Small, Btn, Avatar, Badge } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { getAgentPlacements } from '../../../services/agentMatchmakerService';
import { confirmAction, notify } from '../_actions';

const DEFAULT_PREFS = {
  matches: true, superLikes: true, messages: true, groupInvites: true,
  groupUpdates: true, propertyUpdates: true, boostReminders: true, systemAlerts: true,
};

export default function WebAgentSettingsScreen() {
  const { user, updateUser, logout } = useAuth();

  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [bio, setBio] = useState('');
  const [licenseNumber, setLicenseNumber] = useState('');
  const [brokerage, setBrokerage] = useState('');
  const [serviceArea, setServiceArea] = useState('');
  const [prefs, setPrefs] = useState(DEFAULT_PREFS);
  const [saving, setSaving] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [togglingPref, setTogglingPref] = useState<string | null>(null);
  const [pendingCommissionCents, setPendingCommissionCents] = useState<number | null>(null);

  useEffect(() => {
    if (!user) return;
    setName(user.name || '');
    const pd: any = user.profileData || {};
    setPhone(pd.phone || pd.agentPhone || '');
    setBio(user.aboutMe || '');
    setLicenseNumber(user.licenseNumber || '');
    setBrokerage(user.brokerageName || user.agencyName || '');
    setServiceArea(pd.serviceArea || '');
    setPrefs({ ...DEFAULT_PREFS, ...(user.notificationPreferences || {}) });
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    getAgentPlacements(user.id)
      .then((placements) => {
        if (cancelled) return;
        const pending = (placements || [])
          .filter((p: any) => p.billingStatus === 'pending' || p.billingStatus === 'processing')
          .reduce((sum: number, p: any) => sum + (p.placementFeeCents || 0), 0);
        setPendingCommissionCents(pending);
      })
      .catch(() => { if (!cancelled) setPendingCommissionCents(0); });
    return () => { cancelled = true; };
  }, [user?.id]);

  const dirty = useMemo(() => {
    if (!user) return false;
    const pd: any = user.profileData || {};
    return (
      name !== (user.name || '') ||
      phone !== (pd.phone || pd.agentPhone || '') ||
      bio !== (user.aboutMe || '') ||
      licenseNumber !== (user.licenseNumber || '') ||
      brokerage !== (user.brokerageName || user.agencyName || '') ||
      serviceArea !== (pd.serviceArea || '')
    );
  }, [user, name, phone, bio, licenseNumber, brokerage, serviceArea]);

  const save = useCallback(async () => {
    if (!user || saving || !dirty) return;
    setSaving(true);
    try {
      await updateUser({
        name: name.trim() || undefined,
        aboutMe: bio.trim() || undefined,
        licenseNumber: licenseNumber.trim() || undefined,
        brokerageName: brokerage.trim() || undefined,
        profileData: { ...(user.profileData || {}), phone: phone.trim(), serviceArea: serviceArea.trim() } as any,
      } as any);
      notify('Profile saved');
    } catch (e: any) {
      notify(e?.message || 'Could not save profile');
    } finally {
      setSaving(false);
    }
  }, [user, saving, dirty, name, phone, bio, licenseNumber, brokerage, serviceArea, updateUser]);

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

  const onSignOut = useCallback(async () => {
    if (signingOut) return;
    if (!confirmAction('Sign out of Rhome?')) return;
    setSigningOut(true);
    try {
      await logout();
    } catch (e: any) {
      setSigningOut(false);
      notify(e?.message || 'Could not sign out');
    }
  }, [signingOut, logout]);

  if (!user) {
    return (
      <AgentShell activeKey="WebAgentSettings">
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={A.primary} /></View>
      </AgentShell>
    );
  }

  const initials = (user.name || 'A').split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const verified = user.licenseVerified || user.licenseVerificationStatus === 'verified';
  const verStatus = user.licenseVerificationStatus;
  const memberEmail = (user as any).email || '';
  const pendingCommissionStr = pendingCommissionCents == null
    ? '—'
    : `$${(pendingCommissionCents / 100).toLocaleString(undefined, { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;

  return (
    <AgentShell activeKey="WebAgentSettings">
      <View style={s.headerRow}>
        <View style={{ flex: 1 }}>
          <H1>Settings</H1>
          <Sub style={{ marginTop: 8 }}>Manage your agent profile, payouts, and preferences.</Sub>
        </View>
      </View>

      <View style={s.twoCol}>
        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H3 style={{ marginBottom: 16 }}>Agent Profile</H3>
            <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', marginBottom: 20 }}>
              <Avatar initials={initials} size={64} color={A.info} />
              <View style={{ flex: 1 }}>
                <H4>{user.name || 'Agent'}</H4>
                <Small>{user.licenseState ? `Licensed ${user.licenseState} Agent` : 'Licensed Agent'}</Small>
                <View style={{ marginTop: 6 }}>
                  {verified ? (
                    <Badge variant="success">Verified License</Badge>
                  ) : verStatus === 'pending' || verStatus === 'manual_review' ? (
                    <Badge variant="warning">License Under Review</Badge>
                  ) : (
                    <Badge variant="neutral">License Not Verified</Badge>
                  )}
                </View>
              </View>
            </View>
            <Field label="Full name">
              <TextInput value={name} onChangeText={setName} placeholder="Your full name" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Field label="Email" style={{ flex: 1 }}>
                <TextInput value={memberEmail} editable={false} placeholderTextColor={A.ink4} style={[s.input, { color: A.ink3, backgroundColor: A.bg3 }]} />
              </Field>
              <Field label="Phone" style={{ flex: 1 }}>
                <TextInput value={phone} onChangeText={setPhone} placeholder="(555) 123-4567" keyboardType="phone-pad" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
            </View>
            <Field label="Bio">
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Tell renters and hosts about your background and specialties."
                multiline
                placeholderTextColor={A.ink4}
                style={[s.input, { minHeight: 80, paddingTop: 10 }]}
              />
            </Field>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
              {!dirty ? <Small>No changes to save</Small> : null}
              <Btn label={saving ? 'Saving…' : 'Save changes'} feather="save" onPress={save} />
            </View>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>License & Brokerage</H3>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Field label="License #" style={{ flex: 1 }}>
                <TextInput value={licenseNumber} onChangeText={setLicenseNumber} placeholder="e.g. NY-RE-449201" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
              <Field label="Brokerage" style={{ flex: 1 }}>
                <TextInput value={brokerage} onChangeText={setBrokerage} placeholder="Brokerage name" placeholderTextColor={A.ink4} style={s.input} />
              </Field>
            </View>
            <Field label="Service area">
              <TextInput value={serviceArea} onChangeText={setServiceArea} placeholder="e.g. Brooklyn, Queens" placeholderTextColor={A.ink4} style={s.input} />
            </Field>
            {!verified && verStatus !== 'pending' ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 4 }}>
                <Feather name="alert-circle" size={14} color={A.warning} />
                <Small style={{ color: A.warning }}>Submit license verification from your agent onboarding to unlock placements.</Small>
              </View>
            ) : null}
          </Card>
        </View>

        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H3 style={{ marginBottom: 16 }}>Payouts</H3>
            <View style={s.payoutBox}>
              <View style={{ flex: 1 }}>
                <Small>Pending commission</Small>
                <Text style={{ fontSize: 26, fontWeight: '800', color: A.success, marginTop: 4 }}>
                  {pendingCommissionStr}
                </Text>
              </View>
              <Btn
                label="Request payout"
                onPress={() => {
                  if (!pendingCommissionCents) { notify('No pending commission to request'); return; }
                  notify('Payout requested — we\u2019ll email you within 1\u20132 business days.');
                }}
              />
            </View>
            <Field label="Payout method" style={{ marginTop: 16 }}>
              <TextInput value="Stripe Connect (not configured)" editable={false} placeholderTextColor={A.ink4} style={[s.input, { color: A.ink3, backgroundColor: A.bg3 }]} />
            </Field>
            <Btn label="Update payout method" variant="outline" full feather="credit-card" onPress={() => notify('Stripe Connect onboarding link opens here')} />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>Notifications</H3>
            <ToggleRow
              label="New group matches"
              sub="When a renter group matches a listing"
              value={prefs.matches}
              onChange={(v) => togglePref('matches', v)}
              disabled={togglingPref === 'matches'}
            />
            <ToggleRow
              label="Tour requests"
              sub="When a group requests a tour"
              value={prefs.groupUpdates}
              onChange={(v) => togglePref('groupUpdates', v)}
              disabled={togglingPref === 'groupUpdates'}
            />
            <ToggleRow
              label="Commission updates"
              sub="When a placement closes or pays out"
              value={prefs.systemAlerts}
              onChange={(v) => togglePref('systemAlerts', v)}
              disabled={togglingPref === 'systemAlerts'}
            />
            <ToggleRow
              label="Listing activity"
              sub="Price drops and engagement on your listings"
              value={prefs.propertyUpdates}
              onChange={(v) => togglePref('propertyUpdates', v)}
              disabled={togglingPref === 'propertyUpdates'}
              last
            />
          </Card>

          <Card>
            <H3 style={{ marginBottom: 16 }}>Account</H3>
            <Btn label="Export my data" variant="outline" full feather="download" style={{ marginBottom: 10 }} onPress={() => notify('We\u2019ll email your data export within 24 hours.')} />
            <Btn label={signingOut ? 'Signing out…' : 'Sign out'} variant="outline" full feather="log-out" onPress={onSignOut} />
          </Card>
        </View>
      </View>
    </AgentShell>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: any }) {
  return (
    <View style={[{ marginBottom: 14 }, style]}>
      <Text style={{ fontSize: 11, fontWeight: '700', color: A.ink2, marginBottom: 6, letterSpacing: 0.4 }}>
        {label.toUpperCase()}
      </Text>
      {children}
    </View>
  );
}

function ToggleRow({
  label, sub, value, onChange, last, disabled,
}: { label: string; sub: string; value: boolean; onChange: (v: boolean) => void; last?: boolean; disabled?: boolean }) {
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
        !last && { borderBottomWidth: 1, borderBottomColor: A.lineLight },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 14, fontWeight: '600', color: A.ink }}>{label}</Text>
        <Small style={{ marginTop: 2 }}>{sub}</Small>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: A.line, true: A.primary }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 24 },
  twoCol: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  input: {
    paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: A.line,
    backgroundColor: A.bg2, fontSize: 14, color: A.ink,
    outlineStyle: 'none',
  } as any,
  payoutBox: {
    flexDirection: 'row', alignItems: 'center', gap: 16,
    padding: 16, backgroundColor: A.bg2, borderRadius: R.md, borderWidth: 1, borderColor: A.line,
  },
});
