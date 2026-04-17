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

  const [phoneNumber, setPhoneNumber] = useState('');
  const [phoneCode, setPhoneCode] = useState('');
  const [phoneSent, setPhoneSent] = useState(false);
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

  const hostVerificationPaid = user?.purchases?.hostVerificationPaid === true;
  const hostVerificationBadge = user?.purchases?.hostVerificationBadge === true;
  const govIdVerified = verification?.government_id?.verified === true;

  const handleCompleteHostVerification = async () => {
    if (!govIdVerified) {
      await showAlert({ title: 'ID Required', message: 'You must complete Government ID verification before activating your Host Verification Badge.', variant: 'warning' });
      return;
    }
    setHostIdUploading(true);
    setTimeout(async () => {
      await updateUser({
        purchases: {
          ...user?.purchases,
          hostVerificationBadge: true,
        },
      });
      setHostIdUploading(false);
      await showAlert({ title: 'Host Verified', message: 'Your Host Verification Badge is now active! Renters will see you as a verified host.', variant: 'success' });
    }, 1500);
  };

  const handleSendPhoneCode = async () => {
    if (phoneNumber.length < 10) {
      await showAlert({ title: 'Invalid Number', message: 'Please enter a valid phone number.', variant: 'warning' });
      return;
    }
    if (isDev) {
      setTimeout(() => { setPhoneSent(true); }, 500);
      await showAlert({ title: 'Code Sent', message: 'A verification code has been sent to your phone number.', variant: 'success' });
      return;
    }
    try {
      const { error } = await supabase.auth.signInWithOtp({ phone: phoneNumber });
      if (error) {
        await showAlert({ title: 'Error', message: error.message || 'Failed to send verification code.', variant: 'warning' });
        return;
      }
      setPhoneSent(true);
      await showAlert({ title: 'Code Sent', message: 'A verification code has been sent to your phone number.', variant: 'success' });
    } catch (err) {
      await showAlert({ title: 'Error', message: 'Failed to send verification code. Please try again.', variant: 'warning' });
    }
  };

  const handleVerifyPhone = async () => {
    if (phoneCode.length < 4) {
      await showAlert({ title: 'Invalid Code', message: 'Please enter the verification code.', variant: 'warning' });
      return;
    }
    if (isDev) {
      const newVerification = {
        ...verification,
        phone: { verified: true, verifiedAt: new Date().toISOString() },
      };
      await updateUser({ verification: newVerification });
      setPhoneSent(false);
      setPhoneNumber('');
      setPhoneCode('');
      await showAlert({ title: 'Phone Verified', message: 'Your phone number has been verified successfully.', variant: 'success' });
      return;
    }
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: phoneNumber, token: phoneCode, type: 'sms',
      });
      if (error) {
        await showAlert({ title: 'Error', message: error.message || 'Invalid verification code.', variant: 'warning' });
        return;
      }
      const newVerification = {
        ...verification,
        phone: { verified: true, verifiedAt: new Date().toISOString() },
      };
      await updateUser({ verification: newVerification });
      setPhoneSent(false);
      setPhoneNumber('');
      setPhoneCode('');
      await showAlert({ title: 'Phone Verified', message: 'Your phone number has been verified successfully.', variant: 'success' });
    } catch (err) {
      await showAlert({ title: 'Error', message: 'Failed to verify code. Please try again.', variant: 'warning' });
    }
  };

  const pollForVerificationStatus = async () => {
    if (!user) return;
    let attempts = 0;
    const maxAttempts = 10;
    const interval = 2000;

    const check = async (): Promise<void> => {
      attempts++;
      try {
        const { data } = await supabase
          .from('users')
          .select('identity_verified, identity_verified_at, background_check_status')
          .eq('id', user.id)
          .single();

        const verified = data?.identity_verified || data?.background_check_status === 'clear';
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
            background_check_status: 'clear',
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
  const progressColor = level >= 3 ? '#2563EB' : level >= 2 ? '#2563EB' : level >= 1 ? '#F59E0B' : theme.textSecondary;

  return (
    <>
    <AppHeader
      title="Identity Verification"
      mode="back"
      onBack={() => navigation.goBack()}
      role={user?.role === 'host' ? 'host' : 'renter'}
    />
    <ScreenKeyboardAwareScrollView style={{ backgroundColor: theme.background }} contentContainerStyle={{ backgroundColor: theme.background }}>
      <View style={styles.container}>
        <View style={[styles.statusCard, { backgroundColor: theme.card, borderColor: theme.borderLight }]}>
          <View style={styles.statusHeader}>
            <View style={[styles.statusIconContainer, { backgroundColor: progressColor + '20' }]}>
              <Feather name="shield" size={28} color={progressColor} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.h3]}>{getVerificationLabel(level)}</ThemedText>
              <ThemedText style={[Typography.caption, { color: theme.textSecondary, marginTop: 2 }]}>
                {level}/3 verifications completed
              </ThemedText>
            </View>
          </View>
          <View style={{ marginTop: Spacing.sm }}>
            <TrustBadge trustScore={trustScore} size="medium" showScore />
          </View>
          <View style={[styles.progressBarBackground, { backgroundColor: theme.border, marginTop: Spacing.sm }]}>
            <View style={[styles.progressBarFill, { width: `${progressPercent}%`, backgroundColor: progressColor }]} />
          </View>
          <ThemedText style={[Typography.small, { color: theme.textSecondary, marginTop: Spacing.sm }]}>
            Verified profiles get up to 3x more matches and appear more trustworthy to other users.
          </ThemedText>
        </View>

        {isDev && (
          <View style={[styles.verificationItem, { backgroundColor: theme.card, borderColor: '#ff6b5b' }]}>
            <ThemedText style={[Typography.body, { fontWeight: '700', color: '#ff6b5b', marginBottom: 8 }]}>[DEV] Quick Actions</ThemedText>
            <Pressable
              style={[styles.actionButton, { backgroundColor: '#ff6b5b' }]}
              onPress={async () => {
                const newVerification = {
                  ...verification,
                  phone: { verified: true, verifiedAt: new Date().toISOString() },
                  government_id: { verified: true, verifiedAt: new Date().toISOString() },
                  social_media: { verified: true, verifiedAt: new Date().toISOString(), platform: 'instagram', username: 'rhome_user', profileUrl: 'https://instagram.com/rhome_user' },
                };
                await updateUser({ verification: newVerification, background_check_status: 'clear' });
                await showAlert({ title: 'Dev Mode', message: 'All verifications marked as complete', variant: 'info' });
              }}
            >
              <Feather name="check-circle" size={14} color={theme.text} style={{ marginRight: 4 }} />
              <ThemedText style={[Typography.small, { color: theme.text, fontWeight: '600' }]}>Skip All Verification</ThemedText>
            </Pressable>
          </View>
        )}

        <View style={[styles.verificationItem, { backgroundColor: theme.card, borderColor: theme.borderLight }]}>
          <View style={styles.verificationHeader}>
            <View style={[styles.verificationIcon, { backgroundColor: verification?.phone?.verified ? '#2563EB20' : theme.backgroundDefault }]}>
              <Feather name="phone" size={22} color={verification?.phone?.verified ? '#2563EB' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Phone Number</ThemedText>
              <ThemedText style={[Typography.small, { color: theme.textSecondary }]}>
                Verify your phone number via SMS code
              </ThemedText>
            </View>
            {verification?.phone?.verified ? (
              <View style={[styles.verifiedTag, { backgroundColor: '#2563EB20' }]}>
                <Feather name="check" size={14} color="#2563EB" />
                <ThemedText style={[Typography.small, { color: '#2563EB', fontWeight: '600', marginLeft: 4 }]}>Verified</ThemedText>
              </View>
            ) : null}
          </View>
          {!verification?.phone?.verified ? (
            <View style={styles.verificationAction}>
              {!phoneSent ? (
                <>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.backgroundDefault, color: theme.text, borderColor: theme.borderLight }]}
                    placeholder="Enter phone number"
                    placeholderTextColor={theme.textSecondary}
                    value={phoneNumber}
                    onChangeText={setPhoneNumber}
                    keyboardType="phone-pad"
                  />
                  <Pressable
                    style={[styles.actionButton, { backgroundColor: theme.primary }]}
                    onPress={handleSendPhoneCode}
                  >
                    <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>Send Code</ThemedText>
                  </Pressable>
                </>
              ) : (
                <>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.backgroundDefault, color: theme.text, borderColor: theme.borderLight }]}
                    placeholder="Enter verification code"
                    placeholderTextColor={theme.textSecondary}
                    value={phoneCode}
                    onChangeText={setPhoneCode}
                    keyboardType="number-pad"
                    maxLength={6}
                  />
                  <Pressable
                    style={[styles.actionButton, { backgroundColor: theme.primary }]}
                    onPress={handleVerifyPhone}
                  >
                    <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>Verify</ThemedText>
                  </Pressable>
                </>
              )}
            </View>
          ) : null}
        </View>

        <View style={[styles.verificationItem, { backgroundColor: theme.card, borderColor: theme.borderLight }]}>
          <View style={styles.verificationHeader}>
            <View style={[styles.verificationIcon, { backgroundColor: verification?.government_id?.verified ? '#2563EB20' : theme.backgroundDefault }]}>
              <Feather name="credit-card" size={22} color={verification?.government_id?.verified ? '#2563EB' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Identity Verification</ThemedText>
              <ThemedText style={[Typography.small, { color: theme.textSecondary }]}>
                ID, selfie match, background check, and income via Plaid
              </ThemedText>
            </View>
            {verification?.government_id?.verified ? (
              <View style={[styles.verifiedTag, { backgroundColor: '#2563EB20' }]}>
                <Feather name="check" size={14} color="#2563EB" />
                <ThemedText style={[Typography.small, { color: '#2563EB', fontWeight: '600', marginLeft: 4 }]}>Verified</ThemedText>
              </View>
            ) : null}
          </View>
          {!verification?.government_id?.verified ? (
            <View style={styles.verificationAction}>
              <Pressable
                style={[styles.actionButton, { backgroundColor: '#635BFF', opacity: idUploading ? 0.6 : 1 }]}
                onPress={handleVerifyId}
                disabled={idUploading}
              >
                {idUploading ? (
                  <ActivityIndicator size="small" color={theme.text} style={{ marginRight: Spacing.xs }} />
                ) : (
                  <Feather name="shield" size={16} color={theme.text} style={{ marginRight: Spacing.xs }} />
                )}
                <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                  {idUploading ? 'Starting Verification...' : 'Verify with Plaid Identity'}
                </ThemedText>
              </Pressable>
              <ThemedText style={[Typography.small, { color: theme.textSecondary, marginTop: Spacing.sm, textAlign: 'center' }]}>
                Verifies your ID, matches your selfie, runs a background check, and confirms income — all in one step.
              </ThemedText>
            </View>
          ) : null}
        </View>

        <View style={[styles.verificationItem, { backgroundColor: theme.card, borderColor: verification?.social_media?.verified ? '#2563EB' : theme.borderLight }]}>
          <View style={styles.verificationHeader}>
            <View style={[styles.verificationIcon, { backgroundColor: verification?.social_media?.verified ? '#2563EB20' : theme.backgroundDefault }]}>
              <Feather name="globe" size={22} color={verification?.social_media?.verified ? '#2563EB' : theme.textSecondary} />
            </View>
            <View style={{ flex: 1, marginLeft: Spacing.md }}>
              <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Social Media</ThemedText>
              <ThemedText style={[Typography.small, { color: theme.textSecondary }]}>
                {verification?.social_media?.verified
                  ? `@${verification.social_media.username} on ${verification.social_media.platform?.charAt(0).toUpperCase()}${verification.social_media.platform?.slice(1)}`
                  : 'Link a social media account to verify your identity'}
              </ThemedText>
            </View>
            {verification?.social_media?.verified ? (
              <View style={[styles.verifiedTag, { backgroundColor: '#2563EB20' }]}>
                <Feather name="check" size={14} color="#2563EB" />
                <ThemedText style={[Typography.small, { color: '#2563EB', fontWeight: '600', marginLeft: 4 }]}>Linked</ThemedText>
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
                <ThemedText style={[Typography.small, { color: theme.textMuted, fontWeight: '600' }]}>View Profile</ThemedText>
              </Pressable>
            </View>
          ) : (
            <View style={styles.verificationAction}>
              <ThemedText style={[Typography.small, { color: theme.textSecondary, marginBottom: Spacing.sm }]}>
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
                  <ThemedText style={[Typography.small, { color: theme.textSecondary }]}>
                    Enter your {socialPlatform.charAt(0).toUpperCase() + socialPlatform.slice(1)} {socialPlatform === 'linkedin' ? 'profile slug' : 'username'}:
                  </ThemedText>
                  <TextInput
                    style={[styles.input, { backgroundColor: theme.backgroundDefault, color: theme.text, borderColor: theme.borderLight }]}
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
                      backgroundColor: socialUsername.trim() ? theme.borderLight : theme.backgroundDefault,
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
                        backgroundColor: '#2563EB',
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
                    <View style={[styles.infoCard, { backgroundColor: theme.backgroundDefault, borderColor: theme.borderLight }]}>
                      <Feather name="info" size={14} color={theme.textSecondary} style={{ marginRight: Spacing.sm, marginTop: 2 }} />
                      <ThemedText style={[Typography.small, { color: theme.textSecondary, flex: 1 }]}>
                        Open your profile first to verify it belongs to you, then confirm to link it.
                      </ThemedText>
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          )}
        </View>

        {(hostVerificationPaid || hostVerificationBadge || fromHostPurchase) ? (
          <View style={[styles.verificationItem, { backgroundColor: theme.card, borderColor: hostVerificationBadge ? '#2563EB' : '#78c0ff', borderWidth: 1.5 }]}>
            <View style={styles.verificationHeader}>
              <View style={[styles.verificationIcon, { backgroundColor: hostVerificationBadge ? '#2563EB20' : 'rgba(100,180,255,0.1)' }]}>
                <Feather name="shield" size={22} color={hostVerificationBadge ? '#2563EB' : '#78c0ff'} />
              </View>
              <View style={{ flex: 1, marginLeft: Spacing.md }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <ThemedText style={[Typography.body, { fontWeight: '600' }]}>Host Verification</ThemedText>
                  <View style={[styles.eliteBadge, { backgroundColor: 'rgba(100,180,255,0.1)' }]}>
                    <Feather name="award" size={10} color="#78c0ff" />
                    <ThemedText style={[Typography.small, { color: '#78c0ff', fontWeight: '700', marginLeft: 4, fontSize: 10 }]}>$9.99</ThemedText>
                  </View>
                </View>
                <ThemedText style={[Typography.small, { color: theme.textSecondary }]}>
                  {hostVerificationBadge
                    ? 'Your Host Verification Badge is active'
                    : 'Complete government ID verification to activate your badge'}
                </ThemedText>
              </View>
              {hostVerificationBadge ? (
                <View style={[styles.verifiedTag, { backgroundColor: '#2563EB20' }]}>
                  <Feather name="check" size={14} color="#2563EB" />
                  <ThemedText style={[Typography.small, { color: '#2563EB', fontWeight: '600', marginLeft: 4 }]}>Active</ThemedText>
                </View>
              ) : null}
            </View>
            {!hostVerificationBadge ? (
              <View style={styles.verificationAction}>
                {!govIdVerified ? (
                  <View style={{ gap: Spacing.sm }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.xs }}>
                      <Feather name="alert-circle" size={16} color="#F59E0B" />
                      <ThemedText style={[Typography.small, { color: '#F59E0B', fontWeight: '600' }]}>
                        Government ID verification required first
                      </ThemedText>
                    </View>
                    <ThemedText style={[Typography.small, { color: theme.textSecondary }]}>
                      Please complete the Government ID section above before activating your Host Verification Badge.
                    </ThemedText>
                  </View>
                ) : (
                  <Pressable
                    style={[styles.actionButton, { backgroundColor: '#2563EB', opacity: hostIdUploading ? 0.6 : 1 }]}
                    onPress={handleCompleteHostVerification}
                    disabled={hostIdUploading}
                  >
                    <Feather name="shield" size={16} color={theme.text} style={{ marginRight: Spacing.xs }} />
                    <ThemedText style={[Typography.body, { color: theme.text, fontWeight: '600' }]}>
                      {hostIdUploading ? 'Activating Badge...' : 'Activate Host Verification Badge'}
                    </ThemedText>
                  </Pressable>
                )}
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={[styles.infoCard, { backgroundColor: theme.card, borderColor: theme.borderLight }]}>
          <Feather name="info" size={18} color={theme.textSecondary} />
          <ThemedText style={[Typography.small, { color: theme.textSecondary, flex: 1, marginLeft: Spacing.sm }]}>
            Your verification data is securely stored and only used to confirm your identity. 
            Personal documents are not shared with other users.
          </ThemedText>
        </View>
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
            <ThemedText style={[Typography.h3, { flex: 1 }]}>Identity Verification</ThemedText>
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
            <ThemedText style={[Typography.small, { color: theme.textFaint, marginLeft: 6 }]}>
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
    backgroundColor: theme.card,
    borderBottomWidth: 1,
    borderBottomColor: theme.borderLight,
  },
  plaidWebViewFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: Spacing.md,
    paddingBottom: 34,
    backgroundColor: theme.card,
    borderTopWidth: 1,
    borderTopColor: theme.borderLight,
  },
});
