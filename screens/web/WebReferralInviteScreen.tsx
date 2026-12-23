import React, { useEffect } from 'react';
import { View, Text, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { MarketingShell, M, Section, Eyebrow, H1, Lead, Btn } from './marketing/_shell';
import { useAuth } from '../../contexts/AuthContext';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { resolveAppRole, ROLE_HOME_WEB } from '../../utils/roleAccess';
import { PENDING_REFERRAL_KEY, normalizeReferralCode } from '../../utils/referralLink';

/**
 * bugfix-batch-1222: landing page for referral links /invite/:code. Saves the code (pending_referral_code, claimed by
 * AuthContext when the new account signs up / first signs in) and sends a signed-out visitor to sign-up.
 */
export default function WebReferralInviteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const code = normalizeReferralCode(route?.params?.code);
  const [saved, setSaved] = React.useState(false);

  useEffect(() => {
    let live = true;
    (async () => {
      if (code && !user) {
        try { await AsyncStorage.setItem(PENDING_REFERRAL_KEY, code); } catch { /* ignore */ }
      }
      if (live) setSaved(true);
    })();
    return () => { live = false; };
  }, [code, user?.id]);

  const go = (key: string, params?: any) => { try { navigation.navigate(key, params); } catch { /* no-op */ } };
  const appHome = user ? (ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore') : 'WebHome';
  if (Platform.OS !== 'web') return null;
  return (
    <MarketingShell>
      <Section bg={M.bg2} pad={96}>
        <View style={{ alignItems: 'center' }} testID="referral-invite">
          <Eyebrow>Invite</Eyebrow>
          {code ? (
            <>
              <H1 style={{ marginTop: 16, marginBottom: 12, textAlign: 'center' }}>You're invited to Rhome</H1>
              <Lead style={{ maxWidth: 520, textAlign: 'center', marginBottom: 8 }}>
                A friend invited you to find roommates on Rhome.
              </Lead>
              <Text testID="referral-invite-code" style={{ fontSize: 18, fontWeight: '800', color: M.ink, marginBottom: 24 }}>
                Invite code: {code}
              </Text>
              {user ? (
                <Btn label="Continue to Rhome" onPress={() => go(appHome)} />
              ) : (
                <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                  <Btn label="Continue to Rhome" onPress={() => { savePendingRedirect(`/invite/${encodeURIComponent(code)}`); go('WebSignUp', { ref: code, redirect: `/invite/${encodeURIComponent(code)}` }); }} disabled={!saved} />
                  <Btn label="I already have an account" variant="outline" onPress={() => { savePendingRedirect(`/invite/${encodeURIComponent(code)}`); go('Login', { ref: code, redirect: `/invite/${encodeURIComponent(code)}` }); }} />
                </View>
              )}
            </>
          ) : (
            <>
              <H1 style={{ marginTop: 16, marginBottom: 12, textAlign: 'center' }}>This invite link isn't valid</H1>
              <Lead style={{ maxWidth: 520, textAlign: 'center', marginBottom: 28 }}>
                Check the link your friend sent, or sign up without an invite code.
              </Lead>
              <Btn label={user ? 'Continue to Rhome' : 'Sign up'} onPress={() => go(user ? appHome : 'WebSignUp')} />
            </>
          )}
        </View>
      </Section>
    </MarketingShell>
  );
}
