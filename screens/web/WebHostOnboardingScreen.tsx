import { fetchMyUserRow } from '../../lib/publicColumns';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useNavigation, useIsFocused } from '@react-navigation/native';
import { BackHandler } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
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
import { HostShell } from './host/_shell';
import { B6, B6_DISPLAY, B6_BODY } from '../../components/host/batch6Tokens';
import { Feather } from '@expo/vector-icons';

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

type NativeContinuation = {
  role: HostListingRole;
  onBack: () => void;
  onFinish: (target: 'dashboard' | 'listing', listingId: string | null, profile: { name: string; bio: string }) => Promise<void>;
};

export default function WebHostOnboardingScreen({ nativeContinuation }: { nativeContinuation?: NativeContinuation } = {}) {
  const { width } = useWindowDimensions();
  const narrow = width < 768;
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const [step, setStep] = useState(nativeContinuation ? 2 : 1);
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
        const ht: HostType = nativeContinuation?.role ?? listingRoleFromSettings((data as any).privacy_settings)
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
    if (nativeContinuation && step === 2) { nativeContinuation.onBack(); return; }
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

  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  useEffect(() => {
    if (!nativeContinuation || Platform.OS === 'web' || !focused) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) back();
      return true;
    });
    return () => sub.remove();
  });

  const finish = (target: 'dashboard' | 'listing') => {
    if (nativeContinuation) {
      if (saving) return;
      setSaving(true);
      setError(null);
      nativeContinuation.onFinish(target, listingId, { name: s.fullName.trim(), bio: s.bio.trim() })
        .catch((e: any) => setError(e?.message || 'Could not save. Please try again.'))
        .finally(() => setSaving(false));
      return;
    }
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

  const desktop = width >= 1024;
  const bedsDisplay = s.bedrooms === '0' ? 'Studio' : s.bedrooms;
  const stepName = step === 2 ? 'Host profile' : step === 3 ? 'First listing' : 'Review';
  const progress = (
    <View style={ob.progressHead}>
      <Text style={ob.stepBadge}>Step {step} of {TOTAL_STEPS}</Text>
      <Text style={ob.stepName}>{stepName}</Text>
    </View>
  );
  const bar = (
    <View style={ob.track} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: TOTAL_STEPS, now: step }}>
      <View style={[ob.fill, { width: ((step / TOTAL_STEPS) * 100 + '%') as any }]} />
    </View>
  );
  const buttons = (continueLabel: string) => (
    <View style={ob.btnRow}>
      <Pressable onPress={back} accessibilityRole="button" style={[ob.btn, ob.btnOutline]}><Text style={ob.btnText}>Back</Text></Pressable>
      <Pressable onPress={next} disabled={!stepValid || saving} accessibilityRole="button" accessibilityState={{ disabled: !stepValid || saving }} style={[ob.btn, ob.btnCoral, (!stepValid || saving) && { opacity: 0.5 }]}>
        <Text style={ob.btnText}>{saving ? 'Saving…' : continueLabel}</Text>
      </Pressable>
    </View>
  );

  const profileCard = (
    <View style={ob.card} testID="host-onboarding-profile">
      {progress}
      {bar}
      <Text style={ob.h2}>Tell renters who you are</Text>
      <View>
        <Text style={ob.lbl}>Display name (required)</Text>
        <TextInput value={s.fullName} onChangeText={(v) => set({ fullName: v })} placeholder="How renters will see you" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="Display name" />
      </View>
      <View>
        <Text style={ob.lbl}>Short intro (optional)</Text>
        <TextInput value={s.bio} onChangeText={(v) => set({ bio: v })} placeholder="A line or two about you" placeholderTextColor={B6.muted} multiline style={[ob.input, { minHeight: 72, paddingTop: 12, textAlignVertical: 'top' as any }]} accessibilityLabel="Short intro" />
      </View>
      <Text style={ob.hint}>You can add a profile photo later from your dashboard.</Text>
    </View>
  );

  const listingFields = (preview: boolean) => (
    <>
      <View>
        <Text style={ob.lbl}>Listing title</Text>
        <TextInput value={s.title} onChangeText={(v) => set({ title: v })} placeholder="e.g. Sunny Studio in Fort Greene" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="Listing title" />
      </View>
      {!preview ? (
        <>
          <View>
            <Text style={ob.lbl}>Address</Text>
            <TextInput value={s.address} onChangeText={(v) => set({ address: v })} placeholder="Street address" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="Address" />
          </View>
          <View>
            <Text style={ob.lbl}>City</Text>
            <TextInput value={s.city} onChangeText={(v) => set({ city: v })} placeholder="City" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="City" />
          </View>
        </>
      ) : null}
      <View testID="host-onboarding-rent-beds" style={width < 360 ? { flexDirection: 'column', gap: 12 } : { flexDirection: 'row', gap: 12 }}>
        <View style={width < 360 ? { width: '100%' } : { flex: 1 }}>
          <Text style={ob.lbl}>Monthly rent (USD)</Text>
          <TextInput value={s.rent ? '$' + Number(s.rent).toLocaleString() : ''} onChangeText={(v) => set({ rent: v.replace(/[^0-9]/g, '') })} placeholder="$2,500" keyboardType="numeric" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="Monthly rent" />
        </View>
        <View style={width < 360 ? { width: '100%' } : { flex: 1 }}>
          <Text style={ob.lbl}>Beds</Text>
          <TextInput value={bedsDisplay} onChangeText={(v) => set({ bedrooms: /studio/i.test(v) ? '0' : v.replace(/[^0-9]/g, '') })} placeholder="Studio" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="Beds" />
        </View>
      </View>
      {!preview ? (
        <>
          <View>
            <Text style={ob.lbl}>Baths</Text>
            <TextInput value={s.bathrooms} onChangeText={(v) => set({ bathrooms: v.replace(/[^0-9.]/g, '') })} keyboardType="numeric" placeholderTextColor={B6.muted} style={ob.input} accessibilityLabel="Baths" />
          </View>
          <View>
            <Text style={ob.lbl}>Room type</Text>
            <View style={ob.chips}>
              {ROOM_TYPES.map((y) => (
                <Pressable key={y} onPress={() => set({ roomType: y })} accessibilityRole="radio" accessibilityState={{ checked: s.roomType === y }} style={[ob.chip, s.roomType === y && ob.chipOn]}>
                  <Text style={[ob.chipText, s.roomType === y && ob.chipTextOn]}>{y}</Text>
                </Pressable>
              ))}
            </View>
          </View>
          <Text style={ob.hint}>This creates a draft listing. Add photos and publish from the dashboard when you're ready.</Text>
        </>
      ) : null}
    </>
  );

  const nextCard = (
    <View style={ob.card} testID="host-onboarding-next-listing">
      <View style={ob.progressHead}>
        <Text style={ob.stepBadge}>Next: Step 3</Text>
        <Text style={ob.stepName}>First listing</Text>
      </View>
      <Text style={ob.h2}>Add your first NYC listing</Text>
      {listingFields(true)}
      {buttons('Continue')}
    </View>
  );

  const listingCard = (
    <View style={ob.card} testID="host-onboarding-listing">
      {progress}
      {bar}
      <Text style={ob.h2}>Add your first NYC listing</Text>
      {listingFields(false)}
      {buttons('Review')}
    </View>
  );

  const reviewCard = (
    <View style={ob.card} testID="host-onboarding-review">
      {progress}
      {bar}
      <Text style={ob.h2}>Review your details</Text>
      <Text style={ob.row}>Host type: <Text style={ob.rowVal}>{s.hostType === 'live_in_host' ? 'Live-in host' : TYPES.find((t) => t.key === s.hostType)?.title}</Text></Text>
      {s.fullName ? <Text style={ob.row}>Display name: <Text style={ob.rowVal}>{s.fullName}</Text></Text> : null}
      {s.title ? <Text style={ob.row}>First listing: <Text style={ob.rowVal}>{s.title}</Text></Text> : null}
      {s.address ? <Text style={ob.row}>Address: <Text style={ob.rowVal}>{s.address}{s.city ? ', ' + s.city : ''}</Text></Text> : null}
      {s.rent ? <Text style={ob.row}>Rent: <Text style={ob.rowVal}>{'$' + Number(s.rent).toLocaleString()}/mo</Text></Text> : null}
      <Text style={ob.hint}>Add photos to your draft listing and publish it from your dashboard.</Text>
      <View style={ob.btnRow}>
        <Pressable onPress={() => finish('listing')} disabled={!listingId || (!!nativeContinuation && saving)} accessibilityRole="button" style={[ob.btn, ob.btnOutline, !listingId && { opacity: 0.5 }]}><Text style={ob.btnText}>Edit listing</Text></Pressable>
        <Pressable onPress={() => finish('dashboard')} disabled={!!nativeContinuation && saving} accessibilityRole="button" style={[ob.btn, ob.btnCoral]}><Text style={ob.btnText}>Go to dashboard</Text></Pressable>
      </View>
    </View>
  );

  const body = loading ? (
    <View style={{ padding: 40, alignItems: 'center' }}><ActivityIndicator color={B6.coral} /></View>
  ) : step === 2 ? (
    <View style={desktop ? ob.two : { gap: 14 }}>
      <View style={desktop ? { flex: 1, minWidth: 0 } : null}>{profileCard}</View>
      <View style={desktop ? { flex: 1, minWidth: 0 } : null}>{nextCard}</View>
    </View>
  ) : step === 3 ? listingCard : reviewCard;

  const page = (
    <ScrollView style={{ flex: 1, backgroundColor: B6.canvas, ...(Platform.OS !== 'web' && nativeContinuation ? { paddingTop: insets.top } : {}) }}
      contentContainerStyle={{ paddingBottom: 96 + (Platform.OS !== 'web' && nativeContinuation ? insets.bottom : 0) }}
      {...(Platform.OS !== 'web' && nativeContinuation ? { keyboardShouldPersistTaps: 'handled' as const, automaticallyAdjustKeyboardInsets: true } : {})}>
      {!desktop ? (
        <View style={ob.mobileBar}>
          <Pressable onPress={back} accessibilityRole="button" accessibilityLabel="Back" style={ob.backBtn}>
            <Feather name="arrow-left" size={22} color={B6.ink} />
          </Pressable>
          <Text style={ob.mobileTitle} accessibilityRole="header">Host onboarding</Text>
        </View>
      ) : (
        <Text style={ob.h1} accessibilityRole="header">Host onboarding</Text>
      )}
      <View style={!desktop ? { paddingHorizontal: 16 } : null}>
        {body}
        {error ? <Text style={ob.error}>{error}</Text> : null}
      </View>
    </ScrollView>
  );

  if (Platform.OS === 'web' && desktop) return <HostShell activeKey="WebHostOnboarding">{page}</HostShell>;
  return page;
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

const ob = StyleSheet.create({
  h1: { ...B6_DISPLAY, fontSize: 26, lineHeight: 32, fontWeight: '800', color: B6.ink, marginBottom: 16 },
  mobileBar: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 8, marginBottom: 8, backgroundColor: B6.card, borderBottomWidth: 1, borderBottomColor: B6.line },
  backBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  mobileTitle: { ...B6_DISPLAY, flex: 1, textAlign: 'center', marginRight: 44, fontSize: 18, fontWeight: '700', color: B6.ink },
  two: { flexDirection: 'row', gap: 16, alignItems: 'flex-start' },
  card: { backgroundColor: B6.card, borderRadius: 16, borderWidth: 1, borderColor: B6.line, padding: 16, gap: 12 },
  progressHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  stepBadge: { ...B6_BODY, fontSize: 14, fontWeight: '700', color: B6.ink },
  stepName: { ...B6_BODY, fontSize: 14, color: B6.muted },
  track: { height: 8, borderRadius: 4, backgroundColor: B6.canvas, overflow: 'hidden' },
  fill: { height: 8, borderRadius: 4, backgroundColor: B6.coral },
  h2: { ...B6_DISPLAY, fontSize: 18, fontWeight: '700', color: B6.ink },
  lbl: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink, marginBottom: 6 },
  input: { ...B6_BODY, minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: B6.lineStrong, paddingHorizontal: 14, fontSize: 16, color: B6.ink, backgroundColor: B6.card },
  hint: { ...B6_BODY, fontSize: 14, lineHeight: 20, color: B6.muted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: B6.lineStrong, justifyContent: 'center' },
  chipOn: { backgroundColor: B6.ink, borderColor: B6.ink },
  chipText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  chipTextOn: { color: '#FFFFFF' },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  btnOutline: { backgroundColor: B6.card, borderWidth: 1.5, borderColor: B6.lineStrong },
  btnCoral: { backgroundColor: B6.coral },
  btnText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
  row: { ...B6_BODY, fontSize: 15, color: B6.secondary },
  rowVal: { fontWeight: '700', color: B6.ink },
  error: { ...B6_BODY, color: B6.link, fontSize: 14, marginTop: 12 },
});
