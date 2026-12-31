import SignupMarketingOptIns, { signupSmsPhoneProblem } from '../../components/announcements/SignupMarketingOptIns';
import { InviteCodeField } from '../../components/boost/InviteCodeField';
import React from 'react';
import { isExistingSignupError, setAuthEmailPrefill, setVerificationPendingEmail } from '../../utils/authRecoveryGuidance';
import { ExistingAccountNotice } from '../../components/auth/ExistingAccountNotice';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, ScrollView, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isHostTypeSelectable } from '../../utils/roleAccess';
import { SIGNUP_TOP_LEVEL_ROLES } from '../../utils/signupHostRoles';
import { Btn } from './host/_shell';
import { notify } from './_actions';
import { SocialAuthButtons } from './SocialAuthButtons';
import { savePendingSocialSignup } from '../../utils/pendingSocialSignup';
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

// Dec 27 2026 (Errol): two top-level choices only. Host roles (Live-in Host, Landlord / Owner, Licensed Agent,
// Management Company) are picked once during host onboarding, from the shared utils/signupHostRoles metadata.
const ROLES = SIGNUP_TOP_LEVEL_ROLES.map((r) => ({
  key: r.key,
  title: r.title,
  l1: r.description,
  l2: '',
}));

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
  const [existingAccount, setExistingAccount] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);

  const onContinue = async () => {
    const fieldErrors = nameFieldErrors(firstName, lastName);
    setNameErrors(fieldErrors);
    const problem = validateSignup({ firstName, lastName, email, password, birthday });
    setFormError(null);
    setExistingAccount(false);
    {
      const smsProblem = signupSmsPhoneProblem();
      if (smsProblem) { setFormError(smsProblem); return; }
    }
    if (problem) {
      // Name problems are shown inline under each name box; show other problems inline (no browser alert).
      if (!fieldErrors.firstName && !fieldErrors.lastName) setFormError(problem);
      return;
    }
    setBusy(true);
    try {
      const isHost = role === 'host';
      const userRole = isHost ? 'host' : 'renter';
      // Host type stays 'individual' at sign-up; the 4-role choice happens once in host onboarding.
      const hostType = role === 'host' ? 'individual' : null;
      // Separate first / last boxes (Errol, Dec 7 2026). The full-name value stays "First Last" so nothing downstream breaks.
      const first = cleanNamePart(firstName);
      const last = cleanNamePart(lastName);
      const result = await register(email.trim(), password, joinNameParts(first, last), userRole as any, hostType as any, undefined, first, last, birthday.trim());
      if (result?.needsEmailConfirmation) {
        try { setVerificationPendingEmail(result.email);
        navigation.navigate('WebVerificationPending' as any); } catch { /* no-op */ }
        return;
      }
      if (role === 'host') {
        try { navigation.navigate('WebHostOnboarding' as any); } catch { /* no-op */ }
      }
      // Renters: RootNavigator auto-routes to the intent picker (WhatAreYouLookingFor) once user is loaded.
    } catch (e: any) {
      setExistingAccount(isExistingSignupError(e));
      setFormError(formatAuthErrorMessage(e, SIGNUP_BUSY_MESSAGE));
    } finally {
      setBusy(false);
    }
  };

  const goToExistingAccount = (destination: 'Login' | 'WebForgotPassword') => {
    try {
      setAuthEmailPrefill(email);
      navigation.navigate(destination as any);
    } catch {
      notify('Could not open that page. Please try again.');
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#F2F3F5' }} contentContainerStyle={{ flexGrow: 1 }}>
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
                  <View testID="signup-group-invite-banner" style={{ padding: 12, borderRadius: 12, backgroundColor: '#FFF1D6', marginBottom: 12 }}>
                    <Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>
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
                  style: { padding: '12px 14px', borderRadius: 10, border: `1px solid ${C.line}`, fontSize: 16, color: C.ink, background: '#fff', width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' },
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
              {/* CTO-66: optional invite code, prefilled from ?ref= or the invite link. Never blocks Create account. */}
              <InviteCodeField initial={typeof route?.params?.ref === 'string' ? route.params.ref : null} />
              <SignupMarketingOptIns />
            </WebSignupForm>

            <Text role="heading" aria-level={2} style={s.h3}>What are you looking for?</Text>
            <Text style={[s.sub, { marginBottom: 16 }]}>Pick one to get started</Text>

            <View style={[s.roleGrid, formError && existingAccount ? { marginBottom: 0 } : null]}>
              {ROLES.filter((r) => isHostTypeSelectable(r.key)).map((r) => {
                const sel = role === r.key;
                return (
                  <Pressable
                    key={r.key}
                    onPress={() => setRole(r.key)}
                    accessibilityRole="radio"
                    accessibilityLabel={`${r.title}: ${r.l1} ${r.l2}`}
                    aria-checked={sel}
                    style={[s.roleCard, narrow && { padding: 12 }, sel && { borderColor: palette.coral, borderWidth: 2, backgroundColor: '#FFE9E6' }]}
                  >
                    <View style={{ width: 42, height: 42, borderRadius: 999, backgroundColor: sel ? palette.coral : '#F2F3F5', alignItems: 'center', justifyContent: 'center', marginBottom: 10 }}>
                      <RoleIcon roleKey={r.key} />
                    </View>
                    <Text style={s.roleTitle}>{r.title}</Text>
                    <Text style={s.roleSub}>{r.l1}</Text>
                    <Text style={s.roleSub}>{r.l2}</Text>
                  </Pressable>
                );
              })}
            </View>

            {formError && existingAccount ? (
              <ExistingAccountNotice
                onLogIn={() => goToExistingAccount('Login')}
                onResetPassword={() => goToExistingAccount('WebForgotPassword')}
              />
            ) : formError ? (
              <View accessibilityRole="alert" style={{ marginBottom: 12, padding: 10, borderRadius: 8, backgroundColor: 'rgba(239,68,68,0.10)', borderWidth: 1, borderColor: 'rgba(239,68,68,0.35)' }}>
                <Text style={{ color: '#DC2626', fontSize: 14, fontWeight: '600' }}>{formError}</Text>
              </View>
            ) : null}
            <Btn label={busy ? 'Creating…' : 'Continue'} full onPress={onContinue} />
            <SocialAuthButtons mode="signup" beforeSignIn={() => savePendingSocialSignup({ role: role === 'host' ? 'host' : 'renter' })} />
            <Text style={[s.sub, { marginTop: 14, textAlign: 'center', lineHeight: 19 }]}>
              By continuing you agree to the{' '}
              <Text accessibilityRole="link" style={{ color: C.primaryText, fontWeight: '700' }} onPress={() => { try { navigation.navigate('WebTermsOfService' as any); } catch { /* no-op */ } }}>Terms of Service</Text>
              {' '}and{' '}
              <Text accessibilityRole="link" style={{ color: C.primaryText, fontWeight: '700' }} onPress={() => { try { navigation.navigate('WebPrivacyPolicy' as any); } catch { /* no-op */ } }}>Privacy Policy</Text>
              {', and acknowledge our '}
              <Text accessibilityRole="link" style={{ color: C.primaryText, fontWeight: '700' }} onPress={() => { try { navigation.navigate('WebFairHousing' as any); } catch { /* no-op */ } }}>Fair Housing Notice</Text>
              {'.'}
            </Text>
          </View>
        </View>

        {narrow ? null : <View style={s.right}>
          <View style={{ alignItems: 'flex-start', maxWidth: 360, gap: 16 }}>
            <View style={{ backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E4E6EB', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ color: '#111111', fontSize: 14, fontWeight: '700' }}>NYC only · 18+</Text>
            </View>
            <Text style={s.rTitle}>Find your people.{'\n'}Find your block.</Text>
            <Text style={s.rSub}>Core profile, Discover, and host messaging are free right now. Optional matching preferences start off by default and are never bundled into Terms.</Text>
          </View>
        </View>}
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  split: { flexDirection: 'row', minHeight: '100vh' as any, backgroundColor: '#F2F3F5' },
  left: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, backgroundColor: '#F2F3F5' },
  form: { width: '100%' as any, maxWidth: 524, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 32, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', ...(Platform.OS === 'web' ? ({ boxShadow: '0 4px 16px rgba(17,17,17,0.06)' } as any) : { shadowColor: '#111111', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.06, shadowRadius: 16, elevation: 2 }) },
  logo: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 24 },
  steps: { flexDirection: 'row', gap: 8, marginBottom: 32 },
  step: { flex: 1, height: 4, backgroundColor: C.line, borderRadius: 2 },
  stepDone: { backgroundColor: C.primary },
  h1: { fontSize: 26, fontWeight: '800', color: C.ink, marginBottom: 8 },
  h3: { fontSize: 17, fontWeight: '700', color: C.ink, marginBottom: 8 },
  sub: { fontSize: 14, color: C.ink3 },
  lead: { fontSize: 16, color: C.ink2, marginBottom: 28 },
  lbl: { fontSize: 14, fontWeight: '700', color: C.ink, marginBottom: 8 },
  input: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: '#E4E6EB', backgroundColor: '#FFFFFF', fontSize: 16, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  nameRow: { flexDirection: 'row', gap: 12 },
  nameCol: { flex: 1, minWidth: 0 },
  inputError: { borderColor: '#DC2626' },
  err: { fontSize: 14, color: '#B91C1C', marginTop: 6 },
  pwWrap: { position: 'relative', justifyContent: 'center' },
  pwToggle: { position: 'absolute', right: 6, top: 0, bottom: 0, width: 38, alignItems: 'center', justifyContent: 'center' },
  roleGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 28 },
  roleCard: { width: 'calc(50% - 6px)' as any, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: '#E4E6EB', backgroundColor: '#FFFFFF', alignItems: 'center', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {}) },
  roleTitle: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 4 },
  roleSub: { fontSize: 14, color: C.ink3, textAlign: 'center' },
  right: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 48, backgroundColor: '#FFFFFF', borderLeftWidth: 1, borderLeftColor: '#E4E6EB' },
  rTitle: { fontSize: 34, fontWeight: '800', color: '#111111', lineHeight: 40, letterSpacing: -0.8 },
  rSub: { fontSize: 15, color: '#4A4F55', lineHeight: 23 },
});
