/**
 * CTO-69 (Dec 14 2026): the company public profile used to be a hardcoded demo company (made-up name, rating, review
 * count, verification ticks and neighborhoods) for every company account. It now shows and saves
 * the signed-in company's own data. Ratings and verification are not shown until there is real data behind them.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, ActivityIndicator } from 'react-native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, H1, H3, H4, Sub, Small, Avatar, Chip, C } from './_shell';
import { useAuth } from '../../../contexts/AuthContext';

const splitList = (s: string) => s.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 20);
const initialsOf = (s: string) => (s.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('') || 'C').toUpperCase();

export default function WebCompanyProfileScreen() {
  const { user, updateUser } = useAuth();
  const pd: any = (user as any)?.profileData || {};
  const [name, setName] = useState('');
  const [bio, setBio] = useState('');
  const [specialties, setSpecialties] = useState('');
  const [areas, setAreas] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!user) return;
    setName((user as any).companyName || user.name || '');
    setBio(pd.companyBio || '');
    setSpecialties(Array.isArray(pd.companySpecialties) ? pd.companySpecialties.join(', ') : '');
    setAreas(Array.isArray(pd.companyServiceAreas) ? pd.companyServiceAreas.join(', ') : '');
  }, [user?.id]);

  const specialtyList = useMemo(() => splitList(specialties), [specialties]);
  const areaList = useMemo(() => splitList(areas), [areas]);

  const save = async () => {
    if (!user || saving) return;
    setSaving(true);
    try {
      await updateUser({
        companyName: name.trim() || undefined,
        profileData: { ...pd, companyBio: bio.trim().slice(0, 1000), companySpecialties: specialtyList, companyServiceAreas: areaList },
      } as any);
      notify('Profile saved');
    } catch (e: any) {
      notify(e?.message || 'Could not save your profile');
    } finally {
      setSaving(false);
    }
  };

  if (!user) {
    return (
      <CompanyShell activeKey="WebCompanyProfile">
        <View style={{ padding: 60, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
      </CompanyShell>
    );
  }

  const input = { padding: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink } as const;
  return (
    <CompanyShell activeKey="WebCompanyProfile">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Public Profile</H1>
          <Sub style={{ marginTop: 8 }}>How renters see your company on Rhome</Sub>
        </View>
        <Btn label={saving ? 'Saving…' : 'Save Changes'} onPress={save} />
      </View>

      <Card style={{ marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 }}>
          <Avatar initials={initialsOf(name || user.name || '')} color={C.primary} size={64} />
          <View style={{ flex: 1 }}>
            <H4 style={{ marginBottom: 6 }}>Company name</H4>
            <TextInput value={name} onChangeText={setName} placeholder="Your company name" placeholderTextColor={C.ink4} style={input} accessibilityLabel="Company name" />
          </View>
        </View>
        <H4 style={{ marginBottom: 8 }}>Bio</H4>
        <TextInput
          value={bio}
          onChangeText={setBio}
          multiline
          placeholder="Tell renters about your company"
          placeholderTextColor={C.ink4}
          style={[input, { minHeight: 96, lineHeight: 20 }]}
          accessibilityLabel="Company bio"
        />
      </Card>

      <Card style={{ marginBottom: 16 }}>
        <H3 style={{ marginBottom: 8 }}>Specialties</H3>
        <Small style={{ marginBottom: 8 }}>Separate with commas</Small>
        <TextInput value={specialties} onChangeText={setSpecialties} placeholder="e.g. Pet-friendly, Long-term leases" placeholderTextColor={C.ink4} style={input} accessibilityLabel="Specialties" />
        {specialtyList.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {specialtyList.map((s) => <Chip key={s} label={s} />)}
          </View>
        ) : null}
      </Card>

      <Card>
        <H3 style={{ marginBottom: 8 }}>Service areas</H3>
        <Small style={{ marginBottom: 8 }}>New York City neighborhoods, separated with commas</Small>
        <TextInput value={areas} onChangeText={setAreas} placeholder="e.g. Harlem, Astoria" placeholderTextColor={C.ink4} style={input} accessibilityLabel="Service areas" />
        {areaList.length ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 }}>
            {areaList.map((n) => <Chip key={n} label={n} />)}
          </View>
        ) : null}
        <Text style={{ marginTop: 12, fontSize: 12, color: C.ink3 }}>Ratings and verification appear here once they are real.</Text>
      </Card>
    </CompanyShell>
  );
}
