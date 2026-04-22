import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { A, R, Btn, Sub, Small } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';
import { notify } from '../_actions';
import { uploadAgentLicenseDocument } from '../../../services/profileService';

const BENEFITS = [
  { icon: 'users' as const, text: 'Reach thousands of verified renters actively looking' },
  { icon: 'dollar-sign' as const, text: 'No listing fees — free to post and manage' },
  { icon: 'zap' as const, text: 'Smart AI matching connects your listings to ideal tenants' },
  { icon: 'bell' as const, text: 'Instant notifications when renters show interest' },
];

const STATES: Array<{ v: string; l: string }> = [
  ['AL','Alabama'],['AK','Alaska'],['AZ','Arizona'],['AR','Arkansas'],['CA','California'],
  ['CO','Colorado'],['CT','Connecticut'],['DE','Delaware'],['DC','District of Columbia'],['FL','Florida'],
  ['GA','Georgia'],['HI','Hawaii'],['ID','Idaho'],['IL','Illinois'],['IN','Indiana'],
  ['IA','Iowa'],['KS','Kansas'],['KY','Kentucky'],['LA','Louisiana'],['ME','Maine'],
  ['MD','Maryland'],['MA','Massachusetts'],['MI','Michigan'],['MN','Minnesota'],['MS','Mississippi'],
  ['MO','Missouri'],['MT','Montana'],['NE','Nebraska'],['NV','Nevada'],['NH','New Hampshire'],
  ['NJ','New Jersey'],['NM','New Mexico'],['NY','New York'],['NC','North Carolina'],['ND','North Dakota'],
  ['OH','Ohio'],['OK','Oklahoma'],['OR','Oregon'],['PA','Pennsylvania'],['RI','Rhode Island'],
  ['SC','South Carolina'],['SD','South Dakota'],['TN','Tennessee'],['TX','Texas'],['UT','Utah'],
  ['VT','Vermont'],['VA','Virginia'],['WA','Washington'],['WV','West Virginia'],['WI','Wisconsin'],['WY','Wyoming'],
].map(([v, n]) => ({ v, l: `${n} (${v})` }));

export default function WebAgentOnboardingScreen() {
  const nav = useNavigation<any>();
  const { user, updateUser } = useAuth();

  const [state, setState] = useState('NY');
  const [license, setLicense] = useState('');
  const [agency, setAgency] = useState('');
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const onPickFile = () => {
    if (Platform.OS !== 'web') {
      notify('License upload from web is coming soon — submit it from the mobile app for now.');
      return;
    }
    fileInputRef.current?.click();
  };

  const onFileChosen = async (e: any) => {
    const file: File | undefined = e?.target?.files?.[0];
    if (!file || !user) return;
    if (file.size > 10 * 1024 * 1024) {
      notify('File is too large — max 10 MB');
      e.target.value = '';
      return;
    }
    if (!/^(image\/(png|jpeg|jpg|webp|heic)|application\/pdf)$/i.test(file.type)) {
      notify('Please upload an image or PDF');
      e.target.value = '';
      return;
    }
    setUploading(true);
    try {
      const url = await uploadAgentLicenseDocument(user.id, file, file.name);
      await updateUser({ licenseDocumentUrl: url } as any);
      notify('License document uploaded');
    } catch (err: any) {
      notify(err?.message || 'Upload failed');
    } finally {
      setUploading(false);
      if (e?.target) e.target.value = '';
    }
  };

  useEffect(() => {
    if (!user) return;
    if (user.licenseState) setState(user.licenseState);
    if (user.licenseNumber) setLicense(user.licenseNumber);
    if (user.brokerageName || user.agencyName) setAgency(user.brokerageName || user.agencyName || '');
  }, [user?.id]);

  const verStatus = user?.licenseVerificationStatus || 'unverified';
  const verified = !!user?.licenseVerified || verStatus === 'verified';
  const pending = verStatus === 'pending' || verStatus === 'manual_review';
  const failed = verStatus === 'failed';
  const hasDoc = !!user?.licenseDocumentUrl;

  const onContinue = async () => {
    if (saving) return;
    if (!license.trim()) {
      notify('Please enter your license number');
      return;
    }
    setSaving(true);
    try {
      const updates: any = {
        licenseState: state,
        licenseNumber: license.trim(),
        brokerageName: agency.trim() || undefined,
        hasCompletedHostOnboarding: true,
      };
      if (!verified && verStatus === 'unverified') {
        updates.licenseVerificationStatus = 'pending';
      }
      await updateUser(updates);
      try { nav.navigate('WebAgentDashboard' as any); } catch { /* no-op */ }
    } catch (e: any) {
      notify(e?.message || 'Could not save your details');
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: A.bg2 }}>
        <ActivityIndicator color={A.primary} />
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: A.bg2, alignItems: 'center', justifyContent: 'center', minHeight: '100%' as any }}>
      <ScrollView contentContainerStyle={{ padding: 24, alignItems: 'center', flexGrow: 1, justifyContent: 'center' }} style={{ flex: 1, alignSelf: 'stretch' }}>
        <View style={s.container}>
          <Text style={s.step}>STEP 2 OF 4</Text>

          <View style={{ alignItems: 'center', marginBottom: 32 }}>
            <View style={s.iconBadge}><Feather name="award" size={28} color="#F59E0B" /></View>
            <Text style={{ fontSize: 24, fontWeight: '800', color: A.ink, marginBottom: 8 }}>Agent Details</Text>
            <Sub style={{ textAlign: 'center' }}>Verify your credentials to build trust with renters.</Sub>
          </View>

          {verified ? (
            <View style={[s.statusBanner, { backgroundColor: 'rgba(62,207,142,0.12)' }]}>
              <Feather name="check-circle" size={18} color="#1E9B5F" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#1E9B5F' }}>License Verified</Text>
            </View>
          ) : pending ? (
            <View style={[s.statusBanner, { backgroundColor: 'rgba(245,158,11,0.12)' }]}>
              <Feather name="clock" size={18} color="#B45309" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#B45309' }}>License Under Review</Text>
            </View>
          ) : failed ? (
            <View style={[s.statusBanner, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
              <Feather name="x-circle" size={18} color="#B91C1C" />
              <Text style={{ fontSize: 14, fontWeight: '700', color: '#B91C1C' }}>License Verification Failed — Re-submit Below</Text>
            </View>
          ) : (
            <View style={[s.statusBanner, { backgroundColor: 'rgba(100,116,139,0.10)' }]}>
              <Feather name="info" size={18} color={A.ink2} />
              <Text style={{ fontSize: 14, fontWeight: '700', color: A.ink2 }}>License Not Yet Verified</Text>
            </View>
          )}

          <Text style={s.label}>Licensing State</Text>
          <Pressable style={s.input} onPress={() => setOpen(!open)}>
            <Text style={{ fontSize: 15, color: A.ink, flex: 1 }}>{STATES.find((x) => x.v === state)?.l || state}</Text>
            <Feather name={open ? 'chevron-up' : 'chevron-down'} size={16} color={A.ink2} />
          </Pressable>
          {open ? (
            <View style={s.dropdown}>
              {STATES.map((st) => (
                <Pressable key={st.v} style={s.dropItem} onPress={() => { setState(st.v); setOpen(false); }}>
                  <Text style={{ fontSize: 14, color: A.ink }}>{st.l}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}

          <Text style={[s.label, { marginTop: 16 }]}>License Number</Text>
          <TextInput
            value={license}
            onChangeText={setLicense}
            placeholder="e.g. NY-12345678"
            placeholderTextColor={A.ink4}
            style={s.input}
          />
          <Small style={{ marginTop: 6, marginBottom: 24 }}>Enter your license number exactly as it appears on your license</Small>

          <Text style={s.label}>Agency / Brokerage</Text>
          <TextInput
            value={agency}
            onChangeText={setAgency}
            placeholder="e.g. RE/MAX Metro"
            placeholderTextColor={A.ink4}
            style={[s.input, { marginBottom: 24 }]}
          />

          <Text style={s.label}>License Document</Text>
          {hasDoc ? (
            <View style={[s.uploadBox, s.uploadBoxDone]}>
              <Feather name="check-circle" size={28} color={A.success} style={{ marginBottom: 10 }} />
              <Text style={{ fontSize: 15, fontWeight: '700', color: A.success, marginBottom: 4 }}>License uploaded</Text>
              <Small>Photo or PDF on file — speeds up verification</Small>
            </View>
          ) : (
            <Pressable style={s.uploadBox} onPress={onPickFile} disabled={uploading}>
              {uploading ? (
                <>
                  <ActivityIndicator color={A.primary} style={{ marginBottom: 10 }} />
                  <Text style={{ fontSize: 15, fontWeight: '700', color: A.ink, marginBottom: 4 }}>Uploading…</Text>
                  <Small>Hang tight, this only takes a moment</Small>
                </>
              ) : (
                <>
                  <Feather name="upload-cloud" size={26} color={A.ink3} style={{ marginBottom: 10 }} />
                  <Text style={{ fontSize: 15, fontWeight: '700', color: A.ink, marginBottom: 4 }}>Upload license</Text>
                  <Small>Photo or PDF — Optional but speeds up verification</Small>
                </>
              )}
            </Pressable>
          )}
          {Platform.OS === 'web' ? (
            // eslint-disable-next-line react/no-unknown-property
            <input
              ref={fileInputRef as any}
              type="file"
              accept="image/png,image/jpeg,image/jpg,image/webp,image/heic,application/pdf"
              onChange={onFileChosen}
              style={{ display: 'none' }}
            />
          ) : null}

          <Btn label={saving ? 'Saving…' : 'Continue'} onPress={onContinue} full style={{ marginTop: 32, paddingVertical: 14 }} />

          <View style={{ marginTop: 32, paddingTop: 32, borderTopWidth: 1, borderTopColor: A.line }}>
            <Text style={{ fontSize: 18, fontWeight: '700', color: A.ink, textAlign: 'center', marginBottom: 20 }}>Why list on Rhome?</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {BENEFITS.map((b) => (
                <View key={b.text} style={{ width: '50%', alignItems: 'center', padding: 8, gap: 8 }}>
                  <View style={s.benIcon}><Feather name={b.icon} size={18} color="#6C63FF" /></View>
                  <Text style={{ fontSize: 13, color: A.ink, textAlign: 'center', lineHeight: 18, fontWeight: '500' }}>{b.text}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { width: '100%', maxWidth: 480, backgroundColor: A.bg, borderRadius: R.lg, padding: 40, ...(Platform.OS === 'web' ? ({ boxShadow: '0 4px 16px rgba(15,23,42,0.06)' } as any) : {}) },
  step: { textAlign: 'center', marginBottom: 32, fontSize: 12, fontWeight: '700', color: A.ink2, letterSpacing: 1 },
  iconBadge: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(245,158,11,0.12)', marginBottom: 16 },
  statusBanner: { marginBottom: 32, padding: 16, borderRadius: R.md, flexDirection: 'row', alignItems: 'center', gap: 12 },
  label: { fontSize: 14, fontWeight: '700', color: A.ink, marginBottom: 8 },
  input: { width: '100%', paddingHorizontal: 16, paddingVertical: 12, borderRadius: R.sm, borderWidth: 1, borderColor: A.line, backgroundColor: A.bg, fontSize: 15, color: A.ink, flexDirection: 'row', alignItems: 'center' },
  dropdown: { borderWidth: 1, borderColor: A.line, borderRadius: R.sm, backgroundColor: A.bg, marginTop: 4, marginBottom: 8 },
  dropItem: { padding: 12, borderBottomWidth: 1, borderBottomColor: A.lineLight },
  uploadBox: { borderWidth: 2, borderColor: A.line, borderRadius: R.md, padding: 32, alignItems: 'center', backgroundColor: A.bg, ...(Platform.OS === 'web' ? ({ borderStyle: 'dashed' as any } as any) : { borderStyle: 'dashed' }) },
  uploadBoxDone: { borderColor: A.success, backgroundColor: 'rgba(62,207,142,0.08)' },
  benIcon: { width: 40, height: 40, borderRadius: 20, backgroundColor: 'rgba(108,99,255,0.12)', alignItems: 'center', justifyContent: 'center' },
});
