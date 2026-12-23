import { BADGE_DISCLAIMER } from '../../constants/verification';
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { createVerificationSession } from '../../services/paymentService';
import { PHONE_VERIFICATION_ACTIVE, SELFIE_CHECK_ACTIVE } from '../../constants/verificationFlags';
import { PHONE_CONSENT_COPY, PHONE_CONSENT_STATUS, SELFIE_CONSENT_COPY, SELFIE_CONSENT_STATUS } from '../../constants/verificationConsent';
import { ConsentBlock, IdentityPanel, PhonePanel, VerificationChips } from '../../components/verification/VerificationPanels';
import { usePhoneVerification } from '../../hooks/usePhoneVerification';
import { getMyIdentityCheck, recordConsent, startIdentityCheck } from '../../services/verificationService';
import { getVerificationBadges } from '../../utils/verificationBadges';

import { fetchMyUserRow } from '../../lib/publicColumns';
type VerificationState = {
  emailVerified: boolean;
  phoneVerified: boolean;
  idVerified: boolean;
  selfieVerified: boolean;
  idStatus: string;
  bgCheckStatus: 'none' | 'pending' | 'clear' | 'flagged';
  instagramHandle?: string;
  instagramVerified: boolean;
};

const DEFAULT_STATE: VerificationState = {
  emailVerified: false,
  phoneVerified: false,
  idVerified: false,
  selfieVerified: false,
  idStatus: 'none',
  bgCheckStatus: 'none',
  instagramVerified: false,
};

function computeScore(v: VerificationState) {
  let score = 20; // base for having a profile
  if (v.emailVerified) score += 15;
  if (v.phoneVerified) score += 20;
  if (v.idVerified) score += 20;
  // Background checks are not offered; bgCheckStatus no longer adds to the score.
  if (v.instagramVerified) score += 5;
  return Math.min(100, score);
}

export default function WebVerificationScreen() {
  const { user } = useAuth();
  const [state, setState] = useState<VerificationState>(DEFAULT_STATE);
  const [loading, setLoading] = useState(true);
  const [igInput, setIgInput] = useState('');
  const [savingIg, setSavingIg] = useState(false);
  const [igFeedback, setIgFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [startingId, setStartingId] = useState(false);
  const phone = usePhoneVerification(PHONE_VERIFICATION_ACTIVE);
  const [selfieConsentOpen, setSelfieConsentOpen] = useState(false);
  const [selfieAccepted, setSelfieAccepted] = useState(false);
  const [idMessage, setIdMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const [usrRes, profRes, bgRes] = await Promise.all([
        fetchMyUserRow(),
        supabase.from('profiles').select('instagram_handle, instagram_verified').eq('user_id', user.id).maybeSingle(),
        supabase.from('background_checks')
          .select('status, identity_verified')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const usr: any = usrRes.data || {};
      const prof: any = profRes.data || {};
      const bg: any = bgRes.data || null;
      const v = usr.verification || {};

      // Identity only (Legal no-license limits, row 14): no "clear" / criminal / credit status is ever derived here.
      let bgStatus: VerificationState['bgCheckStatus'] = 'none';
      if (bg) {
        const s = String(bg.status || '').toLowerCase();
        if (s === 'pending' || s === 'processing') bgStatus = 'pending';
      }

      const next: VerificationState = {
        emailVerified: !!(v.email?.verified ?? user.email),
        phoneVerified: !!v.phone?.verified,
        // Each badge shows only what was checked: an ID-only check never lights the selfie badge.
        idVerified: !!(usr.identity_verified || v.government_id?.verified),
        selfieVerified: !!(usr.selfie_verified || v.selfie?.verified),
        idStatus: 'none',
        bgCheckStatus: bgStatus,
        instagramHandle: prof.instagram_handle || '',
        instagramVerified: !!prof.instagram_verified,
      };
      if (SELFIE_CHECK_ACTIVE) { try { next.idStatus = (await getMyIdentityCheck()).status; } catch { /* keep none */ } }
      setState(next);
      setIgInput(next.instagramHandle || '');
    } catch {
      // keep defaults
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const onSaveInstagram = async () => {
    if (!user) return;
    const handle = igInput.trim().replace(/^@/, '');
    if (!handle) {
      if (!state.instagramHandle) { notify('Enter your Instagram handle'); return; }
      setSavingIg(true);
      try {
        const { error } = await supabase
          .from('profiles')
          .upsert({ user_id: user.id, instagram_handle: null }, { onConflict: 'user_id' });
        if (error) throw error;
        setState((s) => ({ ...s, instagramHandle: undefined, instagramVerified: false }));
        setIgFeedback({ kind: 'success', text: 'Instagram handle removed.' });
        notify('Instagram handle removed.');
      } catch (e: any) {
        const msg = e?.message || 'Could not remove Instagram handle';
        setIgFeedback({ kind: 'error', text: msg });
        notify(msg);
      } finally {
        setSavingIg(false);
      }
      return;
    }
    setSavingIg(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .upsert({ user_id: user.id, instagram_handle: handle }, { onConflict: 'user_id' });
      if (error) throw error;
      setState((s) => ({ ...s, instagramHandle: handle, instagramVerified: handle === s.instagramHandle ? s.instagramVerified : false }));
      setIgFeedback({ kind: 'success', text: 'Instagram handle saved. Pending review.' });
      notify('Instagram handle saved. Verification will appear after your account is reviewed.');
    } catch (e: any) {
      const msg = e?.message || 'Could not save Instagram handle';
      setIgFeedback({ kind: 'error', text: msg });
      notify(msg);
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

  const startIdentity = async (withSelfie: boolean) => {
    if (!user) { notify('Please log in first'); return; }
    setStartingId(true); setIdMessage(null);
    try {
      const r = await startIdentityCheck(withSelfie);
      if (r.ok && r.url && typeof window !== 'undefined') { window.location.href = r.url; return; }
      setIdMessage(r.reason === 'rate_limited' ? 'Too many tries today. Please try again tomorrow.' : r.reason === 'consent_required' ? 'Please agree to the ID and selfie check first.' : 'Could not start the check. Please try again.');
    } finally { setStartingId(false); }
  };
  const agreeSelfieConsent = async () => {
    setStartingId(true);
    const okc = await recordConsent('selfie_biometric');
    setStartingId(false);
    if (!okc) { setIdMessage('Could not save your choice. Please try again.'); return; }
    setSelfieConsentOpen(false); setSelfieAccepted(false);
    await startIdentity(true);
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
          <Sub style={{ marginTop: 6 }}>Optional checks. Each badge shows only what was checked.</Sub>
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
                  ? 'You have completed most of the available checks.'
                  : 'Complete more checks if you want others to see them on your profile.'}
              </Sub>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {state.emailVerified ? <Badge variant="success">Email verified</Badge> : null}
                <VerificationChips badges={getVerificationBadges({ identity_verified: state.idVerified, selfie_verified: state.selfieVerified, verification: { phone: { verified: state.phoneVerified } } })} />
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
              {state.phoneVerified ? 'Verified' : PHONE_VERIFICATION_ACTIVE ? 'Not verified' : 'Coming soon'}
            </Badge>
          </View>
          <View style={{ marginTop: 14 }}>
            {PHONE_VERIFICATION_ACTIVE ? (
              <PhonePanel
                state={phone.state}
                onPhone={phone.setPhone} onCode={phone.setCode} onSend={phone.send} onCheck={phone.check} onEdit={phone.editNumber} onRemove={phone.remove}
                consent={<ConsentBlock copy={PHONE_CONSENT_COPY} status={PHONE_CONSENT_STATUS} accepted={phone.accepted} busy={phone.state.busy} onToggle={phone.toggleAccepted} onAgree={phone.agree} onDecline={() => undefined} />}
              />
            ) : (
              <Sub>Phone verification is coming soon.</Sub>
            )}
          </View>
        </Card>

        <Card style={{ marginBottom: 18 }}>
          <View style={s.cardHeader}>
            <View>
              <H3>Government ID</H3>
              <Sub style={{ marginTop: 2 }}>Verify with a government-issued ID</Sub>
            </View>
            <Badge variant={state.idVerified ? 'success' : 'warning'}>
              {state.idVerified ? 'Verified' : 'Not verified'}
            </Badge>
          </View>
          {SELFIE_CHECK_ACTIVE ? (
            <View style={{ marginTop: 12 }}>
              <IdentityPanel
                status={state.idStatus as any} selfieAvailable verified={state.idVerified} selfieMatched={state.selfieVerified} busy={startingId} message={idMessage}
                consent={selfieConsentOpen ? <ConsentBlock copy={SELFIE_CONSENT_COPY} status={SELFIE_CONSENT_STATUS} accepted={selfieAccepted} busy={startingId} onToggle={() => setSelfieAccepted((a) => !a)} onAgree={agreeSelfieConsent} onDecline={() => { setSelfieConsentOpen(false); setSelfieAccepted(false); }} /> : undefined}
                onStartIdOnly={() => startIdentity(false)} onStartWithSelfie={() => setSelfieConsentOpen(true)}
              />
            </View>
          ) : (
            <View style={{ marginTop: 12 }}>
              <Sub>{state.idVerified ? 'Your ID is verified.' : 'ID verification is coming soon.'}</Sub>
            </View>
          )}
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
                  {state.instagramHandle ? (
                    <Button
                      label="Clear"
                      variant="ghost"
                      size="sm"
                      disabled={savingIg}
                      onPress={async () => {
                        if (!user) return;
                        setSavingIg(true);
                        setIgFeedback(null);
                        try {
                          const { error } = await supabase
                            .from('profiles')
                            .upsert({ user_id: user.id, instagram_handle: null }, { onConflict: 'user_id' });
                          if (error) throw error;
                          setIgInput('');
                          setState((s) => ({ ...s, instagramHandle: undefined, instagramVerified: false }));
                          setIgFeedback({ kind: 'success', text: 'Instagram handle removed.' });
                          notify('Instagram handle removed.');
                        } catch (e: any) {
                          const msg = e?.message || 'Could not remove Instagram handle';
                          setIgFeedback({ kind: 'error', text: msg });
                          notify(msg);
                        } finally {
                          setSavingIg(false);
                        }
                      }}
                    />
                  ) : null}
                </View>
                {igFeedback ? (
                  <Text
                    accessibilityRole="alert"
                    testID="ig-feedback"
                    style={{ marginTop: 4, fontSize: 12, color: igFeedback.kind === 'success' ? '#15803D' : '#B91C1C' }}
                  >
                    {igFeedback.text}
                  </Text>
                ) : null}
              </View>
            </View>
            {state.instagramVerified ? <Badge variant="success">Verified</Badge> : state.instagramHandle ? <Badge variant="warning">Pending</Badge> : null}
          </View>

          <SocialRow brand="LinkedIn" handle="Not connected" icon="linkedin" solid="#0A66C2" />
          <SocialRow brand="Facebook" handle="Not connected" icon="facebook" solid="#1877F2" last />
        </Card>

        {/* Legal (Nov 30 2026): the paid "Background Check · $29" card was removed — Rhome does not run background checks. */}
        <Card>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 }}>
            <Feather name="award" size={16} color={C.primary} />
            <H3>What badges mean</H3>
          </View>
          <BenefitRow n={1} title="ID check = identity only" desc="An ID check confirms who you are. It is not a background check, and Rhome does not run background checks." />
          <BenefitRow n={2} title="Badges show what was checked" desc={BADGE_DISCLAIMER} />
          <BenefitRow n={3} title="No ranking boost" desc="Checks do not change where you appear in matches or search." />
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
