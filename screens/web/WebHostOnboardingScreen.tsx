import { fetchMyUserRow } from '../../lib/publicColumns';
import { clearPendingLiveInHostOnboarding } from '../../utils/roommateForMyPlace';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Btn } from './host/_shell';
import { useAuth } from '../../contexts/AuthContext';
import {
  HOST_LISTING_ROLES,
  listingRoleFromSettings,
  saveHostListingRole,
  storedHostTypeForRole,
  type HostListingRole,
  isHostListingRoleComingSoon,
  HOST_ROLE_COMING_SOON_LABEL,
} from '../../utils/signupHostRoles';
import { supabase } from '../../lib/supabase';
import { requestListingWalkScore } from '../../services/listingWalkScore';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { HostRolePicker } from '../../components/host/HostRolePicker';

import { palette } from '../../constants/tokens';
const C = {
  bg: '#FFFFFF', ink: '#0F172A', ink2: '#334155', ink3: '#64748B',
  primary: palette.coral, primaryLight: '#FFEEEE', line: '#E2E8F0', danger: '#EF4444',
  success: '#10B981', successLight: '#ECFDF5',
};

// Dec 27 2026 (Errol): four host roles from the shared metadata (same list as native HostTypeSelectScreen).
const TYPES = HOST_LISTING_ROLES.map((r) => ({ key: r.key, emoji: r.badge.charAt(0), title: r.title, sub: r.description, comingSoon: r.comingSoon }));
type HostType = HostListingRole;

const ROOM_TYPES = ['Entire place', 'Private room', 'Shared room'];

const TOTAL_STEPS = 4;

type State = {
  // Step 1
  hostType: HostType;
  license: string;
  // Step 2
  fullName: string;
  bio: string;
  // Step 3
  title: string;
  address: string;
  city: string;
  rent: string;
  bedrooms: string;
  bathrooms: string;
  roomType: string;
};

const EMPTY: State = {
  hostType: 'live_in_host', license: '',
  fullName: '', bio: '',
  title: '', address: '', city: '', rent: '', bedrooms: '1', bathrooms: '1', roomType: 'Entire place',
};

export default function WebHostOnboardingScreen() {
  const { width } = useWindowDimensions();
  const narrow = width < 768;
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [step, setStep] = useState(1);
  const [s, setS] = useState<State>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listingId, setListingId] = useState<string | null>(null);

  const set = (patch: Partial<State>) => setS((prev) => ({ ...prev, ...patch }));

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    try {
      // Own row through the RPC: after draft 24 a column select of full_name is denied even for your own row; agent_license_number is not a users column (license_number is).
      const { data } = await fetchMyUserRow();
      if (data) {
        const savedHt = (data as any).host_type;
        const ht: HostType = listingRoleFromSettings((data as any).privacy_settings)
          ?? (savedHt === 'agent' || savedHt === 'company' || savedHt === 'landlord' ? savedHt : 'live_in_host');
        const licenseValue =
          ht === 'agent' ? ((data as any).license_number ?? '')
          : ht === 'company' ? ((data as any).company_name ?? '')
          : '';
        set({
          hostType: ht,
          license: licenseValue,
          fullName: (data as any).full_name ?? '',
          bio: (data as any).bio ?? '',
        });
      }

      // Resume the user's existing inactive draft listing if one exists,
      // so step 3 updates it instead of creating duplicates.
      const { data: draft } = await supabase
        .from('listings')
        .select('id, title, address, city, rent, bedrooms, bathrooms, room_type')
        .eq('host_id', user.id)
        .eq('is_active', false)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (draft?.id) {
        setListingId(draft.id);
        set({
          title: (draft as any).title ?? '',
          address: (draft as any).address ?? '',
          city: (draft as any).city ?? '',
          rent: (draft as any).rent != null ? String((draft as any).rent) : '',
          bedrooms: (draft as any).bedrooms != null ? String((draft as any).bedrooms) : '1',
          bathrooms: (draft as any).bathrooms != null ? String((draft as any).bathrooms) : '1',
          roomType: (draft as any).room_type ?? 'Entire place',
        });
      }
    } catch {/* keep defaults */}
    finally { setLoading(false); }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const stepValid = useMemo(() => {
    if (step === 1) {
      if (s.hostType === 'agent' && !s.license.trim()) return false;
      if (s.hostType === 'company' && !s.license.trim()) return false;
      return true;
    }
    if (step === 2) return s.fullName.trim().length >= 2;
    if (step === 3) {
      const r = parseInt(s.rent, 10);
      return s.title.trim().length >= 3 && s.address.trim().length >= 3 && Number.isFinite(r) && r > 0;
    }
    return true;
  }, [step, s]);

  const back = () => {
    if (step === 1) { try { navigation.goBack(); } catch {} return; }
    setStep((n) => n - 1);
    setError(null);
  };

  const persistStep = async (): Promise<boolean> => {
    if (!user) { try { navigation.navigate('WebSignUp' as any); } catch {} return false; }
    if (step === 1) {
      if (isHostListingRoleComingSoon(s.hostType)) {
        setError(`${HOST_ROLE_COMING_SOON_LABEL}: Licensed Agent and Management Company accounts aren't open yet. Choose Live-in Host or Landlord / Owner.`);
        return false;
      }
      // Always clear the inverse field so switching host types doesn't leave stale data.
      const trimmed = s.license.trim();
      // host_type and role are server-controlled (locked columns): the RPC validates the change.
      // Roles save 1-to-1 to host_type (individual / landlord / agent / company); the role is also remembered on the account.
      await saveHostListingRole(user.id, s.hostType);
      const updates: any = {
        company_name: s.hostType === 'company' ? (trimmed || null) : null,
        license_number: s.hostType === 'agent' ? (trimmed || null) : null,
      };
      const { error: e } = await supabase.from('users').update(updates).eq('id', user.id);
      if (e) throw e;
      return true;
    }
    if (step === 2) {
      // Send bio explicitly (null when cleared) so users can wipe an old bio.
      const updates: any = {
        full_name: s.fullName.trim(),
        bio: s.bio.trim() ? s.bio.trim() : null,
      };
      const { error: e } = await supabase.from('users').update(updates).eq('id', user.id);
      if (e) throw e;
      return true;
    }
    if (step === 3) {
      const payload: any = {
        host_id: user.id,
        title: s.title.trim(),
        address: s.address.trim(),
        rent: parseInt(s.rent, 10),
        bedrooms: parseInt(s.bedrooms, 10) || 1,
        bathrooms: parseInt(s.bathrooms, 10) || 1,
        room_type: s.roomType,
        is_active: false,
      };
      if (s.city.trim()) payload.city = s.city.trim();
      if (listingId) {
        const { error: e } = await supabase.from('listings').update(payload).eq('id', listingId).eq('host_id', user.id);
        if (e) throw e;
        requestListingWalkScore(listingId);
      } else {
        const { data, error: e } = await supabase.from('listings').insert(payload).select('id').single();
        if (e) throw e;
        if (data?.id) setListingId(data.id);
        requestListingWalkScore(data?.id);
      }
      return true;
    }
    return true;
  };

  const next = async () => {
    if (saving || !stepValid) return;
    setSaving(true); setError(null);
    try {
      const ok = await persistStep();
      if (!ok) return;
      if (step < TOTAL_STEPS) setStep((n) => n + 1);
    } catch (e: any) {
      setError(e?.message || 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const finish = (target: 'dashboard' | 'listing') => {
    void clearPendingLiveInHostOnboarding();
    try {
      if (target === 'listing' && listingId) {
        navigation.navigate('WebHostListingDetail' as any, { listingId });
      } else {
        navigation.navigate('WebHostDashboard' as any);
      }
    } catch {/* no-op */}
  };

  const titleFor = step === 1 ? 'What type of host are you?'
    : step === 2 ? 'Tell renters about you'
    : step === 3 ? 'Add your first property'
    : 'You\'re all set';

  // Dec 27 2026 (Errol): step 1 (host role selection) uses Designer Option 2 "Split NYC" on every surface.
  if (step === 1 && !loading) {
    const roleSelected: HostListingRole | null = isHostListingRoleComingSoon(s.hostType) ? null : s.hostType;
    return (
      <HostRolePicker
        selected={roleSelected}
        onSelect={(role) => { if (!isHostListingRoleComingSoon(role)) set({ hostType: role }); }}
        onContinue={next}
        onBack={back}
        saving={saving}
      >
        {s.hostType === 'agent' || s.hostType === 'company' ? (
          <View>
            <Text style={st.lbl}>{s.hostType === 'agent' ? 'License Number' : 'Company Name'}</Text>
            <TextInput value={s.license} onChangeText={(v) => set({ license: v })} placeholder={s.hostType === 'agent' ? 'Your NY license number' : 'Your company name'} placeholderTextColor={C.ink3} style={st.input} />
          </View>
        ) : null}
        {error ? <Text style={{ color: C.danger, fontSize: 14 }}>{error}</Text> : null}
      </HostRolePicker>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#F2F3F5' }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[st.split, narrow && { flexDirection: 'column' }]}>
        <View style={st.left}>
          <View style={st.form}>
            <View style={{ marginBottom: 24 }}><WebBrandLogo height={40} /></View>

            <View style={st.steps}>
              {[1,2,3,4].map((n) => (
                <View key={n} style={[st.step, n <= step && st.stepDone]} />
              ))}
            </View>

            <Text style={st.h1}>List your property</Text>
            <Text style={st.lead}>Step {step} of {TOTAL_STEPS}: {titleFor}</Text>

            {loading ? (
              <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
            ) : (
              <>
                {step === 1 && (
                  <View style={{ gap: 14, marginBottom: 24 }}>
                    {TYPES.map((t) => {
                      const sel = s.hostType === t.key;
                      return (
                        <Pressable key={t.key} disabled={t.comingSoon} accessibilityRole="radio" accessibilityState={{ checked: sel, disabled: t.comingSoon }} accessibilityLabel={t.comingSoon ? `${t.title}, ${HOST_ROLE_COMING_SOON_LABEL}` : t.title} onPress={() => { if (!t.comingSoon) set({ hostType: t.key }); }} style={[st.typeCard, sel && { borderColor: C.primary, backgroundColor: C.primaryLight, borderWidth: 2 }, t.comingSoon && { opacity: 0.6 }]}>
                          <View style={st.typeBadge}><Text style={{ fontSize: 16, fontWeight: '800', color: C.primary }}>{t.emoji}</Text></View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <Text style={st.typeTitle}>{t.title}</Text>
                              {t.comingSoon ? (
                                <View style={st.comingSoonBadge} testID={`host-role-coming-soon-${t.key}`}>
                                  <Text style={st.comingSoonText}>{HOST_ROLE_COMING_SOON_LABEL}</Text>
                                </View>
                              ) : null}
                            </View>
                            <Text style={st.typeSub}>{t.sub}</Text>
                          </View>
                        </Pressable>
                      );
                    })}
                    {s.hostType === 'agent' || s.hostType === 'company' ? (
                    <View>
                      <Text style={st.lbl}>{s.hostType === 'agent' ? 'License Number' : 'Company Name'}</Text>
                      <TextInput value={s.license} onChangeText={(v) => set({ license: v })} placeholder={s.hostType === 'agent' ? 'Your NY license number' : 'Your company name'} placeholderTextColor={C.ink3} style={st.input} />
                    </View>
                    ) : null}
                  </View>
                )}

                {step === 2 && (
                  <View style={{ gap: 14, marginBottom: 24 }}>
                    <View>
                      <Text style={st.lbl}>Display name</Text>
                      <TextInput value={s.fullName} onChangeText={(v) => set({ fullName: v })} placeholder="How renters will see you" placeholderTextColor={C.ink3} style={st.input} />
                    </View>
                    <View>
                      <Text style={st.lbl}>Short intro (optional)</Text>
                      <TextInput value={s.bio} onChangeText={(v) => set({ bio: v })} placeholder="A line or two about you, your style, what you look for in a tenant" placeholderTextColor={C.ink3} multiline numberOfLines={4} style={[st.input, { minHeight: 100, textAlignVertical: 'top' as any, paddingTop: 12 }]} />
                    </View>
                    <Text style={{ fontSize: 14, color: C.ink3 }}>You can add a profile photo later from your dashboard.</Text>
                  </View>
                )}

                {step === 3 && (
                  <View style={{ gap: 14, marginBottom: 24 }}>
                    <View>
                      <Text style={st.lbl}>Listing title</Text>
                      <TextInput value={s.title} onChangeText={(v) => set({ title: v })} placeholder="e.g. Sunny 1BR in Williamsburg" placeholderTextColor={C.ink3} style={st.input} />
                    </View>
                    <View>
                      <Text style={st.lbl}>Address</Text>
                      <TextInput value={s.address} onChangeText={(v) => set({ address: v })} placeholder="Street address" placeholderTextColor={C.ink3} style={st.input} />
                    </View>
                    <View>
                      <Text style={st.lbl}>City</Text>
                      <TextInput value={s.city} onChangeText={(v) => set({ city: v })} placeholder="City" placeholderTextColor={C.ink3} style={st.input} />
                    </View>
                    <View style={{ flexDirection: narrow ? 'column' : 'row', gap: 12 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={st.lbl}>Monthly rent (USD)</Text>
                        <TextInput value={s.rent} onChangeText={(v) => set({ rent: v.replace(/[^0-9]/g, '') })} placeholder="2500" keyboardType="numeric" placeholderTextColor={C.ink3} style={st.input} />
                      </View>
                      <View style={{ width: 100 }}>
                        <Text style={st.lbl}>Beds</Text>
                        <TextInput value={s.bedrooms} onChangeText={(v) => set({ bedrooms: v.replace(/[^0-9]/g, '') })} keyboardType="numeric" placeholderTextColor={C.ink3} style={st.input} />
                      </View>
                      <View style={{ width: 100 }}>
                        <Text style={st.lbl}>Baths</Text>
                        <TextInput value={s.bathrooms} onChangeText={(v) => set({ bathrooms: v.replace(/[^0-9]/g, '') })} keyboardType="numeric" placeholderTextColor={C.ink3} style={st.input} />
                      </View>
                    </View>
                    <View>
                      <Text style={st.lbl}>Room type</Text>
                      {Platform.OS === 'web' ? (
                        <View style={st.input}>
                          <select value={s.roomType} onChange={(e: any) => set({ roomType: e.target.value })} style={{ border: 'none', backgroundColor: 'transparent', width: '100%', font: 'inherit', color: C.ink, outline: 'none' } as any}>
                            {ROOM_TYPES.map((y) => <option key={y} value={y}>{y}</option>)}
                          </select>
                        </View>
                      ) : (
                        <Text style={[st.input, { color: C.ink2 }]}>{s.roomType}</Text>
                      )}
                    </View>
                    <Text style={{ fontSize: 14, color: C.ink3 }}>This creates a draft listing. Add photos and publish from the dashboard when you're ready.</Text>
                  </View>
                )}

                {step === 4 && (
                  <View style={{ gap: 14, marginBottom: 24 }}>
                    <View style={st.summary}>
                      <Text style={st.sumRow}>Host type: <Text style={st.sumVal}>{TYPES.find((t) => t.key === s.hostType)?.title}</Text></Text>
                      {s.fullName ? <Text style={st.sumRow}>Display name: <Text style={st.sumVal}>{s.fullName}</Text></Text> : null}
                      {s.title ? <Text style={st.sumRow}>First listing: <Text style={st.sumVal}>{s.title}</Text></Text> : null}
                      {s.address ? <Text style={st.sumRow}>Address: <Text style={st.sumVal}>{s.address}{s.city ? `, ${s.city}` : ''}</Text></Text> : null}
                      {s.rent ? <Text style={st.sumRow}>Rent: <Text style={st.sumVal}>${s.rent}/mo</Text></Text> : null}
                    </View>
                    <View style={st.callout}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 4 }}>What's next</Text>
                      <Text style={{ fontSize: 14, color: C.ink2, lineHeight: 18 }}>Add photos to your draft listing and publish it from your dashboard. Verifying your identity unlocks the trusted host badge and higher placement.</Text>
                    </View>
                  </View>
                )}

                {error ? <Text style={{ color: C.danger, marginBottom: 12, fontSize: 14 }}>{error}</Text> : null}

                {step < TOTAL_STEPS ? (
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Btn label="Back" variant="outline" full onPress={back} style={{ flex: 1 }} />
                    <Btn label={saving ? 'Saving…' : (step === TOTAL_STEPS - 1 ? 'Review' : 'Continue')} full onPress={next} disabled={!stepValid || saving} style={{ flex: 1 }} />
                  </View>
                ) : (
                  <View style={{ flexDirection: 'row', gap: 12 }}>
                    <Btn label="Edit listing" variant="outline" full onPress={() => finish('listing')} style={{ flex: 1 }} disabled={!listingId} />
                    <Btn label="Go to dashboard" full onPress={() => finish('dashboard')} style={{ flex: 1 }} />
                  </View>
                )}
              </>
            )}
          </View>
        </View>

        {narrow ? null : <View style={st.right}>
          <View style={{ alignItems: 'center', maxWidth: 320 }}>
            <View style={st.heroOrb}><Text style={{ fontSize: 56, color: '#111111', fontWeight: '900' }}>R</Text></View>
            <Text style={st.rTitle}>Share Your Space</Text>
            <Text style={st.rSub}>List your property and find responsible tenants or roommates quickly</Text>
          </View>
        </View>}
      </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  split: { flexDirection: 'row', minHeight: '100vh' as any, backgroundColor: '#F2F3F5' },
  left: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#F2F3F5' },
  form: { width: '100%' as any, maxWidth: 480 },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 24 },
  steps: { flexDirection: 'row', gap: 8, marginBottom: 32 },
  step: { flex: 1, height: 4, backgroundColor: C.line, borderRadius: 2 },
  stepDone: { backgroundColor: C.primary },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  lead: { fontSize: 16, color: C.ink2, marginBottom: 28 },
  comingSoonBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: '#EEF0F3', borderWidth: 1, borderColor: '#D9DCE1' },
  comingSoonText: { fontSize: 14, fontWeight: '700', color: '#4A4F55' },
  typeCard: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 18, borderRadius: 16, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff' },
  typeBadge: { width: 44, height: 44, borderRadius: 22, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  typeTitle: { fontSize: 15, fontWeight: '700', color: C.ink, marginBottom: 4 },
  typeSub: { fontSize: 14, color: C.ink3 },
  lbl: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 16, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  summary: { padding: 18, borderRadius: 16, backgroundColor: C.successLight, borderWidth: 1, borderColor: '#A7F3D0', gap: 8 },
  sumRow: { fontSize: 14, color: C.ink2 },
  sumVal: { color: C.ink, fontWeight: '700' },
  callout: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: '#E4E6EB', backgroundColor: '#FFFFFF' },
  right: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#F2F3F5', borderLeftWidth: 1, borderLeftColor: '#E4E6EB' },
  heroOrb: { width: 120, height: 120, borderRadius: 60, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)', alignItems: 'center', justifyContent: 'center', marginBottom: 24 },
  rTitle: { fontSize: 28, fontWeight: '800', color: '#111111', marginBottom: 14, textAlign: 'center' },
  rSub: { fontSize: 16, color: '#111111', lineHeight: 24, textAlign: 'center' },
});
