import { B8 as B8Tokens, B8Card as B8VerifyCard, B8Button as B8VerifyButton, B8LinkRow as B8VerifyLink, B8Pill as B8VerifyPill } from '../../components/batch8/b8ui';
import React, { useState, useMemo } from 'react';
import WebVerificationScreen from '../web/WebVerificationScreen';
import { View, StyleSheet, Pressable, TextInput, Modal, ActivityIndicator, Platform } from 'react-native';
import { Feather } from '../../components/VectorIcons';
import { WebView } from 'react-native-webview';
import * as WebBrowser from 'expo-web-browser';
import { ScreenKeyboardAwareScrollView } from '../../components/ScreenKeyboardAwareScrollView';
import { AppHeader } from '../../components/AppHeader';
import { ThemedText } from '../../components/ThemedText';
import { useTheme } from '../../hooks/useTheme';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import { Typography, Spacing } from '../../constants/theme';
import { getVerificationLevel, getVerificationLabel } from '../../components/VerificationBadge';
import { TrustBadge } from '../../components/TrustBadge';
import { calculateTrustScore } from '../../utils/trustScore';
import { isDev } from '../../utils/envUtils';
import { supabase } from '../../lib/supabase';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { ProfileStackParamList } from '../../navigation/ProfileStackNavigator';
import { withTimeout } from '../../utils/asyncHelpers';
import { PHONE_VERIFICATION_ACTIVE, SELFIE_CHECK_ACTIVE } from '../../constants/verificationFlags';
import { PHONE_CONSENT_COPY, PHONE_CONSENT_STATUS, SELFIE_CONSENT_COPY, SELFIE_CONSENT_STATUS } from '../../constants/verificationConsent';
import { ConsentBlock, IdentityPanel, PhonePanel, VerificationChips } from '../../components/verification/VerificationPanels';
import { usePhoneVerification } from '../../hooks/usePhoneVerification';
import { getMyIdentityCheck, recordConsent, startIdentityCheck } from '../../services/verificationService';
import { getVerificationBadges } from '../../utils/verificationBadges';

import { fetchMyUserRow } from '../../lib/publicColumns';
import { palette } from '../../constants/tokens';
type Props = NativeStackScreenProps<ProfileStackParamList, 'Verification'>;

export function VerificationScreen({ navigation, route }: Props) {
  if (Platform.OS === 'web') return <WebVerificationScreen />;
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { user, updateUser } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const verification = user?.verification;
  const level = getVerificationLevel(verification);
  const fromHostPurchase = route.params?.fromHostPurchase ?? false;

  const phone = usePhoneVerification(PHONE_VERIFICATION_ACTIVE);
  const [selfieConsentOpen, setSelfieConsentOpen] = useState(false);
  const [selfieAccepted, setSelfieAccepted] = useState(false);
  const [idStatus, setIdStatus] = useState<string>('none');
  const [idMessage, setIdMessage] = useState<string | null>(null);
  const [idUploading, setIdUploading] = useState(false);
  const [socialPlatform, setSocialPlatform] = useState<'instagram' | 'linkedin' | 'facebook' | null>(null);
  const [socialUsername, setSocialUsername] = useState('');
  const [socialProfileOpened, setSocialProfileOpened] = useState(false);
  const [socialLinking, setSocialLinking] = useState(false);
  const [hostIdUploading, setHostIdUploading] = useState(false);
  const [plaidVerificationUrl, setPlaidVerificationUrl] = useState<string | null>(null);
  const [showPlaidWebView, setShowPlaidWebView] = useState(false);

  const trustScore = useMemo(() => calculateTrustScore(
    verification,
    user?.background_check_status,
    null,
    0,
    user?.createdAt
  ), [verification, user?.background_check_status, user?.createdAt]);

  const govIdVerified = verification?.government_id?.verified === true;

  React.useEffect(() => {
    if (!SELFIE_CHECK_ACTIVE) return;
    getMyIdentityCheck().then((r) => setIdStatus(r.status)).catch(() => undefined);
  }, []);

  // Stripe Identity (ID only, or ID + selfie match). Opens Stripe's hosted page in the in-app browser; the badge comes from the webhook, never from this device.
  const startStripeIdentity = async (withSelfie: boolean) => {
    setIdUploading(true); setIdMessage(null);
    try {
      const r = await startIdentityCheck(withSelfie);
      if (r.ok && r.url) {
        await WebBrowser.openBrowserAsync(r.url);
        setIdStatus((await getMyIdentityCheck()).status);
        await pollForVerificationStatus();
      } else {
        setIdMessage(r.reason === 'rate_limited' ? 'Too many tries today. Please try again tomorrow.' : r.reason === 'consent_required' ? 'Please agree to the ID and selfie check first.' : 'Could not start the check. Please try again.');
      }
    } finally {
      setIdUploading(false);
    }
  };
  const agreeSelfieConsent = async () => {
    setIdUploading(true);
    const okc = await recordConsent('selfie_biometric');
    setIdUploading(false);
    if (!okc) { setIdMessage('Could not save your choice. Please try again.'); return; }
    setSelfieConsentOpen(false); setSelfieAccepted(false);
    await startStripeIdentity(true);
  };

  const pollForVerificationStatus = async () => {
    if (!user) return;
    let attempts = 0;
    const maxAttempts = 10;
    const interval = 2000;

    const check = async (): Promise<void> => {
      attempts++;
      try {
        const { data } = await fetchMyUserRow();

        const verified = !!data?.identity_verified;
        if (verified) {
          const newVerification = {
            ...verification,
            government_id: {
              verified: true,
              verifiedAt: data?.identity_verified_at || new Date().toISOString(),
              provider: 'plaid',
            },
          };
          await updateUser({
            verification: newVerification,
            // An ID check is not a background check — never mark background_check_status 'clear' here.
            identity_verified: true,
            identity_verified_at: data?.identity_verified_at || new Date().toISOString(),
          });
          await showAlert({ title: 'Verified', message: 'Your identity has been verified successfully.', variant: 'success' });
          return;
        }
      } catch (_e) {}

      if (attempts < maxAttempts) {
        await new Promise(res => setTimeout(res, interval));
        return check();
      } else {
        await showAlert({ title: 'Verification Pending', message: 'Your ID is being reviewed. This usually takes a few minutes. We\'ll notify you when it\'s complete.', variant: 'info' });
      }
    };

    await check();
  };

  const handleVerifyId = async () => {
    if (!user) return;
    setIdUploading(true);

    if (isDev) {
      setTimeout(async () => {
        const newVerification = {
          ...verification,
          government_id: { verified: true, verifiedAt: new Date().toISOString(), provider: 'plaid' },
        };
        await updateUser({ verification: newVerification });
        setIdUploading(false);
        await showAlert({ title: 'ID Verified (Dev)', message: 'Simulated verification complete.', variant: 'success' });
      }, 1500);
      return;
    }

    try {
      const { data, error } = await withTimeout(
        supabase.functions.invoke('create-background-check', {
          body: { checkType: 'standard' },
        }),
        30000,
        'create-background-check'
      );

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (data?.sandbox || !data?.shareableUrl) {
        const newVerification = {
          ...verification,
          government_id: { verified: true, verifiedAt: new Date().toISOString(), provider: 'plaid' },
        };
        await updateUser({ verification: newVerification });
        setIdUploading(false);
        await showAlert({ title: 'ID Verified', message: 'Sandbox mode: Your government ID has been auto-verified for testing.', variant: 'success' });
      } else if (data?.shareableUrl) {
        setPlaidVerificationUrl(data.shareableUrl);
        setShowPlaidWebView(true);
        setIdUploading(false);
      } else {
        await showAlert({ title: 'Error', message: 'Could not start identity verification. Please try again.', variant: 'warning' });
        setIdUploading(false);
      }
    } catch (err: any) {
      await showAlert({ title: 'Verification Error', message: err?.message || 'Failed to start identity verification. Please try again later.', variant: 'warning' });
      setIdUploading(false);
    }
  };

  const handlePlaidVerificationComplete = async () => {
    setShowPlaidWebView(false);
    setPlaidVerificationUrl(null);
    await pollForVerificationStatus();
  };

  const getSocialProfileUrl = (platform: string, username: string) => {
    const handle = username.replace(/^@/, '').trim();
    switch (platform) {
      case 'instagram': return `https://instagram.com/${handle}`;
      case 'linkedin': return `https://linkedin.com/in/${handle}`;
      case 'facebook': return `https://facebook.com/${handle}`;
      default: return '';
    }
  };

  const handleSelectPlatform = (platform: 'instagram' | 'linkedin' | 'facebook') => {
    if (socialPlatform === platform) {
      setSocialPlatform(null);
      setSocialUsername('');
      setSocialProfileOpened(false);
    } else {
      setSocialPlatform(platform);
      setSocialUsername('');
      setSocialProfileOpened(false);
    }
  };

  const handleOpenSocialProfile = async () => {
    if (!socialPlatform || !socialUsername.trim()) {
      await showAlert({ title: 'Username Required', message: 'Please enter your username or profile handle.', variant: 'warning' });
      return;
    }
    const url = getSocialProfileUrl(socialPlatform, socialUsername);
    await WebBrowser.openBrowserAsync(url);
    setSocialProfileOpened(true);
  };

  const handleConfirmSocialLink = async () => {
    if (!socialPlatform || !socialUsername.trim()) return;
    if (!socialProfileOpened) {
      await showAlert({ title: 'Review Your Profile', message: 'Please open and review your profile first to confirm it belongs to you.', variant: 'warning' });
      return;
    }
    const confirmed = await confirm({
      title: 'Confirm Account',
      message: `You are linking your ${socialPlatform.charAt(0).toUpperCase() + socialPlatform.slice(1)} account "@${socialUsername.replace(/^@/, '').trim()}" to your Rhome profile. Other users will be able to see this linked account.\n\nIs this your account?`,
      confirmText: 'Yes, Link Account',
      cancelText: 'Cancel',
      variant: 'info',
    });
    if (!confirmed) return;
    setSocialLinking(true);
    const handle = socialUsername.replace(/^@/, '').trim();
    const profileUrl = getSocialProfileUrl(socialPlatform, socialUsername);
    const newVerification = {
      ...verification,
      social_media: {
        verified: true,
        verifiedAt: new Date().toISOString(),
        platform: socialPlatform,
        username: handle,
        profileUrl,
      },
    };
    await updateUser({ verification: newVerification });
    setSocialLinking(false);
    setSocialPlatform(null);
    setSocialUsername('');
    setSocialProfileOpened(false);
    await showAlert({
      title: 'Account Linked',
      message: `Your ${socialPlatform.charAt(0).toUpperCase() + socialPlatform.slice(1)} account has been linked and verified.`,
      variant: 'success',
    });
  };

  const progressPercent = Math.round((level / 3) * 100);
  const progressColor = level >= 1 ? B8Tokens.ink : B8Tokens.muted;

  return (
    <>
    <AppHeader
      title="Verification & screening"
      mode="back"
      onBack={() => navigation.goBack()}
      role={user?.role === 'host' ? 'host' : 'renter'}
    />
    <ScreenKeyboardAwareScrollView style={{ backgroundColor: B8Tokens.canvas }} contentContainerStyle={{ backgroundColor: B8Tokens.canvas }}>
      <View style={styles.container}>
        <View style={[styles.statusCard, { backgroundColor: B8Tokens.card, borderColor: B8Tokens.line }]}>
          <View style={styles.statusHeader}>
            <View style={[styles.statusIconContainer, { backgroundColor: progressColor + '20' }]}>
              <Feather name="shield" size={28} color={progressColor} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.h3]}>{getVerificationLabel(level)}</ThemedText>
              <ThemedText style={[Typography.caption, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary, marginTop: 2 }]}>
                {level}/3 verifications completed
              </ThemedText>
            </View>
          </View>
          <View style={{ marginTop: Spacing.sm }}>
            <TrustBadge trustScore={trustScore} size="medium" showScore />
          </View>
          <View style={{ marginTop: Spacing.sm }}>
            <VerificationChips badges={getVerificationBadges({ identity_verified: user?.verification?.government_id?.verified === true, selfie_verified: user?.verification?.selfie?.verified === true, verification })} />
          </View>
          <View style={[styles.progressBarBackground, { backgroundColor: theme.border, marginTop: Spacing.sm }]}>
            <View style={[styles.progressBarFill, { width: `${progressPercent}%`, backgroundColor: progressColor }]} />
          </View>
          <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary, marginTop: Spacing.sm }]}>
            Checks are optional. Each badge shows only what was checked.
          </ThemedText>
        </View>

        {isDev && (
          <View style={[styles.verificationItem, { backgroundColor: B8Tokens.card, borderColor: palette.coral }]}>
            <ThemedText style={[Typography.body, { fontWeight: '700', color: palette.coral, marginBottom: 8 }]}>[DEV] Quick Actions</ThemedText>
            <Pressable
              style={[styles.actionButton, { backgroundColor: palette.coral }]}
              onPress={async () => {
                const newVerification = {
                  ...verification,
                  phone: { verified: true, verifiedAt: new Date().toISOString() },
                  government_id: { verified: true, verifiedAt: new Date().toISOString() },
                  social_media: { verified: true, verifiedAt: new Date().toISOString(), platform: 'instagram', username: 'rhome_user', profileUrl: 'https://instagram.com/rhome_user' },
                };
                await updateUser({ verification: newVerification });
                await showAlert({ title: 'Dev Mode', message: 'All verifications marked as complete', variant: 'info' });
              }}
            >
              <Feather name="check-circle" size={14} color={theme.text} style={{ marginRight: 4 }} />
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.text, fontWeight: '600' }]}>Skip All Verification</ThemedText>
            </Pressable>
          </View>
        )}

        <View style={[styles.verificationItem, { backgroundColor: B8Tokens.card, borderColor: B8Tokens.line }]}>
          <View style={styles.verificationHeader}>
            <View style={[styles.verificationIcon, { backgroundColor: verification?.phone?.verified ? '#E8F6EE' : theme.backgroundDefault }]}>
              <Feather name="phone" size={22} color={verification?.phone?.verified ? '#146C3C' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Phone Number</ThemedText>
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary }]}>
                {PHONE_VERIFICATION_ACTIVE ? 'Verify your phone number with a text message' : 'Coming soon'}
              </ThemedText>
            </View>
            {verification?.phone?.verified ? (
              <View style={[styles.verifiedTag, { backgroundColor: '#E8F6EE' }]}>
                <Feather name="check" size={14} color="#146C3C" />
                <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: '#146C3C', fontWeight: '600', marginLeft: 4 }]}>Completed</ThemedText>
              </View>
            ) : null}
          </View>
          {PHONE_VERIFICATION_ACTIVE ? (
            <View style={styles.verificationAction}>
              <PhonePanel
                state={phone.state}
                onPhone={phone.setPhone} onCode={phone.setCode} onSend={phone.send} onCheck={phone.check} onEdit={phone.editNumber} onRemove={phone.remove}
                consent={<ConsentBlock copy={PHONE_CONSENT_COPY} status={PHONE_CONSENT_STATUS} accepted={phone.accepted} busy={phone.state.busy} onToggle={phone.toggleAccepted} onAgree={phone.agree} onDecline={() => undefined} />}
              />
            </View>
          ) : !verification?.phone?.verified ? (
            <View style={styles.verificationAction}>
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary }]}>Phone verification is coming soon.</ThemedText>
            </View>
          ) : null}
        </View>

        <View style={[styles.verificationItem, { backgroundColor: B8Tokens.card, borderColor: B8Tokens.line }]}>
          <View style={styles.verificationHeader}>
            <View style={[styles.verificationIcon, { backgroundColor: verification?.government_id?.verified ? '#E8F6EE' : theme.backgroundDefault }]}>
              <Feather name="credit-card" size={22} color={verification?.government_id?.verified ? '#146C3C' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Identity check</ThemedText>
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary }]}>
                ID and selfie match (identity only)
              </ThemedText>
            </View>
            {verification?.government_id?.verified ? (
              <View style={[styles.verifiedTag, { backgroundColor: '#E8F6EE' }]}>
                <Feather name="check" size={14} color="#146C3C" />
                <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: '#146C3C', fontWeight: '600', marginLeft: 4 }]}>Completed</ThemedText>
              </View>
            ) : null}
          </View>
          {SELFIE_CHECK_ACTIVE ? (
            <View style={styles.verificationAction}>
              <IdentityPanel
                status={idStatus as any} selfieAvailable verified={verification?.government_id?.verified === true} selfieMatched={user?.verification?.selfie?.verified === true}
                busy={idUploading} message={idMessage}
                consent={selfieConsentOpen ? <ConsentBlock copy={SELFIE_CONSENT_COPY} status={SELFIE_CONSENT_STATUS} accepted={selfieAccepted} busy={idUploading} onToggle={() => setSelfieAccepted((a) => !a)} onAgree={agreeSelfieConsent} onDecline={() => { setSelfieConsentOpen(false); setSelfieAccepted(false); }} /> : undefined}
                onStartIdOnly={() => startStripeIdentity(false)} onStartWithSelfie={() => setSelfieConsentOpen(true)}
              />
            </View>
          ) : !verification?.government_id?.verified ? (
            <View style={styles.verificationAction}>
              <Pressable
                style={[styles.actionButton, { backgroundColor: B8Tokens.coral, opacity: idUploading ? 0.6 : 1 }]}
                onPress={handleVerifyId}
                disabled={idUploading}
              >
                {idUploading ? (
                  <ActivityIndicator size="small" color={theme.text} style={{ marginRight: Spacing.xs }} />
                ) : (
                  <Feather name="shield" size={16} color={theme.text} style={{ marginRight: Spacing.xs }} />
                )}
                <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                  {idUploading ? 'Starting identity check...' : 'Start identity check'}
                </ThemedText>
              </Pressable>
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
                Confirms your ID and matches your selfie. This is an identity check only, not a background check.
              </ThemedText>
            </View>
          ) : null}
        </View>

        <View style={[styles.verificationItem, { backgroundColor: B8Tokens.card, borderColor: verification?.social_media?.verified ? '#146C3C' : B8Tokens.line }]}>
          <View style={styles.verificationHeader}>
            <View style={[styles.verificationIcon, { backgroundColor: verification?.social_media?.verified ? '#E8F6EE' : theme.backgroundDefault }]}>
              <Feather name="globe" size={22} color={verification?.social_media?.verified ? '#146C3C' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Social Media</ThemedText>
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary }]}>
                {verification?.social_media?.verified
                  ? `@${verification.social_media.username} on ${verification.social_media.platform?.charAt(0).toUpperCase()}${verification.social_media.platform?.slice(1)}`
                  : 'Link a social media account to verify your identity'}
              </ThemedText>
            </View>
            {verification?.social_media?.verified ? (
              <View style={[styles.verifiedTag, { backgroundColor: '#E8F6EE' }]}>
                <Feather name="check" size={14} color="#146C3C" />
                <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: '#146C3C', fontWeight: '600', marginLeft: 4 }]}>Linked</ThemedText>
              </View>
            ) : null}
          </View>

          {verification?.social_media?.verified ? (
            <View style={styles.verificationAction}>
              <Pressable
                onPress={() => {
                  const url = verification.social_media?.profileUrl;
                  if (url) WebBrowser.openBrowserAsync(url);
                }}
                style={[styles.actionButton, { backgroundColor: theme.backgroundDefault }]}
              >
                <Feather name="external-link" size={14} color={theme.textMuted} style={{ marginRight: Spacing.xs }} />
                <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textMuted, fontWeight: '600' }]}>View Profile</ThemedText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.verificationAction}>
              <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary, marginBottom: Spacing.sm }]}>
                Choose a platform to link:
              </ThemedText>
              <View style={styles.socialButtons}>
                <Pressable
                  style={[styles.socialButton, {
                    backgroundColor: socialPlatform === 'instagram' ? '#E1306C30' : '#E1306C15',
                    borderColor: socialPlatform === 'instagram' ? '#E1306C' : '#E1306C60',
                    borderWidth: socialPlatform === 'instagram' ? 1.5 : 1,
                  }]}
                  onPress={() => handleSelectPlatform('instagram')}
                >
                  <Feather name="instagram" size={18} color="#E1306C" />
                </Pressable>
                <Pressable
                  style={[styles.socialButton, {
                    backgroundColor: socialPlatform === 'linkedin' ? '#0A66C230' : '#0A66C215',
                    borderColor: socialPlatform === 'linkedin' ? '#0A66C2' : '#0A66C260',
                    borderWidth: socialPlatform === 'linkedin' ? 1.5 : 1,
                  }]}
                  onPress={() => handleSelectPlatform('linkedin')}
                >
                  <Feather name="linkedin" size={18} color="#0A66C2" />
                </Pressable>
                <Pressable
                  style={[styles.socialButton, {
                    backgroundColor: socialPlatform === 'facebook' ? '#1877F230' : '#1877F215',
                    borderColor: socialPlatform === 'facebook' ? '#1877F2' : '#1877F260',
                    borderWidth: socialPlatform === 'facebook' ? 1.5 : 1,
                  }]}
                  onPress={() => handleSelectPlatform('facebook')}
                >
                  <Feather name="facebook" size={18} color="#1877F2" />
                </Pressable>
              </View>

              {socialPlatform ? (
                <View style={{ marginTop: Spacing.md, gap: Spacing.sm }}>
                  <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary }]}>
                    Enter your {socialPlatform.charAt(0).toUpperCase() + socialPlatform.slice(1)} {socialPlatform === 'linkedin' ? 'profile slug' : 'username'}:
                  </ThemedText>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.backgroundDefault, color: theme.text, borderColor: B8Tokens.line }]}
                    placeholder={socialPlatform === 'linkedin' ? 'e.g. john-doe' : `@${socialPlatform === 'instagram' ? 'yourhandle' : 'yourname'}`}
                    placeholderTextColor={theme.textSecondary}
                    value={socialUsername}
                    onChangeText={(text) => {
                      setSocialUsername(text);
                      setSocialProfileOpened(false);
                    }}
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                  <Pressable
                    style={[styles.actionButton, {
                      backgroundColor: socialUsername.trim() ? B8Tokens.line : theme.backgroundDefault,
                      opacity: socialUsername.trim() ? 1 : 0.5,
                    }]}
                    onPress={handleOpenSocialProfile}
                    disabled={!socialUsername.trim()}
                  >
                    <Feather name="external-link" size={14} color={theme.text} style={{ marginRight: Spacing.xs }} />
                    <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                      Open Profile to Review
                    </ThemedText>
                  </Pressable>

                  {socialProfileOpened ? (
                    <Pressable
                      style={[styles.actionButton, {
                        backgroundColor: '#146C3C',
                        opacity: socialLinking ? 0.6 : 1,
                      }]}
                      onPress={handleConfirmSocialLink}
                      disabled={socialLinking}
                    >
                      {socialLinking ? (
                        <ActivityIndicator size="small" color={theme.text} style={{ marginRight: Spacing.xs }} />
                      ) : (
                        <Feather name="check-circle" size={14} color={theme.text} style={{ marginRight: Spacing.xs }} />
                      )}
                      <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                        {socialLinking ? 'Linking...' : 'Confirm & Link Account'}
                      </ThemedText>
                    </Pressable>
                  ) : socialUsername.trim() ? (
                    <View style={[styles.infoCard, { backgroundColor: theme.backgroundDefault, borderColor: B8Tokens.line }]}>
                      <Feather name="info" size={14} color={theme.textSecondary} style={{ marginRight: Spacing.sm, marginTop: 2 }} />
                      <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary, flex: 1 }]}>
                        Open your profile first to verify it belongs to you, then confirm to link it.
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          )}
        </View>

        {/* Profile audit P0-6 (Wave 1): the paid "Host Verification Badge" was fake (a 1.5s timer set a client flag, no payment, no ID check). Removed; Legal: a badge only for a real ID check. */}

        <View style={[styles.infoCard, { backgroundColor: B8Tokens.card, borderColor: B8Tokens.line }]}>
          <Feather name="info" size={18} color={theme.textSecondary} />
          <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textSecondary, flex: 1, marginLeft: Spacing.sm }]}>
            Your verification data is securely stored and only used to confirm your identity. 
            Personal documents are not shared with other users.
          </ThemedText>
        </View>
        <B8VerifyCard title="More checks">
          <B8VerifyLink title="Optional third-party check" sub="Identity only. You choose whether to start it." onPress={() => navigation.navigate('BackgroundCheck')} testID="verification-screening-link" />
          {['agent', 'company'].includes(String((user as any)?.hostType || user?.role || '').toLowerCase()) ? (
            <B8VerifyLink title="NY real estate license" onPress={() => navigation.navigate('LicenseVerification')} testID="verification-license-link" last />
          ) : null}
        </B8VerifyCard>
      </View>
    </ScreenKeyboardAwareScrollView>

      <Modal
        visible={showPlaidWebView}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => {
          setShowPlaidWebView(false);
          setPlaidVerificationUrl(null);
        }}
      >
        <View style={{ flex: 1, backgroundColor: theme.background }}>
          <View style={styles.plaidWebViewHeader}>
            <ThemedText style={[Typography.h3, { flex: 1 }]}>Identity check</ThemedText>
            <Pressable
              onPress={async () => {
                const confirmed = await confirm({
                  title: 'Cancel Verification?',
                  message: 'Your verification progress will be lost if you close now.',
                  confirmText: 'Cancel',
                  cancelText: 'Continue',
                  variant: 'danger',
                });
                if (confirmed) {
                  setShowPlaidWebView(false);
                  setPlaidVerificationUrl(null);
                }
              }}
              hitSlop={12}
            >
              <Feather name="x" size={24} color={theme.text} />
            </Pressable>
          </View>
          {plaidVerificationUrl ? (
            <WebView
              source={{ uri: plaidVerificationUrl }}
              style={{ flex: 1, backgroundColor: theme.background }}
              onNavigationStateChange={(navState) => {
                if (navState.url.includes('verification_session_result=complete') ||
                    navState.url.includes('return_url') ||
                    navState.url.includes('success')) {
                  handlePlaidVerificationComplete();
                }
              }}
              startInLoadingState
              renderLoading={() => (
                <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.background }}>
                  <ActivityIndicator size="large" color="#635BFF" />
                  <ThemedText style={[Typography.body, { color: theme.textSecondary, marginTop: Spacing.md }]}>
                    Loading Identity Verification...
                  </ThemedText>
                </View>
              )}
            />
          ) : null}
          <View style={styles.plaidWebViewFooter}>
            <Feather name="lock" size={12} color={theme.textFaint} />
            <ThemedText style={[Typography.small, { fontSize: 14, lineHeight: 20 }, { color: theme.textFaint, marginLeft: 6 }]}>
              Powered by Plaid Identity. Your data is encrypted and secure.
            </ThemedText>
          </View>
        </View>
      </Modal>
    </>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: {
    padding: Spacing.lg,
  },
  statusCard: {
    padding: Spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: Spacing.lg,
  },
  statusHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  statusIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBarBackground: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  verificationItem: {
    padding: Spacing.lg,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: Spacing.md,
  },
  verificationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  verificationIcon: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  verificationAction: {
    marginTop: Spacing.md,
    paddingTop: Spacing.md,
    borderTopWidth: 1,
    borderTopColor: 'rgba(128,128,128,0.15)',
  },
  input: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: Spacing.md,
    fontSize: 16,
    marginBottom: Spacing.sm,
  },
  actionButton: {
    height: 44,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  socialButtons: {
    flexDirection: 'row',
    gap: Spacing.sm,
  },
  socialButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  infoCard: {
    flexDirection: 'row',
    padding: Spacing.md,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: Spacing.sm,
  },
  lockedOverlay: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.lg,
    borderRadius: 12,
  },
  eliteBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
  },
  plaidWebViewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: Spacing.lg,
    paddingTop: 56,
    paddingBottom: Spacing.md,
    backgroundColor: B8Tokens.card,
    borderBottomWidth: 1,
    borderBottomColor: B8Tokens.line,
  },
  plaidWebViewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    paddingBottom: 34,
    backgroundColor: B8Tokens.card,
    borderTopWidth: 1,
    borderTopColor: B8Tokens.line,
  },
});
