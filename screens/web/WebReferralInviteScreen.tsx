import { BOOST_EXPLAINER_PROFILE as LegalBoostExplainer } from '../../constants/boostVsSuperCopy';
import React, { useEffect, useState } from 'react';
import { View, Text, Image, ScrollView, Platform, useWindowDimensions } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { WebBrandLogo } from '../../components/WebBrandLogo';
import { useAuth } from '../../contexts/AuthContext';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { resolveAppRole, ROLE_HOME_WEB } from '../../utils/roleAccess';
import { PENDING_REFERRAL_KEY, normalizeReferralCode } from '../../utils/referralLink';
import { lookupReferrer } from '../../services/profileBoostGrantsService';
import { LANDING_COPY, REFERRAL_MONTHLY_CAP } from '../../constants/boostDraftStrings';
import { BBtn, TrendUp, Check, BODY, BODY_600, BODY_700, DISPLAY, T } from '../../components/boost/BoostKit';

const PHOTO = require('../../assets/images/editorial/nyc-roommates-living-room.jpg');

/**
 * CTO-66: invite landing /invite/:code, redesigned to Designer's 10-boost spec (5.3) with Legal's footnote.
 * Saves the code (pending_referral_code, claimed on the first signed-in session).
 */
export default function WebReferralInviteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user } = useAuth();
  const { width, height } = useWindowDimensions();
  const desktop = width >= 768;
  const narrow = width < 340;
  const code = normalizeReferralCode(route?.params?.code);
  const [saved, setSaved] = useState(false);
  const [lookup, setLookup] = useState<'checking' | 'valid' | 'invalid'>('checking');
  const [firstName, setFirstName] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    (async () => {
      if (code && !user) {
        try { await AsyncStorage.setItem(PENDING_REFERRAL_KEY, code); } catch { /* ignore */ }
      }
      if (live) setSaved(true);
      if (!code) { if (live) setLookup('invalid'); return; }
      const r = await lookupReferrer(code);
      if (!live) return;
      // While draft 203 is not applied the preview RPC is missing: fall back to the format check.
      setLookup(r.status === 'not_found' ? 'invalid' : 'valid');
      if (r.status === 'found') setFirstName(r.firstName);
    })();
    return () => { live = false; };
  }, [code, user?.id]);

  const go = (key: string, params?: any) => { try { navigation.navigate(key, params); } catch { /* no-op */ } };
  const appHome = user ? (ROLE_HOME_WEB[resolveAppRole(user as any)] || 'WebExplore') : 'WebHome';
  if (Platform.OS !== 'web') return null;

  const valid = lookup === 'valid';
  const header = (
    <View style={{ height: desktop ? 72 : 60, flexShrink: 0, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.06)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: desktop ? 40 : 16 }}>
      <WebBrandLogo height={desktop ? 32 : 28} />
      {!user ? <BBtn label={LANDING_COPY.login} kind="outline" height={44} onPress={() => go('Login')} /> : null}
    </View>
  );

  const photo = (style: any) => (
    <View style={[{ overflow: 'hidden', backgroundColor: '#FFE9E6' }, style]}>
      <Image source={PHOTO} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={LANDING_COPY.photoAlt} />
      <View style={{ position: 'absolute', left: 16, bottom: 16, backgroundColor: '#fff', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 12 }}>
        <Text style={[BODY_700, { fontSize: 14, color: T.ink }]}>{LANDING_COPY.tag}</Text>
      </View>
    </View>
  );

  const h1Size = desktop ? 64 : narrow ? 32 : 38;
  const body = lookup === 'checking' ? null : valid ? (
    <View style={{ gap: desktop ? 16 : narrow ? 8 : 12 }} testID="referral-invite">
      <View style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 8, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: 'rgba(255,90,74,0.45)', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 14 }}>
        <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{LANDING_COPY.codeChip} <Text testID="referral-invite-code" style={[BODY_700, { letterSpacing: 1 }]}>{code}</Text></Text>
      </View>
      <Text accessibilityRole="header" style={[DISPLAY, { fontSize: h1Size, lineHeight: desktop ? 66 : narrow ? 36 : 42, letterSpacing: desktop ? -2 : -1.2, color: T.ink }]}>
        {firstName ? LANDING_COPY.headingNamed(firstName) : LANDING_COPY.heading}
      </Text>
      <Text style={[BODY, { fontSize: desktop ? 18 : narrow ? 15 : 16, lineHeight: desktop ? 27 : narrow ? 21 : 24, color: T.ink2 }]}>{LANDING_COPY.lead}</Text>
      <View style={{ backgroundColor: '#fff', borderWidth: 1, borderColor: T.line, borderRadius: 16, padding: narrow ? 10 : 14, gap: narrow ? 6 : 8 }}>
        {[[<TrendUp key="b" size={14} color="#FFFFFF" />, LANDING_COPY.perkBoth], [<Check key="c" size={14} />, LANDING_COPY.perkWhen]].map(([ic, t], i) => (
          <View key={i} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
            <View style={{ width: 24, height: 24, borderRadius: 999, backgroundColor: i === 0 ? T.ink : T.coral, alignItems: 'center', justifyContent: 'center' }}>{ic as any}</View>
            <Text style={[BODY_600, { fontSize: 15, lineHeight: 21, color: T.ink, flex: 1 }]}>{t as string}</Text>
          </View>
        ))}
<Text testID="boost-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: '400', color: '#4B5563', marginTop: 6, marginBottom: 8 }}>{LegalBoostExplainer}</Text>
      </View>
      {user ? (
        <BBtn label="Continue to Rhome" onPress={() => go(appHome)} />
      ) : (
        <View style={{ gap: 10 }}>
          <BBtn label={LANDING_COPY.signup} disabled={!saved} onPress={() => { savePendingRedirect(`/invite/${encodeURIComponent(code!)}`); go('WebSignUp', { ref: code, redirect: `/invite/${encodeURIComponent(code!)}` }); }} testID="invite-signup" />
          <BBtn label={LANDING_COPY.getApp} kind="outline" onPress={() => go('WebDownload')} testID="invite-get-app" />
        </View>
      )}
      <Text testID="invite-landing-terms" style={[BODY, terms]}>{LANDING_COPY.terms}</Text>
      {REFERRAL_MONTHLY_CAP ? <Text style={[BODY, terms, { marginTop: 4 }]}>{`Up to ${REFERRAL_MONTHLY_CAP} invite boosts a month.`}</Text> : null}
      <Text testID="invite-landing-age" style={[BODY, terms, { marginTop: desktop ? -12 : narrow ? -4 : -6 }]}>{LANDING_COPY.age}</Text>
    </View>
  ) : (
    <View style={{ gap: 12 }} testID="referral-invite-invalid">
      <Text accessibilityRole="header" style={[DISPLAY, { fontSize: h1Size, lineHeight: desktop ? 66 : 42, letterSpacing: -1.2, color: T.ink }]}>{LANDING_COPY.invalidTitle}</Text>
      <Text style={[BODY, { fontSize: 16, lineHeight: 24, color: T.ink2 }]}>{LANDING_COPY.invalidBody}</Text>
      <BBtn label={user ? "Continue to Rhome" : LANDING_COPY.invalidCta} onPress={() => go(user ? appHome : 'WebSignUp')} />
    </View>
  );

  if (desktop) {
    return (
      <View style={{ flex: 1, backgroundColor: T.canvas, minHeight: height }}>
        {header}
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={{ flex: 1.05, justifyContent: 'center', paddingVertical: 40, paddingHorizontal: 72 }}>{body}</View>
          {photo({ flex: 1, margin: 24, marginLeft: 0, borderRadius: 24 })}
        </View>
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: T.canvas, height }}>
      {header}
      {/* Mobile: the photo (250px) shrinks as needed so the 18+ footnote stays visible. */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ flex: 1, flexDirection: 'column' }}>
          {photo({ flexGrow: 0, flexShrink: 1, flexBasis: 250, minHeight: 110 })}
          <View style={{ paddingHorizontal: narrow ? 16 : 20, paddingTop: narrow ? 12 : 20, paddingBottom: narrow ? 16 : 24, flexGrow: 1 }}>{body}</View>
        </View>
      </ScrollView>
    </View>
  );
}

const terms = { fontSize: 14, lineHeight: 20, color: T.sub };
