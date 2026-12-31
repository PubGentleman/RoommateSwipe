/**
 * CTO-245: public gift page /offer/:code, built to Designer's 12-offer-links spec.
 * Works signed out. Signed-in visitors see "Claim offer" (no automatic claim), so a claim is always a tap.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Image, Pressable, ScrollView, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import { useAuth } from '../../contexts/AuthContext';
import { getOfferLinkPreview, redeemOfferLink, trackOfferLinkEvent, OfferLinkPreview, OfferRedeemResult } from '../../services/offerLinkService';
import { normalizeOfferCode, savePendingOfferCode, clearPendingOfferCode } from '../../utils/offerLink';
import { savePendingRedirect } from '../../utils/pendingRedirect';
import { OFFER_COPY as T, OFFER_SETTINGS } from '../../constants/offerLinksCopy';
import { freeDurationText, durationText, planLabel, formatDate } from '../../utils/offerLinksFormat';
import { OfferText as Text, OFFER_HEAD, OfferCardIn, OfferBadgeIn, OfferDrawnCheck, OfferConfetti } from '../../components/offerLinks/OfferMotion';

const PHOTO = require('../../assets/offer/nyc-brownstone-street.jpg');
const LOGO = require('../../assets/web/rhome-logo-onlight.png');
const HEAD = OFFER_HEAD;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

type View_ =
  | 'loading' | 'signedout' | 'signedin' | 'claiming' | 'success' | 'already' | 'usedup' | 'expired'
  | 'off' | 'invalid' | 'newonly' | 'wrongrole' | 'unverified' | 'ineligible' | 'ratelimited' | 'error';

export default function WebOfferLinkScreen() {
  const route = useRoute<any>();
  const nav = useNavigation<any>();
  const { user, signOut } = useAuth() as any;
  const { width } = useWindowDimensions();
  const desktop = width >= OFFER_SETTINGS.desktopBreakpoint;
  const narrow = width < 360;
  const code = normalizeOfferCode(route?.params?.code);
  const [preview, setPreview] = useState<OfferLinkPreview | null>(null);
  const [result, setResult] = useState<OfferRedeemResult | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [loadError, setLoadError] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    setLoadError(false);
    if (!code) { setPreview({ state: 'not_found' }); return () => {}; }
    getOfferLinkPreview(code)
      .then((p) => { if (!cancelled) setPreview(p); })
      .catch(() => { if (!cancelled) { setPreview({ state: 'not_found' }); setLoadError(true); } });
    return () => { cancelled = true; };
  }, [code]);

  useEffect(() => {
    const cancel = load();
    if (code) {
      const platform = Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
      trackOfferLinkEvent(code, 'click', null, platform);
      if (!user?.id) savePendingOfferCode(code);
    }
    return cancel;
  }, [code, user?.id, load]);

  const role: string | undefined = user?.role;
  const audience = preview?.audience;
  const roleMismatch = !!user?.id && !!audience && (role === 'renter' || role === 'host') && role !== audience;
  // Rule 5: offer "Switch account" only when the account can actually use the other role.
  // Hosts can switch to renter mode; a renter account has no host role unless host setup exists.
  const canSwitch = roleMismatch && (role === 'host' || !!user?.hostType || !!user?.hasCompletedHostOnboarding);

  const claim = async () => {
    if (!code || claiming) return;
    setClaiming(true);
    const r = await redeemOfferLink(code);
    setResult(r);
    setClaiming(false);
    if (r.status !== 'error' && r.status !== 'unauthenticated') clearPendingOfferCode();
  };

  const view: View_ = useMemo(() => {
    if (loadError) return 'error';
    if (!preview) return 'loading';
    if (result) {
      switch (result.status) {
        case 'granted': return 'success';
        case 'already_redeemed': return 'already';
        case 'used_up': return 'usedup';
        case 'expired': return 'expired';
        case 'off': return 'off';
        case 'not_found': case 'invalid_code': return 'invalid';
        case 'new_accounts_only': return 'newonly';
        case 'wrong_audience': return 'wrongrole';
        case 'unverified': return 'unverified';
        case 'account_ineligible': return 'ineligible';
        case 'rate_limited': return 'ratelimited';
        case 'unauthenticated': return 'signedout';
        default: return 'error';
      }
    }
    if (preview.state === 'not_found') return 'invalid';
    if (preview.state === 'off') return 'off';
    if (preview.state === 'expired') return 'expired';
    if (preview.state === 'used_up') return 'usedup';
    if (!user?.id) return 'signedout';
    if (roleMismatch) return 'wrongrole';
    if (claiming) return 'claiming';
    return 'signedin';
  }, [preview, result, user?.id, roleMismatch, claiming, loadError]);

  const src = result && result.plan ? result : preview;
  const plan = src?.plan;
  const n = src?.duration_value ?? 0;
  const unit = src?.duration_unit ?? 'month';
  const gift = plan ? `${freeDurationText(n, unit)} of ${planLabel(plan, 'public')}` : '';
  const launched = !!(result && result.pending_start === false && result.ends_at) ;
  const beta = !launched;

  const goAuth = (screen: 'WebSignUp' | 'Login') => {
    if (!code) return;
    const path = `/offer/${encodeURIComponent(code)}`;
    savePendingOfferCode(code);
    savePendingRedirect(path);
    try { nav.navigate(screen, { redirect: path }); } catch { /* no-op */ }
  };
  const go = (screen: string) => { try { nav.navigate(screen); } catch { /* no-op */ } };
  const explore = () => { try { nav.navigate(user?.id ? 'WebExplore' : 'WebHome'); } catch { go('WebExplore'); } };
  const switchAccount = async () => {
    if (code) { savePendingOfferCode(code); savePendingRedirect(`/offer/${encodeURIComponent(code)}`); }
    try { await signOut?.(); } catch { /* no-op */ }
    try { nav.navigate('Login', { redirect: code ? `/offer/${encodeURIComponent(code)}` : undefined }); } catch { /* no-op */ }
  };

  const betaNote = (
    <View style={st.note} testID="offer-beta-note">
      <Feather name="clock" size={18} color="#5F6368" />
      <View style={{ flex: 1 }}>
        <Text style={st.noteTitle}>{T.betaNoteTitle}</Text>
        <Text style={st.noteBody}>{T.betaNoteBody}</Text>
      </View>
    </View>
  );

  const Btn = ({ label, kind, onPress, disabled, testID }: { label: string; kind: 'primary' | 'outline'; onPress: () => void; disabled?: boolean; testID?: string }) => (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }: any) => [st.btn, kind === 'primary' ? st.btnPrimary : st.btnOutline, disabled && { opacity: 0.7 }, pressed && { opacity: 0.85 }]}
    >
      {disabled && claiming ? <ActivityIndicator color="#111" style={{ marginRight: 8 }} /> : null}
      <Text style={st.btnText}>{label}</Text>
    </Pressable>
  );

  const badge = (() => {
    if (view === 'success') return { bg: '#FF5A4A', icon: 'check', color: '#111' };
    if (view === 'already') return { bg: '#111', icon: 'check', color: '#fff' };
    const map: Partial<Record<View_, string>> = { usedup: 'users', expired: 'clock', off: 'pause', invalid: 'link', newonly: 'user', wrongrole: 'repeat', error: 'alert-circle' };
    if (map[view]) return { bg: '#fff', icon: map[view]!, color: '#111', border: true };
    return { bg: '#FF5A4A', icon: 'gift', color: '#111' };
  })();

  const headlineOffer = (
    <Text accessibilityRole="header" style={[st.h1, desktop && st.h1Desktop, narrow && st.h1Narrow]}>
      {T.headlinePre}
      <Text style={st.hl}>{plan ? freeDurationText(n, unit) : ''}</Text>
      {plan ? T.headlinePost(planLabel(plan, 'public')) : ''}
    </Text>
  );

  let eyebrow: string = T.giftFrom;
  let body: React.ReactNode = null;
  let buttons: React.ReactNode = null;
  let foot: React.ReactNode = null;
  let title: React.ReactNode = headlineOffer;

  const H = (t: string) => <Text accessibilityRole="header" style={[st.h1, desktop && st.h1Desktop, narrow && st.h1Narrow]}>{t}</Text>;
  const P = (t: string) => <Text style={st.body}>{t}</Text>;

  switch (view) {
    case 'loading':
      body = <ActivityIndicator color="#111" />; title = H(T.loading); break;
    case 'signedout':
      body = <>{P(T.signedOutBody)}{betaNote}</>;
      buttons = <><Btn label={T.signUpToClaim} kind="primary" onPress={() => goAuth('WebSignUp')} testID="offer-signup" /><Btn label={T.logInToClaim} kind="outline" onPress={() => goAuth('Login')} testID="offer-login" /></>;
      foot = <Text style={st.foot}>{T.signedOutFoot}</Text>;
      break;
    case 'signedin':
    case 'claiming':
      body = <>{P(T.signedInBody)}{betaNote}
        <Text style={st.claimingAs}>{T.claimingAs} · {user?.displayName || user?.name || user?.email || ''} · {role === 'host' ? T.hostAccount : T.renterAccount}</Text></>;
      buttons = <Btn label={view === 'claiming' ? T.claiming : T.claimOffer} kind="primary" onPress={claim} disabled={view === 'claiming'} testID="offer-claim" />;
      foot = <Pressable accessibilityRole="button" onPress={switchAccount} style={st.linkBtn}><Text style={st.link}>{T.notYou}</Text></Pressable>;
      break;
    case 'success': {
      eyebrow = T.successEyebrow; title = H(T.successTitle);
      const live = !!result?.ends_at && result?.pending_start === false;
      body = <>
        <Text style={st.body}>{T.youHave}<Text style={st.hl}>{plan ? `${freeDurationText(n, unit)} of ${planLabel(plan, 'public')}` : ''}</Text>.</Text>
        {live ? <View style={st.note}><Feather name="calendar" size={18} color="#5F6368" /><View style={{ flex: 1 }}><Text style={st.noteTitle}>{T.runsUntil(planLabel(plan, 'short'), formatDate(result!.ends_at))}</Text>{formatDate(result!.ends_at) ? <Text style={st.noteBody}>{T.giftAfterEnd}</Text> : null}</View></View> : betaNote}
      </>;
      buttons = <><Btn label={T.explore} kind="primary" onPress={explore} /><Btn label={T.seePlan} kind="outline" onPress={() => go('Profile')} /></>;
      break; }
    case 'already':
      eyebrow = T.alreadyEyebrow; title = H(T.alreadyTitle);
      body = <>{P(T.alreadyBody)}{result?.ends_at && result?.pending_start === false ? null : betaNote}</>;
      buttons = <><Btn label={T.seePlan} kind="primary" onPress={() => go('Profile')} /><Btn label={T.explore} kind="outline" onPress={explore} /></>;
      break;
    case 'usedup':
      eyebrow = T.usedUpEyebrow; title = H(T.usedUpTitle); body = P(T.usedUpBody);
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'expired':
      eyebrow = T.expiredEyebrow; title = H(T.expiredTitle); body = P(T.expiredBody(preview?.expires_at ? formatDate(preview.expires_at) : null));
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'off':
      eyebrow = T.offEyebrow; title = H(T.offTitle); body = P(T.offBody);
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'invalid':
      eyebrow = T.invalidEyebrow; title = H(T.invalidTitle); body = P(T.invalidBody);
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'newonly':
      eyebrow = T.newOnlyEyebrow; title = H(T.newOnlyTitle); body = P(T.newOnlyBody(OFFER_SETTINGS.newAccountDays));
      buttons = <><Btn label={T.explore} kind="primary" onPress={explore} /><Btn label={T.seePlan} kind="outline" onPress={() => go('Profile')} /></>;
      break;
    case 'wrongrole': {
      const theirs = audience === 'host' ? 'host' : 'renter';
      const mine = theirs === 'host' ? 'renter' : 'host';
      eyebrow = T.wrongEyebrow; title = H(T.wrongTitle(theirs));
      body = P(canSwitch ? T.wrongBodySwitch(mine, theirs) : T.wrongBodyOnly(mine, theirs));
      buttons = <>{canSwitch ? <Btn label={T.switchAccount} kind="primary" onPress={switchAccount} /> : null}<Btn label={T.explore} kind={canSwitch ? 'outline' : 'primary'} onPress={explore} /></>;
      break; }
    case 'unverified':
      title = H(T.unverifiedTitle); body = P(T.unverifiedBody);
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'ineligible':
      title = H(T.ineligibleTitle); body = P(T.ineligibleBody);
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'ratelimited':
      title = H(T.rateLimitedTitle); body = P(T.rateLimitedBody);
      buttons = <Btn label={T.explore} kind="primary" onPress={explore} />; break;
    case 'error':
    default:
      title = H(T.errorTitle); body = P(T.errorBody);
      buttons = <Btn label={T.retry} kind="primary" onPress={() => { setResult(null); setPreview(null); load(); }} />; break;
  }
  void beta; void MONO;

  const chips = (view === 'signedout' || view === 'signedin' || view === 'claiming') && preview?.new_accounts_only;

  const card = (
    <OfferCardIn ready={view !== 'loading'} style={[st.card, desktop && st.cardDesktop, narrow && { marginHorizontal: 12, padding: 20, paddingTop: 48 }]} testID="offer-link">
      <OfferBadgeIn ready={view !== 'loading'} style={[st.badge, { backgroundColor: badge.bg }, badge.border && st.badgeBorder]}>
        {view === 'success' ? <OfferDrawnCheck color="#111111" size={30} /> : <Feather name={badge.icon as any} size={30} color={badge.color} />}
      </OfferBadgeIn>
      <Text testID="offer-link-label" style={[st.eyebrow, ['loading', 'signedout', 'signedin', 'claiming'].includes(view) ? null : st.stateLabel]}>{eyebrow}</Text>
      {title}
      {chips ? <View style={st.chip}><Text style={st.chipText}>{T.chipNewOnly}</Text></View> : null}
      <View style={{ gap: 12, marginTop: 12 }}>{body}</View>
      <View style={{ gap: 12, marginTop: 20 }}>{buttons}</View>
      {['signedout', 'signedin', 'claiming', 'success'].includes(view) ? <Text testID="offer-gift-terms" style={[st.noteBody, { textAlign: 'center', marginTop: 14 }]}>{T.giftTerms}</Text> : null}
      {foot ? <View style={{ marginTop: 14, alignItems: 'center' }}>{foot}</View> : null}
      <Text testID="offer-link-state" style={st.srOnly}>{view}</Text>
    </OfferCardIn>
  );

  const header = (
    <View style={st.header}>
      <Pressable accessibilityRole="link" accessibilityLabel="Rhome" onPress={explore}>
        <Image source={LOGO} style={{ width: 110, height: 35 }} resizeMode="contain" />
      </Pressable>
      {!user?.id ? (
        <Pressable accessibilityRole="button" onPress={() => goAuth('Login')} style={st.loginBtn}><Text style={st.loginText}>{T.login}</Text></Pressable>
      ) : null}
    </View>
  );

  if (desktop) {
    return (
      <View style={{ flex: 1, backgroundColor: '#F2F3F5' }}>
        {header}
        <View style={{ flex: 1, flexDirection: 'row' }}>
          <View style={{ flex: 1, flexBasis: 0, minWidth: 0, overflow: 'hidden' }}>
            <Image source={PHOTO} style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={T.photoAlt} />
            {view === 'success' ? <OfferConfetti height={900} /> : null}
            <View style={st.photoChipDesk}><Text style={st.photoChipText}>{T.photoChipDesktop}</Text></View>
            <Text style={st.photoCaption}>{T.photoCaption}</Text>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 40 }}>
            {card}
          </ScrollView>
        </View>
      </View>
    );
  }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#F2F3F5' }} contentContainerStyle={{ paddingBottom: 40 }}>
      {header}
      <View style={{ height: narrow ? 250 : 300 }}>
        <Image source={PHOTO} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel={T.photoAlt} />
        {view === 'success' ? <OfferConfetti height={narrow ? 250 : 300} /> : null}
        <View style={st.photoChip}><Text style={st.photoChipText}>{T.photoChip}</Text></View>
      </View>
      {card}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  header: { height: 64, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,.06)' },
  loginBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,.22)', alignItems: 'center', justifyContent: 'center' },
  loginText: { fontSize: 15, fontWeight: '700', color: '#111' },
  photoChip: { position: 'absolute', left: 16, top: 16, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  photoChipDesk: { position: 'absolute', left: 32, bottom: 84, backgroundColor: '#fff', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  photoChipText: { fontSize: 14, fontWeight: '700', color: '#111' },
  photoCaption: { position: 'absolute', left: 32, bottom: 36, color: '#fff', fontFamily: HEAD, fontSize: 28, textShadowColor: 'rgba(0,0,0,.35)', textShadowRadius: 8 },
  card: { marginTop: -40, marginHorizontal: 16, backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, padding: 24, paddingTop: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,.08)' },
  cardDesktop: { marginTop: 0, marginHorizontal: 0, width: '100%', maxWidth: 480 },
  badge: { position: 'absolute', top: -32, alignSelf: 'center', width: 64, height: 64, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badgeBorder: { borderWidth: 1, borderColor: 'rgba(17,17,17,.08)' },
  stateLabel: { fontSize: 14, fontWeight: '700', color: '#C62F28' },
  eyebrow: { fontSize: 14, fontWeight: '700', color: '#5F6368', textAlign: 'center', marginBottom: 8 },
  h1: { fontFamily: HEAD, fontSize: 32, lineHeight: 38, color: '#111', textAlign: 'center' },
  h1Narrow: { fontSize: 28, lineHeight: 34 },
  h1Desktop: { fontSize: 40, lineHeight: 46 },
  hl: { backgroundColor: '#FF5A4A', color: '#111' },
  body: { fontSize: 16, lineHeight: 24, color: '#111', textAlign: 'center' },
  note: { flexDirection: 'row', gap: 10, backgroundColor: '#F2F3F5', borderRadius: 12, padding: 12, alignItems: 'flex-start' },
  noteTitle: { fontSize: 15, fontWeight: '700', color: '#111' },
  noteBody: { fontSize: 14, lineHeight: 20, color: '#5F6368', marginTop: 2 },
  claimingAs: { fontSize: 14, color: '#5F6368', textAlign: 'center' },
  chip: { alignSelf: 'center', marginTop: 10, backgroundColor: '#FFE9E6', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  chipText: { fontSize: 14, fontWeight: '600', color: '#111' },
  btn: { minHeight: 56, borderRadius: 12, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', paddingHorizontal: 16 },
  btnPrimary: { backgroundColor: '#FF5A4A' },
  btnOutline: { backgroundColor: '#fff', borderWidth: 1, borderColor: 'rgba(17,17,17,.22)' },
  btnText: { fontSize: 16, fontWeight: '700', color: '#111' },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  link: { color: '#C62F28', fontSize: 15, fontWeight: '600' },
  foot: { fontSize: 14, color: '#5F6368' },
  srOnly: { position: 'absolute', width: 1, height: 1, opacity: 0 },
});
