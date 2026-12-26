/**
 * "What are you looking for?" for hosts in renter mode (Errol, Dec 14-15 2026). Web and iOS.
 *  - Asked once, the first time a host (not agent/company) opens renter mode: <HostRenterSearchPrompt /> is mounted once in App.tsx.
 *  - "A whole apartment": budget, neighborhoods and move-in date (Explore + Pi apartment picks). No roommate questions, no
 *    roommate-profile switch; their listings are untouched.
 *  - "A room with roommates": leads to the existing "Show my roommate profile" switch on Profile.
 *  - Changeable later from Profile (<HostRenterSearchSetting />).
 * Stored server-side in users.host_renter_search (draft 192). Hidden while LIVE_IN_HOST_MATCHING_ENABLED is off or 192 is not applied.
 */
import React from 'react';
import { View, Text, Pressable, Modal, StyleSheet, TextInput, ScrollView, Platform, ActivityIndicator } from 'react-native';
import { useAuth } from '../contexts/AuthContext';
import { navigationRef } from '../navigation/navigationRef';
import { LIVE_IN_HOST_MATCHING_ENABLED } from '../constants/liveInHostFlag';
import { getBoroughsByCity, getNeighborhoodsByBorough } from '../utils/locationData';
import { loadHostRenterSearch, saveHostRenterSearch, loadWholeApartmentPrefill, setHostRenterSearchLocal, useHostRenterSearchLocal } from '../services/liveInHostService';
import {
  HOST_RENTER_SEARCH_CHOICES, shouldAskHostRenterSearch, validateWholeApartmentPrefs, hostRenterSearchProfileUpdates, wholeApartmentProfileUpdates,
  type HostRenterSearch,
} from '../supabase/functions/_shared/liveInHost';

import { palette } from '../constants/tokens';
const NYC = 'New York';
// Same look as the "Show my roommate profile" card and its sheets (white, slate ink, coral accent).
const C = { bg: '#FFFFFF', ink: '#0F172A', muted: '#64748B', line: '#CBD5E1', accent: palette.coral, chipBg: 'rgba(255,107,91,0.10)' };

type Step = 'choose' | 'prefs' | 'roommates_done';

export function HostRenterSearchFlow({
  userId, initialChoice, onDone, onCancel, startStep = 'choose',
}: { userId: string; initialChoice: HostRenterSearch | null; onDone: (c: HostRenterSearch) => void; onCancel?: () => void; startStep?: Step }) {
  const { user, updateUser } = useAuth() as any;
  const [step, setStep] = React.useState<Step>(startStep);
  const [choice, setChoice] = React.useState<HostRenterSearch | null>(initialChoice);
  const [budget, setBudget] = React.useState('');
  const [hoods, setHoods] = React.useState<string[]>([]);
  const [borough, setBorough] = React.useState<string>('Brooklyn');
  const [moveIn, setMoveIn] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const boroughs = React.useMemo(() => getBoroughsByCity(NYC).filter((b) => b !== 'Westchester'), []);

  React.useEffect(() => {
    if (step !== 'prefs') return;
    loadWholeApartmentPrefill().then((p) => {
      setBudget((b) => b || p.budgetMax); setHoods((h) => (h.length ? h : p.neighborhoods)); setMoveIn((m) => m || p.moveInDate);
    }).catch(() => undefined);
  }, [step]);

  const syncLocal = (fields: Record<string, unknown>) => {
    try { updateUser?.({ profileData: { ...(user?.profileData || {}), ...fields } }); } catch { /* the server copy is saved */ }
  };

  const saveRoommates = async () => {
    setBusy(true); setErr(null);
    try {
      await saveHostRenterSearch(userId, 'with_roommates');
      syncLocal(hostRenterSearchProfileUpdates('with_roommates'));
      setHostRenterSearchLocal('with_roommates', userId);
      setStep('roommates_done');
    } catch (e: any) { setErr(e?.message || 'Could not save.'); } finally { setBusy(false); }
  };

  const saveWhole = async () => {
    const msg = validateWholeApartmentPrefs({ budgetMax: budget, neighborhoods: hoods, moveInDate: moveIn });
    if (msg) { setErr(msg); return; }
    setBusy(true); setErr(null);
    try {
      const prefs = { budgetMax: Number(budget.replace(/[^0-9.]/g, '')), neighborhoods: hoods, moveInDate: moveIn.trim() };
      await saveHostRenterSearch(userId, 'whole_apartment', prefs);
      syncLocal(wholeApartmentProfileUpdates(prefs));
      setHostRenterSearchLocal('whole_apartment', userId);
      onDone('whole_apartment');
    } catch (e: any) { setErr(e?.message || 'Could not save.'); } finally { setBusy(false); }
  };

  const goProfile = () => {
    onDone('with_roommates');
    try {
      if (!navigationRef.isReady()) return;
      if (Platform.OS === 'web') navigationRef.navigate('WebProfile' as never);
      else (navigationRef as any).navigate('Main', { screen: 'Profile', params: { screen: 'ProfileMain' } });
    } catch { /* stays where they are */ }
  };

  const chip = (key: string, label: string, on: boolean, onPress: () => void) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
      style={[st.chip, { borderColor: on ? C.accent : C.line, backgroundColor: on ? C.chipBg : 'transparent' }]}>
      <Text style={[st.chipText, { color: on ? C.accent : C.ink }]}>{label}</Text>
    </Pressable>
  );

  React.useEffect(() => {
    if (!onCancel || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <ScrollView contentContainerStyle={{ padding: 20 }} testID="host-renter-search">
      {step === 'choose' ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <Text style={[st.title, { flex: 1 }]}>What are you looking for?</Text>
            {onCancel ? (
              <Pressable onPress={onCancel} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F1F5F9' }}>
                <Text style={{ fontSize: 18, lineHeight: 20, color: C.muted, fontWeight: '700' }}>×</Text>
              </Pressable>
            ) : null}
          </View>
          <Text style={st.sub}>You're in renter mode. Your listings stay exactly as they are.</Text>
          {HOST_RENTER_SEARCH_CHOICES.map((o) => (
            <Pressable key={o.key} testID={'host-search-' + o.key} onPress={() => setChoice(o.key)} accessibilityRole="radio" accessibilityState={{ checked: choice === o.key }}
              style={[st.card, { borderColor: choice === o.key ? C.accent : C.line, backgroundColor: choice === o.key ? C.chipBg : 'transparent' }]}>
              <Text style={[st.cardTitle, { color: choice === o.key ? C.accent : C.ink }]}>{o.label}</Text>
              <Text style={st.cardDesc}>{o.desc}</Text>
            </Pressable>
          ))}
          {err ? <Text style={st.err}>{err}</Text> : null}
          <View style={st.actions}>
            {onCancel ? <Pressable onPress={onCancel} style={[st.btn, st.btnGhost]}><Text style={[st.btnText, { color: C.muted }]}>Cancel</Text></Pressable> : null}
            <Pressable disabled={!choice || busy} onPress={() => (choice === 'whole_apartment' ? setStep('prefs') : saveRoommates())} style={[st.btn, { backgroundColor: choice ? C.accent : '#E2E8F0' }]} testID="host-search-continue">
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={[st.btnText, { color: '#fff' }]}>Continue</Text>}
            </Pressable>
          </View>
        </>
      ) : null}
      {step === 'prefs' ? (
        <>
          <Text style={st.title}>Your apartment search</Text>
          <Text style={st.sub}>Explore and Pi use these to show you whole apartments that fit. No roommate questions.</Text>
          <Text style={st.label}>Monthly budget (max)</Text>
          <TextInput testID="host-search-budget" value={budget} onChangeText={(v) => setBudget(v.replace(/[^0-9]/g, ''))} placeholder="2500" placeholderTextColor={C.muted} keyboardType="numeric" style={st.input} accessibilityLabel="Monthly budget" />
          <Text style={st.label}>Neighborhoods</Text>
          <View style={st.chips}>{boroughs.map((b) => chip('b' + b, b, borough === b, () => setBorough(b)))}</View>
          <View style={[st.chips, { marginTop: 8 }]}>
            {getNeighborhoodsByBorough(NYC, borough).map((n) => chip('n' + n, n, hoods.includes(n), () => setHoods((h) => (h.includes(n) ? h.filter((x) => x !== n) : [...h, n]))))}
          </View>
          {hoods.length ? <Text style={st.hint}>Picked: {hoods.join(', ')}</Text> : null}
          <Text style={st.label}>Move-in date</Text>
          <TextInput testID="host-search-movein" value={moveIn} onChangeText={setMoveIn} placeholder="YYYY-MM-DD" placeholderTextColor={C.muted} style={st.input} accessibilityLabel="Move-in date" autoCapitalize="none" />
          {err ? <Text style={st.err}>{err}</Text> : null}
          <View style={st.actions}>
            <Pressable onPress={() => { setErr(null); setStep('choose'); }} style={[st.btn, st.btnGhost]}><Text style={[st.btnText, { color: C.muted }]}>Back</Text></Pressable>
            <Pressable disabled={busy} onPress={saveWhole} style={[st.btn, { backgroundColor: C.accent }]} testID="host-search-save">
              {busy ? <ActivityIndicator color="#fff" /> : <Text style={[st.btnText, { color: '#fff' }]}>Save</Text>}
            </Pressable>
          </View>
        </>
      ) : null}
      {step === 'roommates_done' ? (
        <>
          <Text style={st.title}>Find a room with roommates</Text>
          <Text style={st.sub}>Turn on "Show my roommate profile" on your Profile so other renters can match with you. If you have a listing you live in, the questions you answered in "About you" are already filled in.</Text>
          <View style={st.actions}>
            <Pressable onPress={() => onDone('with_roommates')} style={[st.btn, st.btnGhost]}><Text style={[st.btnText, { color: C.muted }]}>Later</Text></Pressable>
            <Pressable onPress={goProfile} style={[st.btn, { backgroundColor: C.accent }]} testID="host-search-go-profile"><Text style={[st.btnText, { color: '#fff' }]}>Go to my Profile</Text></Pressable>
          </View>
        </>
      ) : null}
    </ScrollView>
  );
}

function Sheet({ visible, children, onClose }: { visible: boolean; children: React.ReactNode; onClose?: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={st.backdrop}>
        <View style={st.sheet}>{children}</View>
      </View>
    </Modal>
  );
}

/** Mounted once (App.tsx). Shows the question the first time a host is in renter mode and has not answered. */
export default function HostRenterSearchPrompt({ enabled = LIVE_IN_HOST_MATCHING_ENABLED }: { enabled?: boolean }) {
  const { user, activeMode } = useAuth() as any;
  const local = useHostRenterSearchLocal(user?.id ?? null);
  const [state, setState] = React.useState<{ available: boolean; choice: HostRenterSearch | null; forUser: string | null }>({ available: false, choice: null, forUser: null });
  const dismissKey = user?.id ? `rhome.host_renter_search_dismissed.${user.id}` : null;
  const readDismissed = React.useCallback((key: string | null) => {
    if (Platform.OS !== 'web' || typeof sessionStorage === 'undefined' || !key) return false;
    try { return sessionStorage.getItem(key) === '1'; } catch { return false; }
  }, []);
  const [dismissState, setDismissState] = React.useState<{ key: string | null; dismissed: boolean }>(() => ({
    key: dismissKey,
    dismissed: readDismissed(dismissKey),
  }));
  React.useEffect(() => {
    if (!dismissKey) return;
    setDismissState({ key: dismissKey, dismissed: readDismissed(dismissKey) });
  }, [dismissKey, readDismissed]);
  const dismissChecked = !!dismissKey && dismissState.key === dismissKey;
  const dismissed = dismissChecked ? dismissState.dismissed : readDismissed(dismissKey);
  const dismiss = React.useCallback(() => {
    setDismissState({ key: dismissKey, dismissed: true });
    if (Platform.OS === 'web' && typeof sessionStorage !== 'undefined' && dismissKey) {
      try { sessionStorage.setItem(dismissKey, '1'); } catch { /* no-op */ }
    }
  }, [dismissKey]);
  const who = user ? { role: user.role, hostType: user.hostType, activeMode: activeMode ?? user.activeMode } : null;
  const candidate = !!user && shouldAskHostRenterSearch(who, null, enabled);
  React.useEffect(() => {
    if (!candidate || !user?.id || state.forUser === user.id) return;
    let alive = true;
    loadHostRenterSearch(enabled).then((s) => { if (alive) { setState({ ...s, forUser: user.id }); if (s.choice) setHostRenterSearchLocal(s.choice, user.id); } }).catch(() => undefined);
    return () => { alive = false; };
  }, [candidate, user?.id, state.forUser, enabled]);
  const shouldOpen = candidate && dismissChecked && state.available && state.forUser === user?.id && !state.choice && !local && !dismissed;
  // Latch open: saving the answer fills the local store, but the flow still has its next step to show (prefs saved / roommate-profile hint).
  const [latched, setLatched] = React.useState(false);
  React.useEffect(() => { if (shouldOpen) setLatched(true); }, [shouldOpen]);
  if (!candidate || dismissed || !(shouldOpen || latched)) return null;
  return (
    <Sheet visible onClose={dismiss}>
      <HostRenterSearchFlow userId={String(user.id)} initialChoice={null} onCancel={dismiss} onDone={(c) => { setState((s) => ({ ...s, choice: c })); dismiss(); }} />
    </Sheet>
  );
}

/** Profile row (host in renter mode): "Looking for: ..." with Change. Renders nothing for anyone else or while the switch is off. */
export function HostRenterSearchSetting({ enabled = LIVE_IN_HOST_MATCHING_ENABLED, style }: { enabled?: boolean; style?: any }) {
  const { user, activeMode } = useAuth() as any;
  const local = useHostRenterSearchLocal(user?.id ?? null);
  const [state, setState] = React.useState<{ available: boolean; choice: HostRenterSearch | null }>({ available: false, choice: null });
  const [open, setOpen] = React.useState(false);
  const isHostInRenterMode = !!user && user.role === 'host' && (activeMode ?? user.activeMode) === 'renter' && user.hostType !== 'agent' && user.hostType !== 'company';
  React.useEffect(() => {
    if (!enabled || !isHostInRenterMode) return;
    let alive = true;
    loadHostRenterSearch(enabled).then((s) => { if (alive) setState(s); }).catch(() => undefined);
    return () => { alive = false; };
  }, [enabled, isHostInRenterMode, user?.id]);
  if (!enabled || !isHostInRenterMode || !state.available) return null;
  const choice = local ?? state.choice;
  const label = HOST_RENTER_SEARCH_CHOICES.find((c) => c.key === choice)?.label ?? 'Not set yet';
  return (
    <View style={[st.setting, style]} testID="host-renter-search-setting">
      <View style={{ flex: 1 }}>
        <Text style={st.settingLabel}>What you're looking for</Text>
        <Text style={st.settingValue}>{label}</Text>
      </View>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={[st.btn, st.btnGhost, { paddingVertical: 8 }]} testID="host-renter-search-change">
        <Text style={[st.btnText, { color: C.accent }]}>Change</Text>
      </Pressable>
      <Sheet visible={open} onClose={() => setOpen(false)}>
        <HostRenterSearchFlow userId={String(user.id)} initialChoice={choice} onCancel={() => setOpen(false)} onDone={(c) => { setState((s) => ({ ...s, choice: c })); setOpen(false); }} />
      </Sheet>
    </View>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 480, maxHeight: '90%', backgroundColor: C.bg, borderRadius: 16, overflow: 'hidden' },
  title: { color: C.ink, fontSize: 20, fontWeight: '800', marginBottom: 6 },
  sub: { color: C.muted, fontSize: 14, lineHeight: 19, marginBottom: 14 },
  card: { borderWidth: 1, borderRadius: 12, padding: 14, marginBottom: 10 },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardDesc: { color: C.muted, fontSize: 13, lineHeight: 18, marginTop: 4 },
  label: { color: C.ink, fontSize: 14, fontWeight: '700', marginTop: 14, marginBottom: 6 },
  input: { borderWidth: 1, borderColor: C.line, borderRadius: 10, color: C.ink, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 },
  chipText: { fontSize: 13, fontWeight: '600' },
  hint: { color: C.muted, fontSize: 12, marginTop: 8 },
  err: { color: '#B91C1C', fontSize: 13, marginTop: 10 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, marginTop: 18 },
  btn: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 10, minWidth: 90, alignItems: 'center' },
  btnGhost: { borderWidth: 1, borderColor: C.line },
  btnText: { fontSize: 14, fontWeight: '700' },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF' },
  settingLabel: { color: C.muted, fontSize: 12, fontWeight: '700' },
  settingValue: { color: C.ink, fontSize: 15, fontWeight: '700', marginTop: 2 },
});
