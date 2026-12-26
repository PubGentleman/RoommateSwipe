/**
 * "Show my roommate profile" for hosts in renter mode (web and iOS). Errol approved Dec 14 2026.
 *  - OFF by default (users.roommate_profile_visible, draft 191).
 *  - Turning it on: an incomplete roommate profile goes through the existing questionnaire first; then, if the host has a live
 *    listing, one question: "Keep your listing live?" (keep is the default; one tap pauses it with the existing pause).
 *  - Tip when a listing says the host lives there.
 *  - Off at any time; off removes them from roommate decks right away (the server filter reads the column).
 * Hidden entirely while HOST_ROOMMATE_PROFILE_ENABLED is off or draft 191 is not applied.
 */
import React from 'react';
import { View, Text, Pressable, Modal, StyleSheet, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../contexts/AuthContext';
import {
  loadHostRoommateState, setMyRoommateProfileVisible, shouldRenderHostRoommateSwitch, pauseMyLiveListings, pendingKey, roommateProfileFillRoute, EMPTY_HOST_ROOMMATE_STATE, type HostRoommateState,
} from '../services/hostRoommateService';
import { HOST_LIVES_IN_TIP, type RoommateProfileStep } from '../supabase/functions/_shared/hostRoommate';
import { useHostRenterSearchLocal } from '../services/liveInHostService';

import { palette } from '../constants/tokens';
const STEP_LABEL: Record<RoommateProfileStep, string> = {
  photo: 'a photo',
  budget: 'your budget',
  neighborhoods: 'where you want to live',
  lifestyle: 'your lifestyle answers',
};

export { shouldRenderHostRoommateSwitch };

type Props = {
  /** Test/screenshot seam: initial state instead of loading from the server. */
  initialState?: HostRoommateState;
  style?: any;
};

export default function HostRoommateProfileSwitch(props: Props) {
  const { user, activeMode } = useAuth() as any;
  const who = user ? { ...user, activeMode: activeMode ?? user.activeMode } : null;
  // A host who said they want a whole apartment gets no roommate switch (live-in host matching; the server check is in loadHostRoommateState).
  const search = useHostRenterSearchLocal(user ? String((user as any).id) : null);
  if (!shouldRenderHostRoommateSwitch(who)) return null;
  if (search === 'whole_apartment') return null;
  return <HostRoommateProfileSwitchInner key={search ?? 'unset'} {...props} userId={String((user as any).id)} />;
}

function HostRoommateProfileSwitchInner({ userId, initialState, style }: Props & { userId: string }) {
  const navigation = useNavigation<any>();
  const [state, setState] = React.useState<HostRoommateState>(initialState ?? EMPTY_HOST_ROOMMATE_STATE);
  const [loaded, setLoaded] = React.useState(!!initialState);
  const [busy, setBusy] = React.useState(false);
  const [message, setMessage] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [askKeep, setAskKeep] = React.useState(false);
  const [askQuestionnaire, setAskQuestionnaire] = React.useState(false);

  const turnOn = React.useCallback(async (pause: boolean, s: HostRoommateState) => {
    setBusy(true); setError(null); setAskKeep(false);
    try {
      await setMyRoommateProfileVisible(true);
      let paused = 0;
      if (pause && s.liveListingIds.length) paused = await pauseMyLiveListings(userId, s.liveListingIds);
      const fresh = await loadHostRoommateState(userId).catch(() => ({ ...s, visible: true }));
      setState(fresh.available ? fresh : { ...s, visible: true });
      setMessage(paused
        ? `Your roommate profile is on. ${paused === 1 ? 'Your listing is paused' : `${paused} listings are paused`}; resume anytime from My Listings.`
        : s.liveListingIds.length ? 'Your roommate profile is on, and your listing stays live.' : 'Your roommate profile is on. Other renters can now see you in Roommates.');
    } catch (e: any) {
      setError(e?.message || 'Could not turn this on.');
    } finally {
      setBusy(false);
    }
  }, [userId]);

  /** After the questionnaire: complete profile -> ask about the listing (or turn on straight away when nothing is live). */
  const continueAfterProfile = React.useCallback((s: HostRoommateState) => {
    if (s.liveListingIds.length > 0) setAskKeep(true);
    else turnOn(false, s);
  }, [turnOn]);

  const load = React.useCallback(async () => {
    if (initialState) return;
    try {
      const s = await loadHostRoommateState(userId);
      setState(s);
      setLoaded(true);
      if (s.available && !s.visible && s.missing.length === 0) {
        const pending = await AsyncStorage.getItem(pendingKey(userId)).catch(() => null);
        if (pending) {
          await AsyncStorage.removeItem(pendingKey(userId)).catch(() => undefined);
          continueAfterProfile(s);
        }
      }
    } catch {
      setLoaded(true);
    }
  }, [userId, initialState, continueAfterProfile]);

  useFocusEffect(React.useCallback(() => { load(); }, [load]));

  const goQuestionnaire = async () => {
    setAskQuestionnaire(false);
    await AsyncStorage.setItem(pendingKey(userId), new Date().toISOString()).catch(() => undefined);
    try {
      // Go to the screen that actually has the missing fields (Apartment preferences for budget / neighborhoods).
      navigation.navigate(roommateProfileFillRoute(state.missing, Platform.OS === 'web' ? 'web' : 'native') as any);
    } catch { /* no-op */ }
  };

  const onToggle = async () => {
    if (busy) return;
    setMessage(null); setError(null);
    if (state.visible) {
      setBusy(true);
      try {
        await setMyRoommateProfileVisible(false);
        setState({ ...state, visible: false });
        setMessage('Your roommate profile is off. You no longer show up in Roommates.');
      } catch (e: any) {
        setError(e?.message || 'Could not turn this off.');
      } finally { setBusy(false); }
      return;
    }
    if (state.missing.length > 0) { setAskQuestionnaire(true); return; }
    continueAfterProfile(state);
  };

  if (!loaded || !state.available) return null;
  const n = state.liveListingIds.length;

  return (
    <View style={[s.card, style]} testID="host-roommate-switch-card">
      <View style={s.row}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={s.title}>Show my roommate profile</Text>
          <Text style={s.sub}>
            {state.visible
              ? 'On. Other renters see you in Roommates and Pi matching, with an "Also hosting" tag.'
              : 'Off. Turn on if you\'re looking for a roommate or a new place yourself.'}
          </Text>
        </View>
        <Pressable
          onPress={onToggle}
          disabled={busy}
          accessibilityRole="switch"
          accessibilityState={{ checked: state.visible, disabled: busy }}
          accessibilityLabel="Show my roommate profile"
          testID="host-roommate-switch"
          style={[s.toggle, { backgroundColor: state.visible ? palette.coral : '#D1D5DB', opacity: busy ? 0.6 : 1 }]}
        >
          {busy ? <ActivityIndicator size="small" color="#fff" style={{ alignSelf: 'center', marginTop: 4 }} /> : <View style={[s.knob, state.visible ? { right: 2 } : { left: 2 }]} />}
        </Pressable>
      </View>
      {state.showLivesInTip ? (
        <View style={s.tip} testID="host-roommate-tip"><Text style={s.tipText}>💡 {HOST_LIVES_IN_TIP}</Text></View>
      ) : null}
      {message ? <Text style={s.ok} testID="host-roommate-message">{message}</Text> : null}
      {error ? <Text style={s.err} testID="host-roommate-error">{error}</Text> : null}

      <Modal visible={askQuestionnaire} transparent animationType="fade" onRequestClose={() => setAskQuestionnaire(false)}>
        <View style={s.backdrop}>
          <View style={s.sheet} testID="host-roommate-questionnaire-prompt">
            <Text style={s.sheetTitle}>Finish your roommate profile first</Text>
            <Text style={s.sheetBody}>
              Other renters need a little more before they can see you. Still missing: {state.missing.map((m) => STEP_LABEL[m]).join(', ')}.
            </Text>
            <Pressable style={s.primary} onPress={goQuestionnaire} testID="host-roommate-go-questionnaire"><Text style={s.primaryText}>Fill in my roommate profile</Text></Pressable>
            <Pressable style={s.secondary} onPress={() => setAskQuestionnaire(false)}><Text style={s.secondaryText}>Not now</Text></Pressable>
          </View>
        </View>
      </Modal>

      <Modal visible={askKeep} transparent animationType="fade" onRequestClose={() => setAskKeep(false)}>
        <View style={s.backdrop}>
          <View style={s.sheet} testID="host-roommate-keep-prompt">
            <Text style={s.sheetTitle}>Keep your listing live?</Text>
            <Text style={s.sheetBody}>
              {n === 1 ? 'You have 1 live listing.' : `You have ${n} live listings.`} Most hosts keep it up while they look. You can pause it now and resume anytime from My Listings.
            </Text>
            <Pressable style={s.primary} onPress={() => turnOn(false, state)} testID="host-roommate-keep-live"><Text style={s.primaryText}>Keep it live</Text></Pressable>
            <Pressable style={s.secondary} onPress={() => turnOn(true, state)} testID="host-roommate-pause"><Text style={s.secondaryText}>{n === 1 ? 'Pause my listing' : 'Pause my listings'}</Text></Pressable>
            <Pressable style={s.cancel} onPress={() => setAskKeep(false)}><Text style={s.cancelText}>Cancel</Text></Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#fff', borderRadius: 14, borderWidth: 1, borderColor: '#E5E7EB', padding: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center' },
  title: { fontSize: 15, fontWeight: '700', color: '#0F172A' },
  sub: { fontSize: 13, color: '#64748B', marginTop: 4, lineHeight: 18 },
  toggle: { width: 50, height: 30, borderRadius: 15, position: 'relative' as any },
  knob: { position: 'absolute' as any, top: 2, width: 26, height: 26, borderRadius: 13, backgroundColor: '#fff' },
  tip: { backgroundColor: '#FFF7ED', borderRadius: 10, padding: 10, borderWidth: 1, borderColor: '#FED7AA' },
  tipText: { fontSize: 13, color: '#9A3412', lineHeight: 18 },
  ok: { fontSize: 13, color: '#047857' },
  err: { fontSize: 13, color: '#B91C1C' },
  backdrop: { flex: 1, backgroundColor: 'rgba(15,23,42,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  sheet: { backgroundColor: '#fff', borderRadius: 16, padding: 20, width: '100%', maxWidth: 420, gap: 10 },
  sheetTitle: { fontSize: 18, fontWeight: '800', color: '#0F172A' },
  sheetBody: { fontSize: 14, color: '#475569', lineHeight: 20, marginBottom: 6 },
  primary: { backgroundColor: palette.coral, borderRadius: 10, paddingVertical: 12, alignItems: 'center' },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  secondary: { borderRadius: 10, paddingVertical: 12, alignItems: 'center', borderWidth: 1, borderColor: '#CBD5E1' },
  secondaryText: { color: '#0F172A', fontWeight: '600', fontSize: 15 },
  cancel: { paddingVertical: 8, alignItems: 'center' },
  cancelText: { color: '#64748B', fontSize: 14 },
});
