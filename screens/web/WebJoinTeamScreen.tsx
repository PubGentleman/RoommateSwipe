import { displayNameOf } from '../../utils/displayName';
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { supabase, isSupabaseConfigured } from '../../lib/supabase';
import { savePendingRedirect } from '../../utils/pendingRedirect';

const SUCCESS = '#22C55E';
const ERROR = '#EF4444';
const INFO = '#3B82F6';

type Status = 'loading' | 'ready' | 'joining' | 'success' | 'error' | 'needAuth';

export default function WebJoinTeamScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const inviteId: string | undefined = route.params?.inviteId;

  const [status, setStatus] = useState<Status>('loading');
  const [invite, setInvite] = useState<any>(null);
  const [companyName, setCompanyName] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => { loadInvite(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [inviteId]);

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const loadInvite = async () => {
    if (inviteId) savePendingRedirect(`/team/join/${encodeURIComponent(String(inviteId))}`);
    if (!inviteId || !UUID_RE.test(String(inviteId)) || !isSupabaseConfigured) {
      setErrorMsg('Invalid invite link.');
      setStatus('error');
      return;
    }
    const { data: member, error } = await supabase
      .from('team_members')
      .select('*')
      .eq('id', inviteId)
      .maybeSingle();
    if (error || !member) {
      setErrorMsg('This invite was not found or has expired.');
      setStatus('error');
      return;
    }
    if (member.status !== 'pending') {
      setErrorMsg('This invite has already been used.');
      setStatus('error');
      return;
    }
    const { data: company } = await supabase
      .from('users')
      .select('display_name, company_name')
      .eq('id', member.company_id)
      .single();
    setCompanyName(company?.company_name || displayNameOf(company, 'Company'));
    setInvite(member);
    setStatus(user ? 'ready' : 'needAuth');
  };

  const handleSignIn = () => {
    if (inviteId) savePendingRedirect(`/team/join/${encodeURIComponent(String(inviteId))}`);
    try { navigation.navigate('Login' as any, { redirect: `team/join/${inviteId}` }); } catch { /* no-op */ }
  };

  const handleJoin = async () => {
    if (!user || !invite) return;
    setStatus('joining');
    try {
      if (user.email?.toLowerCase() !== invite.email?.toLowerCase()) {
        throw new Error('This invite was sent to a different email address. Please sign in with the invited email.');
      }
      const { data: updated, error: tmError } = await supabase
        .from('team_members')
        .update({
          member_id: user.id,
          status: 'active',
          joined_at: new Date().toISOString(),
        })
        .eq('id', invite.id)
        .eq('email', user.email!.toLowerCase())
        .eq('status', 'pending')
        .select('id')
        .single();
      if (tmError || !updated) throw new Error('Unable to accept invite. It may have already been used.');

      // parent_company_id, role and host_type are locked columns; a server-side accept-invite function must set them.
      // Until it exists, accepting an invite only marks the invite row.
      setStatus('success');
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to join team.');
      setStatus('error');
    }
  };

  const onContinue = () => {
    if (invite?.role === 'agent') { try { navigation.navigate('WebAgentGroups' as any); return; } catch { /* no-op */ } }
    try { navigation.navigate('WebHostDashboard' as any); } catch { /* no-op */ }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={s.layout}>
      <View style={s.card}>
        {status === 'loading' ? (
          <View style={s.center}>
            <ActivityIndicator size="large" color={C.primary} />
            <Text style={[s.subtitle, { marginTop: 16 }]}>Loading invite…</Text>
          </View>
        ) : status === 'error' ? (
          <View style={s.center}>
            <View style={[s.iconCircle, { backgroundColor: 'rgba(239,68,68,0.12)' }]}>
              <Feather name="alert-circle" size={32} color={ERROR} />
            </View>
            <Text style={s.headline}>Unable to Join</Text>
            <Text style={s.subtitle}>{errorMsg}</Text>
            <Pressable style={s.secondary} onPress={() => navigation.navigate('WebExplore' as any)}>
              <Text style={s.secondaryText}>Go to Rhome</Text>
            </Pressable>
          </View>
        ) : status === 'success' ? (
          <View style={s.center}>
            <View style={[s.iconCircle, { backgroundColor: 'rgba(34,197,94,0.12)' }]}>
              <Feather name="check-circle" size={32} color={SUCCESS} />
            </View>
            <Text style={s.headline}>Welcome to {companyName}!</Text>
            <Text style={s.subtitle}>You've successfully joined the team{invite?.role === 'agent' ? ' as an agent' : ''}.</Text>
            <Pressable style={s.primary} onPress={onContinue}>
              <Text style={s.primaryText}>Continue</Text>
            </Pressable>
          </View>
        ) : status === 'needAuth' ? (
          <View style={s.center}>
            <View style={[s.iconCircle, { backgroundColor: 'rgba(59,130,246,0.12)' }]}>
              <Feather name="users" size={32} color={INFO} />
            </View>
            <Text style={s.headline}>Join {companyName}</Text>
            <Text style={s.subtitle}>
              You've been invited to join as {invite?.role === 'agent' ? 'an Agent' : invite?.role === 'admin' ? 'an Admin' : 'a Member'}.
              Sign in with <Text style={{ fontWeight: '700' }}>{invite?.email}</Text> to accept.
            </Text>
            <Pressable style={s.primary} onPress={handleSignIn}>
              <Text style={s.primaryText}>Sign in to accept</Text>
            </Pressable>
          </View>
        ) : (
          <View style={s.center}>
            <View style={[s.iconCircle, { backgroundColor: 'rgba(59,130,246,0.12)' }]}>
              <Feather name="users" size={32} color={INFO} />
            </View>
            <Text style={s.headline}>Join {companyName}</Text>
            <Text style={s.subtitle}>
              You've been invited to join as {invite?.role === 'agent' ? 'an Agent' : invite?.role === 'admin' ? 'an Admin' : 'a Member'}.
            </Text>
            {invite?.role === 'agent' ? (
              <Text style={s.detail}>
                As an agent, you'll get your own profile under {companyName} and can be assigned to listings.
              </Text>
            ) : null}
            <Pressable style={[s.primary, status === 'joining' && { opacity: 0.6 }]} onPress={handleJoin} disabled={status === 'joining'}>
              {status === 'joining' ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <>
                  <Feather name="check" size={16} color="#fff" />
                  <Text style={s.primaryText}>Join Team</Text>
                </>
              )}
            </Pressable>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  layout: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  card: { width: '100%', maxWidth: 480, backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 32 },
  center: { alignItems: 'center', gap: 8 },
  iconCircle: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  headline: { fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.4, textAlign: 'center', marginBottom: 4 },
  subtitle: { fontSize: 14, color: C.ink3, textAlign: 'center', maxWidth: 360, lineHeight: 20 },
  detail: { fontSize: 13, color: C.ink3, textAlign: 'center', maxWidth: 380, lineHeight: 19, marginTop: 8 },
  primary: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 24, paddingVertical: 14, paddingHorizontal: 28, borderRadius: 12,
    backgroundColor: C.primary, minWidth: 220,
  },
  primaryText: { color: '#fff', fontWeight: '700', fontSize: 15 },
  secondary: { marginTop: 20, paddingVertical: 12, paddingHorizontal: 24 },
  secondaryText: { fontSize: 15, fontWeight: '600', color: C.primary },
});
