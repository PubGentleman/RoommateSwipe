import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { createVerificationSession } from '../../services/paymentService';
import { startBackgroundCheck } from '../../services/backgroundCheckService';

type VerificationState = {
  emailVerified: boolean;
  phone?: string;
  phoneVerified: boolean;
  selfieVerified: boolean;
  bgCheckStatus: 'none' | 'pending' | 'clear' | 'flagged';
  instagramHandle?: string;
  instagramVerified: boolean;
};

const DEFAULT_STATE: VerificationState = {
  emailVerified: false,
  phoneVerified: false,
  selfieVerified: false,
  bgCheckStatus: 'none',
  instagramVerified: false,
};

function computeScore(v: VerificationState) {
  let score = 20; // base for having a profile
  if (v.emailVerified) score += 15;
  if (v.phoneVerified) score += 20;
  if (v.selfieVerified) score += 20;
  if (v.bgCheckStatus === 'clear') score += 20;
  if (v.instagramVerified) score += 5;
  return Math.min(100, score);
}

export default function WebVerificationScreen() {
  const { user } = useAuth();
  const [state, setState] = useState<VerificationState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);
  const [phoneInput, setPhoneInput] = useState('');
  const [savingPhone, setSavingPhone] = useState(false);
  const [igInput, setIgInput] = useState('');
  const [savingIg, setSavingIg] = useState(false);
  const [startingId, setStartingId] = useState(false);
  const [startingBg, setStartingBg] = useState(false);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [usrRes, profRes, bgRes] = await Promise.all([
        supabase.from('users').select('email, phone, verification, identity_verified').eq('id', user.id).maybeSingle(),
        supabase.from('profiles').select('instagram_handle, instagram_verified').eq('user_id', user.id).maybeSingle(),
        supabase.from('background_checks')
          .select('status, identity_verified, criminal_clear')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const usr: any = usrRes.data || {};
      const prof: any = profRes.data || {};
      const bg: any = bgRes.data || null;
      const v = usr.verification || {};

      let bgStatus: VerificationState['bgCheckStatus'] = 'none';
      if (bg) {
        const s = String(bg.status || '').toLowerCase();
        if (s === 'approved' || s === 'clear' || (bg.identity_verified && bg.criminal_clear)) bgStatus = 'clear';
        else if (s === 'declined' || s === 'flagged') bgStatus = 'flagged';
        else if (s === 'pending' || s === 'processing') bgStatus = 'pending';
      } else if (v.background_check?.status) {
        bgStatus = v.background_check.status;
      } else if (v.background_check?.verified) {
        bgStatus = 'clear';
      }

      const next: VerificationState = {
        emailVerified: !!(v.email?.verified ?? user.email),
        phone: usr.phone || '',
        phoneVerified: !!v.phone?.verified,
        selfieVerified: !!(usr.identity_verified || v.government_id?.verified || v.selfie?.verified),
        bgCheckStatus: bgStatus,
        instagramHandle: prof.instagram_handle || '',
        instagramVerified: !!prof.instagram_verified,
      };
      setState(next);
      setPhoneInput(next.phone || '');
      setIgInput(next.instagramHandle || '');
    } catch {
      // keep defaults
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onSendCode = async () => {
    if (!phoneInput.trim()) { notify('Enter a phone number first'); return; }
    if (!user) return;
    setSavingPhone(true);
    try {
      const { error } = await supabase.from('users').update({ phone: phoneInput.trim() }).eq('id', user.id);
      if (error) throw error;
      setState((s) => ({ ...s, phone: phoneInput.trim() }));
      notify('Phone saved. SMS verification arrives in a future release.');
    } catch (e: any) {
      notify(e?.message || 'Could not save phone');
    } finally {
      setSavingPhone(false);
    }
  };

  const onSaveInstagram = async () => {
    if (!user) return;
    const handle = igInput.trim().replace(/^@/, '');
    if (!handle) { notify('Enter your Instagram handle'); return; }
    setSavingIg(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .upsert({ user_id: user.id, instagram_handle: handle }, { onConflict: 'user_id' });
      if (error) throw error;
      setState((s) => ({ ...s, instagramHandle: handle }));
      notify('Instagram handle saved. Verification will appear after your account is reviewed.');
    } catch (e: any) {
      notify(e?.message || 'Could not save Instagram handle');
    } finally {
      setSavingIg(false);
    }
  };

  const onVerifyId = async () => {
    if (!user) { notify('Please log in first'); return; }
    if (Platform.OS !== 'web') { notify('Open this on the web to verify.'); return; }
    setStartingId(true);
    try {
      const session = await createVerificationSession(user.id);
      if (session?.url && typeof window !== 'undefined') {
        window.location.href = session.url;
        return;
      }
      notify('Could not open Stripe Identity. Please try again.');
    } catch (e: any) {
      notify(e?.message || 'Identity verification failed to start');
    } finally {
      setStartingId(false);
    }
  };

  const onStartBackgroundCheck = async () => {
    if (!user) { notify('Please log in first'); return; }
    if (Platform.OS !== 'web') { notify('Open this on the web to start.'); return; }
    setStartingBg(true);
    try {
      const result = await startBackgroundCheck('standard');
      if (result?.shareableUrl && typeof window !== 'undefined') {
        window.location.href = result.shareableUrl;
        return;
      }
      if (result?.sandbox) {
        setState((s) => ({ ...s, bgCheckStatus: 'pending' }));
        notify('Background check started in sandbox mode. Status will update once review completes.');
        return;
      }
      notify('Background check started. We\'ll notify you when it completes.');
      setState((s) => ({ ...s, bgCheckStatus: 'pending' }));
    } catch (e: any) {
      notify(e?.message || 'Could not start background check');
    } finally {
      setStartingBg(false);
    }
  };

  const score = computeScore(state);
  const scoreDeg = (score / 100) * 360;
  const standing = score >= 80 ? 'Excellent Standing' : score >= 60 ? 'Good Standing' : score >= 40 ? 'Building Trust' : 'New Member';

  if (loading) {
    return (
      <WebPage>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 }}>
          <ActivityIndicator color={C.primary} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32, maxWidth: 880, alignSelf: 'center', width: '100%' }}>
        <View style={{ marginBottom: 24 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Feather name="shield" size={22} color={C.primary} />
            <H2 style={{ marginVertical: 0 }}>Verify Your Identity</H2>
          </View>
          <Sub style={{ marginTop: 6 }}>Build trust with verified members on Rhome</Sub>
        </View>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 14 }}>Your Trust Score</H3>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 24 }}>
            <View style={[s.scoreRing, Platform.OS === 'web' ? ({ backgroundImage: `conic-gradient(${C.primary} 0deg ${scoreDeg}deg, ${C.bg3} ${scoreDeg}deg 360deg)` } as any) : { backgroundColor: C.primary }]}>
              <View style={s.scoreInner}>
                <Text style={{ fontSize: 28, fontWeight: '900', color: C.primary }}>{score}</Text>
                <Text style={{ fontSize: 10, color: C.ink4, fontWeight: '700' }}>out of 100</Text>
              </View>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '700', color: C.ink, marginBottom: 8 }}>{standing}</Text>
              <Sub style={{ marginBottom: 14, lineHeight: 20 }}>
                {score >= 80
                  ? 'Your profile is highly trusted. You appear in more searches and matches.'
                  : 'Complete more verifications to increase your score and reach more matches.'}
              </Sub>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {state.emailVerified ? <Badge variant="success">Email verified</Badge> : null}
                {state.phoneVerified ? <Badge variant="success">Phone verified</Badge> : null}
                {state.selfieVerified ? <Badge variant="success">Selfie verified</Badge> : null}
                {state.bgCheckStatus === 'clear' ? <Badge variant="success">Background clear</Badge> : null}
              </View>
            </View>
          </View>
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <View style={s.cardHeader}>
            <View>
              <H3>Phone Verification</H3>
              <Sub style={{ marginTop: 2 }}>Verify with a phone number</Sub>
            </View>
            <Badge variant={state.phoneVerified ? 'success' : 'warning'}>
              {state.phoneVerified ? 'Verified' : 'Not verified'}
            </Badge>
          </View>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end', marginTop: 14 }}>
            <View style={{ flex: 1 }}>
              <Text style={s.lbl}>Phone Number</Text>
              <TextInput
                value={phoneInput}
                onChangeText={setPhoneInput}
                placeholder="+1 (555) 123-4567"
                placeholderTextColor={C.ink4}
                style={s.input}
                keyboardType="phone-pad"
              />
            </View>
            <Button label={savingPhone ? 'Saving…' : 'Send Code'} variant="ghost" size="sm" onPress={onSendCode} />
          </View>
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <View style={s.cardHeader}>
            <View>
              <H3>Government ID</H3>
              <Sub style={{ marginTop: 2 }}>Verify with a government-issued ID</Sub>
            </View>
            <Badge variant={state.selfieVerified ? 'success' : 'warning'}>
              {state.selfieVerified ? 'Verified' : 'Pending'}
            </Badge>
          </View>
          <Sub style={{ marginVertical: 12 }}>We use Stripe Identity to securely verify your identity without storing your ID information.</Sub>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button
              label={startingId ? 'Opening Stripe…' : 'Verify with Stripe'}
              variant="outline"
              onPress={onVerifyId}
              disabled={startingId || state.selfieVerified}
              style={{ flex: 1 }}
            />
          </View>
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <H3 style={{ marginBottom: 6 }}>Social Verification</H3>
          <Sub style={{ marginBottom: 14 }}>Connect your social media accounts to strengthen your profile.</Sub>

          <View style={[s.row, { borderBottomWidth: 1, borderBottomColor: C.lineLight }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
              <View style={[
                { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F09433' },
                Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(135deg, #F09433, #BC1888)' } as any) : null,
              ]}>
                <Feather name="instagram" size={18} color="#fff" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>Instagram</Text>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 6 }}>
                  <TextInput
                    value={igInput}
                    onChangeText={setIgInput}
                    placeholder="your_handle"
                    placeholderTextColor={C.ink4}
                    style={[s.input, { flex: 1, paddingVertical: 6 }]}
                    autoCapitalize="none"
                  />
                  <Button
                    label={savingIg ? 'Saving…' : state.instagramHandle ? 'Update' : 'Save'}
                    variant="ghost"
                    size="sm"
                    onPress={onSaveInstagram}
                    disabled={savingIg}
                  />
                </View>
              </View>
            </View>
            {state.instagramVerified ? <Badge variant="success">Verified</Badge> : state.instagramHandle ? <Badge variant="warning">Pending</Badge> : null}
          </View>

          <SocialRow brand="LinkedIn" handle="Not connected" icon="linkedin" solid="#0A66C2" />
          <SocialRow brand="Facebook" handle="Not connected" icon="facebook" solid="#1877F2" last />
        </Card>

        <Card style={{ marginBottom: 18, backgroundColor: C.primaryLight, borderColor: C.primary }}>
          <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
            <View style={s.bgIcon}>
              <Feather name="shield" size={24} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 17, fontWeight: '700', color: C.primary, marginBottom: 4 }}>Background Check</Text>
              <Sub style={{ marginBottom: 12 }}>
                {state.bgCheckStatus === 'clear' ? 'You\'re cleared. Hosts and roommates can see your verified status.'
                  : state.bgCheckStatus === 'pending' ? 'Your check is in progress — usually 1-2 business days.'
                  : 'Additional layer of security — get verified for $29'}
              </Sub>
              {state.bgCheckStatus === 'clear' ? (
                <Badge variant="success">Cleared</Badge>
              ) : state.bgCheckStatus === 'pending' ? (
                <Badge variant="warning">Pending review</Badge>
              ) : (
                <Button
                  label={startingBg ? 'Starting…' : 'Get Verified · $29'}
                  variant="primary"
                  onPress={onStartBackgroundCheck}
                  disabled={startingBg}
                />
              )}
            </View>
          </View>
        </Card>

        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Feather name="award" size={16} color={C.primary} />
            <H3>Verified Profile Benefits</H3>
          </View>
          <BenefitRow n={1} title="3x More Matches" desc="Verified profiles appear higher in search results" />
          <BenefitRow n={2} title="Trust Badge" desc="Show your verification status to stand out" />
          <BenefitRow n={3} title="Safer Community" desc="Join a network of trusted roommates" />
        </Card>
      </ScrollView>
    </WebPage>
  );
}

function SocialRow({ brand, handle, connected, icon, gradient, solid, last }: {
  brand: string; handle: string; connected?: boolean;
  icon: keyof typeof Feather.glyphMap; gradient?: [string, string]; solid?: string; last?: boolean;
}) {
  return (
    <View style={[s.row, !last && { borderBottomWidth: 1, borderBottomColor: C.lineLight }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={[
          { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: solid || (gradient ? gradient[0] : C.primary) },
          gradient && Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any) : null,
        ]}>
          <Feather name={icon} size={18} color="#fff" />
        </View>
        <View>
          <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{brand}</Text>
          <Sub style={{ fontSize: 12, marginTop: 2 }}>{handle}</Sub>
        </View>
      </View>
      {connected ? <Badge variant="success">Connected</Badge> : <Button label="Connect" variant="ghost" size="sm" onPress={() => notify(`${brand} connect coming soon`)} />}
    </View>
  );
}

function BenefitRow({ n, title, desc }: { n: number; title: string; desc: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
      <View style={s.numChip}>
        <Text style={{ color: C.primary, fontWeight: '700' }}>{n}</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontWeight: '700', color: C.ink, fontSize: 14 }}>{title}</Text>
        <Sub style={{ fontSize: 12, marginTop: 2 }}>{desc}</Sub>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  scoreRing: { width: 120, height: 120, borderRadius: R.full, alignItems: 'center', justifyContent: 'center' },
  scoreInner: { width: 100, height: 100, borderRadius: R.full, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  lbl: { fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 },
  input: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: '#fff', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 12, borderBottomWidth: 0 },
  bgIcon: { width: 56, height: 56, borderRadius: 12, backgroundColor: C.primary, alignItems: 'center', justifyContent: 'center' },
  numChip: { width: 32, height: 32, borderRadius: R.full, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
});
