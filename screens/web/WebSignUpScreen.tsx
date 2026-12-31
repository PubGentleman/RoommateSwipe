import SignupMarketingOptIns, { signupSmsPhoneProblem } from '../../components/announcements/SignupMarketingOptIns';
import { InviteCodeField } from '../../components/boost/InviteCodeField';
import React from 'react';
import { isExistingSignupError, setAuthEmailPrefill, setVerificationPendingEmail } from '../../utils/authRecoveryGuidance';
import { ExistingAccountNotice } from '../../components/auth/ExistingAccountNotice';
import { View, Text, Pressable, StyleSheet, TextInput, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isHostTypeSelectable } from '../../utils/roleAccess';
import { SIGNUP_TOP_LEVEL_ROLES } from '../../utils/signupHostRoles';
import { notify } from './_actions';
import { SocialAuthButtons } from './SocialAuthButtons';
import { savePendingSocialSignup } from '../../utils/pendingSocialSignup';
import { formatAuthErrorMessage, SIGNUP_BUSY_MESSAGE } from '../../utils/authErrorMessage';
import { validateSignup, latestAdultBirthday, nameFieldErrors, joinNameParts, cleanNamePart, NAME_PART_MAX_CHARS, birthdayProblem, isValidEmailFormat, isDisposableEmail, isReservedTestEmail, type NameFieldErrors } from '../../utils/signupValidation';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { PENDING_REFERRAL_KEY } from '../../utils/referralLink';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  D3B2,
  D3AuthShell,
  D3ChoiceCard,
  D3PrimaryButton,
  D3_PHOTOS,
  FONT_DISPLAY,
  FONT_SANS,
} from '../../components/d3/batch2Tokens';

const ROLE_COPY: Record<string, { title: string; subtitle: string }> = {
  renter: { title: 'Rent in NYC', subtitle: 'Rooms, apts & roommates' },
  host: { title: 'List a place', subtitle: 'Host a room or unit' },
};
const ROLES = SIGNUP_TOP_LEVEL_ROLES.map((r) => ({
  key: r.key as 'renter' | 'host',
  title: ROLE_COPY[r.key]?.title ?? r.title,
  subtitle: ROLE_COPY[r.key]?.subtitle ?? r.description,
}));

function WebSignupForm({ onSubmit, children }: { onSubmit: () => void; children: React.ReactNode }) {
  if (Platform.OS === 'web') {
    return React.createElement('form', {
      onSubmit: (e: any) => { e.preventDefault(); onSubmit(); },
      noValidate: true,
      style: { display: 'flex', flexDirection: 'column', gap: 14 },
    }, children);
  }
  return <View style={{ gap: 14 }}>{children}</View>;
}

export default function WebSignUpScreen({ onBackToLogin }: { onBackToLogin?: () => void } = {}) {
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
  const stackTwoCol = width <= 360;

  const [firstName, setFirstName] = React.useState('');
  const [lastName, setLastName] = React.useState('');
  const [nameErrors, setNameErrors] = React.useState<NameFieldErrors>({});
  const [birthday, setBirthday] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [showPassword, setShowPassword] = React.useState(false);
  const [role, setRole] = React.useState<'renter' | 'host'>('renter');
  const [busy, setBusy] = React.useState(false);
  const [existingAccount, setExistingAccount] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  const [emailFieldError, setEmailFieldError] = React.useState<string | null>(null);
  const [birthdayFieldError, setBirthdayFieldError] = React.useState<string | null>(null);
  const [passwordFieldError, setPasswordFieldError] = React.useState<string | null>(null);

  const onContinue = async () => {
    const fieldErrors = nameFieldErrors(firstName, lastName);
    setNameErrors(fieldErrors);
    setFormError(null);
    setExistingAccount(false);
    const smsProblem = signupSmsPhoneProblem();
    let emailProblem: string | null = null;
    if (!isValidEmailFormat(email.trim())) emailProblem = 'Enter a valid email address';
    else if (isDisposableEmail(email)) emailProblem = 'Please use a permanent email address — disposable email domains are not allowed';
    else if (isReservedTestEmail(email)) emailProblem = 'Please use a real email address you can receive mail at';
    const birthdayProblemText = birthdayProblem(birthday);
    const passwordProblem = password.length < 8 ? 'Password must be at least 8 characters' : null;
    setEmailFieldError(emailProblem);
    setBirthdayFieldError(birthdayProblemText);
    setPasswordFieldError(passwordProblem);
    if (smsProblem) { setFormError(smsProblem); return; }
    if (fieldErrors.firstName || fieldErrors.lastName || emailProblem || birthdayProblemText || passwordProblem) return;
    setBusy(true);
    try {
      const isHost = role === 'host';
      const userRole = isHost ? 'host' : 'renter';
      const hostType = isHost ? 'individual' : null;
      const first = cleanNamePart(firstName);
      const last = cleanNamePart(lastName);
      const result = await register(email.trim(), password, joinNameParts(first, last), userRole as any, hostType as any, undefined, first, last, birthday.trim());
      if (result?.needsEmailConfirmation) {
        try {
          setVerificationPendingEmail(result.email);
          navigation.navigate('WebVerificationPending' as any);
        } catch { /* no-op */ }
        return;
      }
      if (role === 'host') {
        try { navigation.navigate('WebHostOnboarding' as any); } catch { /* no-op */ }
      }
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

  const dimStyle = busy ? { opacity: 0.6 } : null;

  return (
    <D3AuthShell
      heroImage={D3_PHOTOS.dinner}
      heroHeading="Find your NYC home & roommates."
      heroSubheading="Free to start for hosts and renters. Direct host messaging and no broker fees."
      testID="web-signup-screen"
    >
      <View style={s.headGroup}>
        <Text role="heading" aria-level={1} style={[s.h1, FONT_DISPLAY]}>Create your account</Text>
        <Text style={[s.lead, FONT_SANS]}>Free to start for hosts and renters.</Text>
      </View>

      <SocialAuthButtons mode="signup" onBusyChange={setBusy} dividerPosition="bottom" beforeSignIn={() => savePendingSocialSignup({ role: role === 'host' ? 'host' : 'renter' })} />

      <WebSignupForm onSubmit={onContinue}>
        <View style={[s.grid2, stackTwoCol ? s.grid1 : null]}>
          <View style={s.field}>
            <Text style={[s.lbl, FONT_SANS]}>First name</Text>
            <TextInput
              value={firstName}
              onChangeText={(v) => { setFirstName(v); if (nameErrors.firstName) setNameErrors((e) => ({ ...e, firstName: undefined })); }}
              placeholder="First name"
              placeholderTextColor={D3B2.ink2}
              autoCapitalize="words"
              autoComplete="given-name"
              accessibilityLabel="First name"
              maxLength={NAME_PART_MAX_CHARS}
              editable={!busy}
              aria-invalid={!!nameErrors.firstName}
              style={[s.input, FONT_SANS, nameErrors.firstName ? s.inputError : null, dimStyle]}
              testID="signup-first-name"
            />
            {nameErrors.firstName ? <Text style={s.err} accessibilityRole="alert">{nameErrors.firstName}</Text> : null}
          </View>
          <View style={s.field}>
            <Text style={[s.lbl, FONT_SANS]}>Last name</Text>
            <TextInput
              value={lastName}
              onChangeText={(v) => { setLastName(v); if (nameErrors.lastName) setNameErrors((e) => ({ ...e, lastName: undefined })); }}
              placeholder="Last name"
              placeholderTextColor={D3B2.ink2}
              autoCapitalize="words"
              autoComplete="family-name"
              accessibilityLabel="Last name"
              maxLength={NAME_PART_MAX_CHARS}
              editable={!busy}
              aria-invalid={!!nameErrors.lastName}
              style={[s.input, FONT_SANS, nameErrors.lastName ? s.inputError : null, dimStyle]}
              testID="signup-last-name"
            />
            {nameErrors.lastName ? <Text style={s.err} accessibilityRole="alert">{nameErrors.lastName}</Text> : null}
          </View>
        </View>

        <View style={s.field}>
          <Text style={[s.lbl, FONT_SANS]}>Email address</Text>
          <TextInput
            value={email}
            onChangeText={(v) => { setEmail(v); if (formError) setFormError(null); if (emailFieldError) setEmailFieldError(null); if (existingAccount) setExistingAccount(false); }}
            placeholder="you@example.com"
            placeholderTextColor={D3B2.ink2}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
            accessibilityLabel="Email address"
            editable={!busy}
            style={[s.input, FONT_SANS, emailFieldError ? s.inputError : null, dimStyle]}
            testID="signup-email"
          />
          {emailFieldError ? <Text style={s.err} accessibilityRole="alert">{emailFieldError}</Text> : null}
        </View>

        <View style={s.field}>
          <Text style={[s.lbl, FONT_SANS]}>Date of birth</Text>
          {Platform.OS === 'web' ? (
            React.createElement('input', {
              type: 'date',
              value: birthday,
              max: latestAdultBirthday(),
              min: '1900-01-01',
              disabled: busy,
              autoComplete: 'bday',
              'aria-label': 'Date of birth',
              'data-testid': 'signup-birthday',
              onChange: (e: any) => { setBirthday(e.target.value); if (formError) setFormError(null); },
              style: {
                width: '100%',
                height: 48,
                boxSizing: 'border-box',
                backgroundColor: '#FFFFFF',
                border: `1px solid ${D3B2.lineInput}`,
                borderRadius: 12,
                padding: '0 14px',
                fontSize: 16,
                color: D3B2.ink,
                fontFamily: "'Inter', system-ui, sans-serif",
                opacity: busy ? 0.6 : 1,
              },
            })
          ) : (
            <TextInput
              value={birthday}
              onChangeText={(v) => { setBirthday(v); if (formError) setFormError(null); }}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={D3B2.ink2}
              autoComplete="birthdate-full"
              accessibilityLabel="Date of birth"
              editable={!busy}
              style={[s.input, FONT_SANS, dimStyle]}
              testID="signup-birthday"
            />
          )}
          {birthdayFieldError ? <Text style={s.err} accessibilityRole="alert" testID="signup-birthday-error">{birthdayFieldError}</Text> : <Text style={[s.sub, FONT_SANS]}>You must be 18 or older to create an account.</Text>}
        </View>

        <View style={s.field}>
          <Text style={[s.lbl, FONT_SANS]}>Password</Text>
          <View style={s.pwWrap}>
            <TextInput
              value={password}
              onChangeText={(v) => { setPassword(v); if (formError) setFormError(null); if (passwordFieldError) setPasswordFieldError(null); }}
              placeholder="At least 8 characters"
              placeholderTextColor={D3B2.ink2}
              secureTextEntry={!showPassword}
              autoComplete="new-password"
              accessibilityLabel="Password"
              editable={!busy}
              style={[s.input, FONT_SANS, { paddingRight: 48, flex: 1 }, dimStyle]}
              testID="signup-password"
            />
            <Pressable
              onPress={() => setShowPassword((v) => !v)}
              style={s.pwToggle}
              accessibilityRole="button"
              accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              hitSlop={6}
            >
              <Feather name={showPassword ? 'eye' : 'eye-off'} size={18} color={D3B2.ink2} />
            </Pressable>
          </View>
          {passwordFieldError ? <Text style={s.err} accessibilityRole="alert" testID="signup-password-error">{passwordFieldError}</Text> : <Text style={[s.sub, FONT_SANS]} testID="signup-password-rules">At least 8 characters.</Text>}
        </View>

        <View style={{ gap: 8 }}>
          <Text style={[s.sectionLbl, FONT_SANS]}>What are you looking for?</Text>
          <View style={[s.grid2, stackTwoCol ? s.grid1 : null]} accessibilityRole="radiogroup">
            {ROLES.filter((r) => isHostTypeSelectable(r.key)).map((r) => (
              <View key={r.key} style={{ flex: 1 }}>
                <D3ChoiceCard
                  title={r.title}
                  subtitle={r.subtitle}
                  selected={role === r.key}
                  disabled={busy}
                  onPress={() => setRole(r.key)}
                  testID={`signup-role-${r.key}`}
                />
              </View>
            ))}
          </View>
        </View>

        <InviteCodeField />

        <SignupMarketingOptIns />

        {existingAccount ? (
          <ExistingAccountNotice
            onLogIn={() => goToExistingAccount('Login')}
            onResetPassword={() => goToExistingAccount('WebForgotPassword')}
          />
        ) : formError ? (
          <View style={s.errBanner} accessibilityRole="alert" testID="signup-form-error">
            <Text style={[s.err, FONT_SANS]}>{formError}</Text>
          </View>
        ) : null}

        <D3PrimaryButton
          title="Create account"
          loadingTitle="Creating account…"
          loading={busy}
          disabled={busy}
          onPress={onContinue}
          testID="signup-submit"
        />
      </WebSignupForm>

      <View style={s.footerRow}>
        <Text style={[s.sub, FONT_SANS]}>Already have an account? </Text>
        <Pressable
          onPress={() => { if (onBackToLogin) { onBackToLogin(); return; } try { navigation.navigate('Login' as any, { redirect: route?.params?.redirect, ref: route?.params?.ref }); } catch { /* no-op */ } }}
          accessibilityRole="link"
          hitSlop={8}
        >
          <Text style={[s.link, FONT_SANS]}>Log in</Text>
        </Pressable>
      </View>
    </D3AuthShell>
  );
}

const s = StyleSheet.create({
  headGroup: { gap: 6 },
  h1: { fontSize: 26, fontWeight: '800', color: D3B2.ink, letterSpacing: -0.5, lineHeight: 31 },
  lead: { fontSize: 15, color: D3B2.ink2, lineHeight: 22 },
  grid2: { flexDirection: 'row', gap: 10 },
  grid1: { flexDirection: 'column' },
  field: { flex: 1, gap: 6 },
  lbl: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  sectionLbl: { fontSize: 15, fontWeight: '700', color: D3B2.ink },
  sub: { fontSize: 14, color: D3B2.ink2, lineHeight: 20 },
  input: {
    width: '100%',
    minHeight: 48,
    backgroundColor: D3B2.surface,
    borderWidth: 1,
    borderColor: D3B2.lineInput,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    color: D3B2.ink,
  },
  inputError: { borderColor: D3B2.link, borderWidth: 1.5 },
  pwWrap: { flexDirection: 'row', alignItems: 'center', position: 'relative' },
  pwToggle: { position: 'absolute', right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  errBanner: {
    backgroundColor: D3B2.tint,
    borderWidth: 1,
    borderColor: 'rgba(198,47,40,0.3)',
    borderRadius: 12,
    padding: 12,
  },
  err: { fontSize: 14, fontWeight: '600', color: D3B2.link, lineHeight: 20 },
  footerRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', flexWrap: 'wrap', paddingTop: 2 },
  link: { fontSize: 14, fontWeight: '600', color: D3B2.link },
});
