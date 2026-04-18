import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C } from './_shell';

const SUCCESS = '#22C55E';
const ERROR = '#EF4444';
const INFO = '#3B82F6';

type State = 'ready' | 'success' | 'error';

export default function WebJoinTeamScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const teamName = (route.params?.team as string) || 'Skyline Realty';
  const initialState = (route.params?.state as State) || 'ready';
  const [state, setState] = React.useState<State>(initialState);

  const goBack = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const join = () => setState('success');

  const cfg =
    state === 'success'
      ? { bg: 'rgba(34,197,94,0.12)', icon: '✓', headline: `Welcome to ${teamName}!` }
      : state === 'error'
      ? { bg: 'rgba(239,68,68,0.12)', icon: '⚠', headline: 'Unable to Join' }
      : { bg: 'rgba(59,130,246,0.12)', icon: '👥', headline: `Join ${teamName}` };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={s.layout}>
      <View
        style={[
          s.iconCircle,
          { backgroundColor: cfg.bg },
        ]}
      >
        <Text style={s.iconText}>{cfg.icon}</Text>
      </View>

      <Text style={s.headline}>{cfg.headline}</Text>

      {state === 'ready' ? (
        <>
          <Text style={s.statusText}>You've been invited to join as an Agent.</Text>
          <Text style={s.detailText}>
            As an agent, you'll get your own profile under {teamName} and can be assigned to listings.
          </Text>
          <Pressable
            onPress={join}
            style={[s.joinBtn, { backgroundImage: 'linear-gradient(135deg, #FF6B5B, #E83A2A)' } as any]}
          >
            <Text style={s.joinText}>✓ Join Team</Text>
          </Pressable>
          <Pressable onPress={goBack} style={s.backBtn}>
            <Text style={[s.backText, { color: C.primary }]}>Go Back</Text>
          </Pressable>
        </>
      ) : null}

      {state === 'success' ? (
        <>
          <Text style={s.statusText}>You've successfully joined the team as an agent.</Text>
          <Pressable
            onPress={() => { try { navigation.navigate('WebAgentDashboard' as any); } catch { /* no-op */ } }}
            style={s.backBtn}
          >
            <Text style={[s.backText, { color: C.primary }]}>Continue</Text>
          </Pressable>
        </>
      ) : null}

      {state === 'error' ? (
        <>
          <Text style={s.statusText}>
            This invite was sent to a different email address. Please sign in with the invited email.
          </Text>
          <Pressable onPress={goBack} style={s.backBtn}>
            <Text style={[s.backText, { color: C.primary }]}>Go Back</Text>
          </Pressable>
        </>
      ) : null}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  layout: {
    maxWidth: 440, width: '100%', alignSelf: 'center',
    paddingHorizontal: 24, paddingTop: 80, paddingBottom: 40,
    minHeight: '100%', alignItems: 'center', justifyContent: 'center',
  },
  iconCircle: {
    width: 80, height: 80, borderRadius: 40,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 20,
  },
  iconText: { fontSize: 36 },
  headline: {
    fontSize: 24, fontWeight: '800', color: C.ink,
    textAlign: 'center', marginBottom: 8,
  },
  statusText: {
    fontSize: 14, color: C.ink2, textAlign: 'center',
    lineHeight: 21, marginBottom: 8, maxWidth: 320,
  },
  detailText: {
    fontSize: 13, color: C.ink3, textAlign: 'center',
    lineHeight: 19, marginBottom: 24, maxWidth: 300,
  },
  joinBtn: {
    width: '100%', maxWidth: 320, paddingVertical: 16, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    marginBottom: 16,
    backgroundColor: C.primary,
  },
  joinText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  backBtn: { paddingVertical: 10, paddingHorizontal: 24 },
  backText: { fontSize: 14, fontWeight: '700' },
});
