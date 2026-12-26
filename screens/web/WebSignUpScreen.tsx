import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isHostTypeSelectable } from '../../utils/roleAccess';
import { Btn } from './host/_shell';
import { notify } from './_actions';
import { SocialAuthButtons } from './SocialAuthButtons';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { UserIcon, HomeIcon, UsersIcon, GridIcon } from '../../components/ui/LucideIcons';
import { AA } from '../../constants/a11yColors';
import { readPendingRedirect, isPendingGroupInviteRedirect, extractGroupInviteCode } from '../../utils/pendingRedirect';
import { formatAuthErrorMessage, SIGNUP_BUSY_MESSAGE } from '../../utils/authErrorMessage';
import { validateSignup, latestAdultBirthday, nameFieldErrors, joinNameParts, cleanNamePart, NAME_PART_MAX_CHARS, type NameFieldErrors } from '../../utils/signupValidation';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { PENDING_REFERRAL_KEY } from '../../utils/referralLink';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { palette } from '../../constants/tokens';
const C = {
  bg: '#F2F3F5', card: '#FFFFFF', ink: '#111111', ink2: '#4A4F55', ink3: '#4A4F55',
  primary: palette.coral, primaryLight: '#FFE9E6', secondary: '#FFB000', line: '#E4E6EB',
  primaryText: palette.coralText,
};

const ROLES = [
  { key: 'renter', title: 'Renter', l1: 'Find roommates', l2: 'in NYC' },
  { key: 'host', title: 'Host', l1: 'List your', l2: 'apartment' },
  { key: 'agent', title: 'Agent', l1: 'List properties &', l2: 'manage clients' },
  { key: 'company', title: 'Company', l1: 'Corporate', l2: 'housing' },
];

function RoleIcon({ roleKey }: { roleKey: string }) {
  switch (roleKey) {
    case 'renter': return <UserIcon size={22} color="#111111" />;
    case 'host': return <HomeIcon size={22} color="#111111" />;
    case 'agent': return <UsersIcon size={22} color="#111111" />;
    default: return <GridIcon size={22} color="#111111" />;
  }
}

function WebSignupForm({ onSubmit, children }: { onSubmit: () => void; children: React.ReactNode }) {
  if (Platform.OS === 'web') {
    return React.createElement('form', {
      onSubmit: (e: any) => { e.preventDefault(); onSubmit(); },
      noValidate: true,
      style: { display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 24 },
    }, children);
  }
  return <View style={{ gap: 14, marginBottom: 24 }}>{children}</View>;
}

export default function WebSignUpScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  React.useEffect(() => {
    const r = route?.params?.redirect;
    if (typeof r === 'string' && r.trim()) savePendingRedirect(r);
    const refParam = typeof route?.params?.ref === 'string' ? route.params.ref : '';
    const urlRef = !refParam && Platform.OS === 'web' && typeof window !== 'undefined'
      ? (new URLSearchParams(window.location.search).get('ref') || '')
      : '';
    const code = (refParam || urlRef).trim().toUpperCase();
    if (code) AsyncStorage.setItem(PENDING_REFERRAL_KEY, code).catch(() => {});
  }, [route?.params?.redirect, route?.params?.ref]);
  const { register } = useAuth();
  const { width } = useWindowDimensions();
  const narrow = width < 820; // phone / small tablet: one column, no side panel
  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [nameErrors, setNameErrors] = React.useState<NameFieldErrors>({});
  const [birthday, setBirthday] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [role, setRole] = React.useState('renter');
  const [busy, setBusy] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const onContinue = async () => {
    const fieldErrors = nameFieldErrors(firstName, lastName);
    setNameErrors(fieldErrors);
    const problem = validateSignup({ firstName, lastName, email, password, birthday });
    setFormError(null);
    if (problem) {
      // Name problems are shown inline under each name box; show other problems inline (no browser alert).
      if (!fieldErrors.firstName && !fieldErrors.lastName) setFormError(problem);
      return;
    }
    setBusy(true);
    try {
      const isHost = role === 'host' || role === 'agent' || role === 'company';
      const userRole = isHost ? 'host' : 'renter';
      const hostType = role === 'host' ? 'individual' : role === 'agent' ? 'agent' : role === 'company' ? 'company' : null;
      // Separate first / last boxes (Errol, Dec 7 2026). The full-name value stays "First Last" so nothing downstream breaks.
      const first = cleanNamePart(firstName);
      const last = cleanNamePart(lastName);
      const result = await register(email.trim(), password, joinNameParts(first, last), userRole as any, hostType as any, undefined, first, last, birthday.trim());
      if (result?.needsEmailConfirmation) {
        try { navigation.navigate('WebVerificationPending' as any, { email: result.email }); } catch { /* no-op */ }
        return;
      }
      if (role === 'host') {
        try { navigation.navigate('WebHostOnboarding' as any); } catch { /* no-op */ }
      } else if (role === 'agent') {
        try { navigation.navigate('WebAgentOnboarding' as any); } catch { /* no-op */ }
      } else if (role === 'company') {
        try { navigation.navigate('WebCompanyOnboarding' as any); } catch { /* no-op */ }
      }
      // Renters: RootNavigator auto-routes to the intent picker (WhatAreYouLookingFor) once user is loaded.
    } catch (e: any) {
      setFormError(formatAuthErrorMessage(e, SIGNUP_BUSY_MESSAGE));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#fff' }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={[s.split, narrow && { flexDirection: 'column' }]}>
        <View style={[s.left, narrow && { padding: 20, paddingTop: 24, justifyContent: 'flex-start' }]}>
          <View style={s.form}>
            <View style={{ marginBottom: 24 }}><WebBrandLogo height={40} /></View>

            <View style={s.steps}>
              <View style={[s.step, s.stepDone]} />
              <View style={s.step} />
              <View style={s.step} />
              <View style={s.step} />
            </View>

            <Text role="heading" aria-level={1} style={s.h1}>Create your account</Text>
            <Text style={s.lead}>Let's start with the basics</Text>

            <WebSignupForm onSubmit={onContinue}>
              <View style={[s.nameRow, narrow && { flexDirection: 'column' }]}>
                <View style={s.nameCol}>
                  <Text style={s.lbl}>First name <Text style={{ color: C.ink3, fontWeight: '500' }}>(required)</Text></Text>
                  <TextInput
                    value={firstName}
                    onChangeText={(v) => { setFirstName(v); if (nameErrors.firstName) setNameErrors((e) => ({ ...e, firstName: undefined })); }}
                    placeholder="Jane"
                    placeholderTextColor={C.ink3}
                    autoCapitalize="words"
                    autoComplete="given-name"
                    accessibilityLabel="First name"
                    maxLength={NAME_PART_MAX_CHARS}
                    aria-invalid={!!nameErrors.firstName}
                    style={[s.input, nameErrors.firstName ? s.inputError : null]}
                  />
                  {nameErrors.firstName ? <Text style={s.err} accessibilityRole="alert">{nameErrors.firstName}</Text> : null}
                </View>
                <View style={s.nameCol}>
                  <Text style={s.lbl}>Last name <Text style={{ color: C.ink3, fontWeight: '500' }}>(required)</Text></Text>
                  <TextInput
                    value={lastName}
                    onChangeText={(v) => { setLastName(v); if (nameErrors.lastName) setNameErrors((e) => ({ ...e, lastName: undefined })); }}
                    placeholder="Doe"
                    placeholderTextColor={C.ink3}
                    autoCapitalize="words"
                    autoComplete="family-name"
                    accessibilityLabel="Last name"
                    maxLength={NAME_PART_MAX_CHARS}
                    aria-invalid={!!nameErrors.lastName}
                    style={[s.input, nameErrors.lastName ? s.inputError : null]}
                  />
                  {nameErrors.lastName ? <Text style={s.err} accessibilityRole="alert">{nameErrors.lastName}</Text> : null}
                </View>
              </View>
              <View>
                <Text style={s.lbl}>Email address <Text style={{ color: C.ink3, fontWeight: '500' }}>(required)</Text></Text>
                <TextInput value={email} onChangeText={setEmail} placeholder="you@example.com" placeholderTextColor={C.ink3} autoCapitalize="none" autoComplete="email" accessibilityLabel="Email address" keyboardType="email-address" style={s.input} />
              </View>
              <View>
                {isPendingGroupInviteRedirect(readPendingRedirect()) ? (
                  <View testID="signup-group-invite-banner" style={{ padding: 12, borderRadius: 8, backgroundColor: '#FFF9E8', borderWidth: 1, borderColor: '#111111', marginBottom: 12 }}>
                    <Text style={{ color: '#111111', fontSize: 13, fontWeight: '700' }}>
                      Sign in or create an account to join your friend's group
                      {extractGroupInviteCode(readPendingRedirect()) ? ` (code ${extractGroupInviteCode(readPendingRedirect())})` : ''}.
                    </Text>
                  </View>
                ) : null}
                <Text style={s.lbl}>Date of birth <Text style={{ color: C.ink3, fontWeight: '500' }}>(required)</Text></Text>
                {React.createElement('input', {
                  type: 'date',
                  value: birthday,
                  max: latestAdultBirthday(),
                  min: '1900-01-01',
                  onChange: (e: any) => setBirthday(e.target.value),
                  'aria-label': 'Date of birth',
                  autoComplete: 'bday',
                  style: { padding: '12px 14px', borderRadius: 10, border: `1px solid ${C.line}`, fontSize: 14, color: C.ink, background: '#fff', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' },
                })}
                <Text style={[s.sub, { marginTop: 6 }]}>You must be 18 or older to create an account.</Text>
              </View>
              <View>
                <Text style={s.lbl}>Password <Text style={{ color: C.ink3, fontWeight: '500' }}>(required)</Text></Text>
                <View style={s.pwWrap}>
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 8 characters"
                    placeholderTextColor={C.ink3}
                    accessibilityLabel="Password"
                    autoComplete="new-password"
                    secureTextEntry={!showPassword}
                    style={[s.input, { paddingRight: 44, flex: 1 }]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    style={s.pwToggle}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Feather name={showPassword ? 'eye-off' : 'eye'} size={18} color={C.ink2} />
                  </Pressable>
                </View>
                <Text style={[s.sub, { marginTop: 6 }]} testID="signup-password-rules">Use at least 8 characters. A mix of letters and numbers is stronger.</Text>
              </View>
            </WebSignupForm>

            <Text role="heading" aria-level={2} style={s.h3}>What are you looking for?</Text>
            <Text style={[s.sub, { marginBottom: 16 }]}>Choose the role that fits you best</Text>

            <View style={s.roleGrid}>
              {ROLES.filter((r) => isHostTypeSelectable(r.key)).map((r) => {
                const sel = role === r.key;
                return (
                  <Pressable
                    key={r.key}
                    onPress={() => setRole(r.key)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${r.title}: ${r.l1} ${r.l2}`}
                    aria-checked={sel}
                    style={[s.roleCard, narrow && { width: '100%' as any }, sel && { borderColor: '#111111', borderLeftWidth: 4, borderLeftColor: palette.coral, backgroundColor: '#FFE9E6' }]}
                  >
                    <View style={{ width: 42, height: 42, borderWidth: 1, borderColor: '#111111', borderRadius: 4, backgroundColor: sel ? palette.coral : '#F4F4F2', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                      <RoleIcon roleKey={r.key} />
                    </View>
                    <Text style={s.roleTitle}>{r.title}</Text>
                    <Text style={s.roleSub}>{r.l1}</Text>
                    <Text style={s.roleSub}>{r.l2}</Text>
                  </Pressable>
                );
              })}
            </View>

            {formError ? (
              <View accessibilityRole="alert" style={{ marginBottom: 12, padding: 10, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.35)' }}>
                <Text style={{ color: '#DC2626', fontSize: 13, fontWeight: '600' }}>{formError}</Text>
              </View>
            ) : null}
            <Btn label={busy ? 'Creating…' : 'Continue'} full onPress={onContinue} />
            <SocialAuthButtons mode="signup" />
            <Text style={[s.sub, { marginTop: 14, textAlign: 'center', lineHeight: 19 }]}>
              By continuing you agree to the{' '}
              <Text accessibilityRole="link" style={{ color: C.primaryText, fontWeight: '700' }} onPress={() => { try { navigation.navigate('WebTermsOfService' as any); } catch { /* no-op */ } }}>Terms of Service</Text>
              {' '}and{' '}
              <Text accessibilityRole="link" style={{ color: C.primaryText, fontWeight: '700' }} onPress={() => { try { navigation.navigate('WebPrivacyPolicy' as any); } catch { /* no-op */ } }}>Privacy Policy</Text>
              {', and acknowledge our '}
              <Text accessibilityRole="link" style={{ color: C.primaryText, fontWeight: '700' }} onPress={() => { try { navigation.navigate('WebTermsOfService' as any, { section: 'fair-housing' }); } catch { /* no-op */ } }}>Fair Housing Notice</Text>
              {'.'}
            </Text>
          </View>
        </View>

        {narrow ? null : <View style={s.right}>
          <View style={{ alignItems: 'flex-start', maxWidth: 360, gap: 16 }}>
            <View style={{ borderWidth: 1, borderColor: '#F4F4F2', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 2 }}>
              <Text style={{ color: '#FFB000', fontSize: 11, fontWeight: '700', letterSpacing: 1 }}>NYC ONLY · 18+ · BETA</Text>
            </View>
            <Text style={s.rTitle}>Find your people.{'\n'}Find your block.</Text>
            <Text style={s.rSub}>Core profile, Discover, and host messaging are free during beta. Optional matching preferences start off by default and are never bundled into Terms.</Text>
          </View>
        </View>}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  split: { flexDirection: 'row', minHeight: '100vh' as any, backgroundColor: '#fff' },
  left: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#fff' },
  form: { width: '100%' as any, maxWidth: 460 },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 24 },
  steps: { flexDirection: 'row', gap: 8, marginBottom: 32 },
  step: { flex: 1, height: 4, backgroundColor: C.line, borderRadius: 2 },
  stepDone: { backgroundColor: C.primary },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  h3: { fontSize: 17, fontWeight: '700', color: C.ink, marginBottom: 8 },
  sub: { fontSize: 13, color: C.ink3 },
  lead: { fontSize: 16, color: C.ink2, marginBottom: 28 },
  lbl: { fontSize: 13, fontWeight: '700', color: C.ink, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 4, borderWidth: 1, borderColor: '#111111', backgroundColor: '#FFFFFF', fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  nameRow: { flexDirection: 'row', gap: 12 },
  nameCol: { flex: 1, minWidth: 0 },
  inputError: { borderColor: '#DC2626' },
  err: { fontSize: 12, color: '#B91C1C', marginTop: 6 },
  pwWrap: { position: 'relative', justifyContent: 'center' },
  pwToggle: { position: 'absolute', right: 6, top: 0, bottom: 0, width: 38, alignItems: 'center', justifyContent: 'center' },
  roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 28 },
  roleCard: { width: 'calc(50% - 6px)' as any, padding: 16, borderRadius: 0, borderWidth: 1, borderColor: '#111111', backgroundColor: '#FFFFFF', alignItems: 'center' },
  roleTitle: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 4 },
  roleSub: { fontSize: 12, color: C.ink3, textAlign: 'center' },
  right: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48, backgroundColor: '#111111', borderLeftWidth: 1, borderLeftColor: '#111111' },
  rTitle: { fontSize: 34, fontWeight: '900', color: '#F4F4F2', lineHeight: 36, textTransform: 'uppercase' as any, letterSpacing: -0.8 },
  rSub: { fontSize: 15, color: '#B8B8B8', lineHeight: 23 },
});
