import { SUPER_EXPLAINER } from '../../constants/boostVsSuperCopy';
import { SuperStarIcon } from '../../components/superMessage/SuperStarIcon';
import { HostRenterGender } from '../../components/HostRenterGender';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useGlassTabBarDockReplacement } from '../../components/navigation/glassTabBarDock';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet, Pressable, Platform, useWindowDimensions } from 'react-native';
import { SubwayBullets } from '../../components/ui/DirectionACard';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Badge, Button, Sub, WebPage } from './_shell';
import { notify, confirmAction, promptAction } from './_actions';
import { notifySidebarRefresh } from '../../utils/sidebarRefresh';
import { formatBudgetDisplay } from '../../utils/money';
import { formatFriendlyMoveInDate } from '../../utils/dateUtils';
import { supabase } from '../../lib/supabase';
import { getMyRenterAddons, sendMessageRequest } from '../../services/renterAddonsService';
import { MESSAGE_CREDIT_SUMMARY, renterDayPassEnabled, messageCreditsEnabled } from '../../supabase/functions/_shared/renterMonetization.ts';
import { whatIDoLine } from '../../utils/matchingCore';
import { useAuth } from '../../contexts/AuthContext';
import { recordPiBrowseContext } from '../../utils/piStarterPrompts';
import { WebGroupAddActions } from './_groupInvite';
import { getUserProfile, recordProfileView } from '../../services/profileService';
import { nameWithAge, renterAgeForViewer } from '../../utils/ageDisplay';
import { sendLike, sendPass } from '../../services/discoverService';
import { SuperMessageComposerModal } from '../../components/superMessage/SuperMessageComposerModal';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { getRoommateBreakdown, CompatibilityBreakdown, BreakdownCategory } from '../../services/compatibilityBreakdownService';
import { buildRoommateProfile, breakdownToScoreMap } from './_matchMappers';
import { displayNameOf, safeInitials, firstNameOf } from '../../utils/displayName';
import { genderDisplayLabel } from '../../constants/genderFieldCopy';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { smokingAnswered } from '../../utils/smokingAnswered';
import { ReportBlockSheet } from '../../components/ReportBlockSheet';
import { reportUser, blockUser } from '../../services/moderationService';
import { isAlreadyBlockedError } from '../../utils/chatSafety';
import { requestRenterPaywall } from '../../utils/renterPaywallEvents';
import { photoSwipeStep, photoWheelStep, stepPhotoIndex } from '../../utils/photoSwipe';

import { palette } from '../../constants/tokens';
import { useWebProfileGate } from '../../components/web/WebFeatureGateModal';
const STATUS_COLOR: Record<BreakdownCategory['status'], string> = {
  excellent: '#3ECF8E',
  good: '#3ECF8E',
  fair: '#f59e0b',
  poor: '#e74c3c',
  dealbreaker: '#e74c3c',
};
const AMBER_PI = palette.amber;
const AMBER = '#f59e0b';
const GREEN = '#2ecc71';
const RED = '#e74c3c';


function initialsOf(name?: string | null) {
  return safeInitials(name);
}

function matchPillColor(score: number): string {
  if (score >= 80) return GREEN;
  if (score >= 60) return AMBER;
  return RED;
}

/** Color-coded match pill (Dec 28 2026): green >= 80, amber >= 65, orange >= 50, coral below. Dark ink on every tone. */
function detailMatchTone(score: number): { bg: string; fg: string } {
  if (score >= 80) return { bg: '#3ECF8E', fg: '#111111' };
  if (score >= 65) return { bg: '#FFB000', fg: '#111111' };
  if (score >= 50) return { bg: '#FB923C', fg: '#111111' };
  return { bg: '#FF5A4A', fg: '#111111' };
}

function matchLabel(score: number): string {
  if (score >= 90) return 'Perfect';
  if (score >= 80) return 'Great';
  if (score >= 65) return 'Good';
  if (score >= 50) return 'Match';
  return 'Low';
}

// Roommate Detail D3 (Dec 27 2026): R1 Clean Profile tokens. Legacy violet/teal fallback gradients removed.
const D3 = {
  canvas: '#F2F3F5',
  border: '#E4E6EB',
  hair: '#ECEDEF',
  ink: '#111111',
  ink2: '#4A4F55',
  coral: '#FF5A4A',
  link: '#C62F28',
  green: '#0F6B3F',
  greenBg: '#E7F6EE',
  amber: '#FFB000',
  amberBg: '#FFF8EB',
  amberBorder: '#F3D9A4',
  concern: '#7A4100',
  concernBg: '#FFF4DC',
};

export default function WebRoommateDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user: me } = useAuth();
  const { guard: guardProfileGate, gateModal } = useWebProfileGate();
  const { width } = useWindowDimensions();
  const isTwoCol = width >= 880;
  const userId: string | undefined = route.params?.userId;
  const [target, setTarget] = useState<{ user: any; profile: any } | null>(null);
  // Pi intelligent starter pills: remember that the user was browsing roommates (no profile data stored).
  useEffect(() => {
    if (!target?.user || !me?.id || me.id === userId) return;
    recordPiBrowseContext(me.id, { topic: 'roommate' }).catch(() => { /* ignore */ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.user?.id]);
  const [loading, setLoading] = useState(true);
  const [breakdown, setBreakdown] = useState<CompatibilityBreakdown | null>(null);
  const [busy, setBusy] = useState(false);
  const [activePhoto, setActivePhoto] = useState(0);
  const photoGesture = useRef<{ x: number; y: number; kind: 'touch' | 'mouse'; pointerId?: number } | null>(null);
  const wheelLockUntil = useRef(0);
  const photoCountRef = useRef(0);
  const stepPhotoRef = useRef<(delta: number) => void>(() => {});
  const [sentAction, setSentAction] = useState<'none' | 'like' | 'super_interest' | 'matched'>('none');
  const [whyOpen, setWhyOpen] = useState(false);
  const [safetyOpen, setSafetyOpen] = useState(false);

  const renterAccess = useRenterAccess();   // paid renter plans; inert while RENTER_PAYWALL_ENABLED is OFF
  const isPremium = useMemo(() => {
    // While the renter paywall is ON the full compatibility breakdown is an Elite feature (real stored plan, not BETA_MODE).
    if (renterAccess.gated) return !renterAccess.eliteLocked('compatibility_breakdown');
    const plan = (me as any)?.subscription?.plan || (me as any)?.profileData?.plan;
    return plan === 'plus' || plan === 'elite';
  }, [me, renterAccess.gated, renterAccess.tier]);

  const load = useCallback(async () => {
    if (!userId) { setLoading(false); return; }
    setLoading(true);
    try {
      const t = await getUserProfile(userId);
      if (!t.user) { setTarget(null); return; }
      setTarget(t as any);
      setActivePhoto(0);
      if (me?.id && me.id !== userId) {
        try { await recordProfileView(me.id, userId); } catch { /* swallow */ }
      }
      if (me?.id) {
        try {
          const b = await getRoommateBreakdown(
            me as any,
            buildRoommateProfile(t.user, t.profile),
            me.id,
            isPremium,
          );
          setBreakdown(b);
        } catch { /* swallow */ }
      }
    } finally {
      setLoading(false);
    }
  }, [userId, me?.id, isPremium]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    let alive = true;
    if (!me?.id || !userId || me.id === userId) return;
    (async () => {
      try {
        const [{ data: mRow }, { data: cRow }] = await Promise.all([
          supabase.from('matches').select('id, status').or(`and(user_id_1.eq.${me.id},user_id_2.eq.${userId}),and(user_id_1.eq.${userId},user_id_2.eq.${me.id})`).eq('status', 'matched').limit(1).maybeSingle(),
          supabase.from('interest_cards').select('action, status').eq('sender_id', me.id).eq('recipient_id', userId).in('action', ['like', 'super_interest']).order('created_at', { ascending: false }).limit(1).maybeSingle(),
        ]);
        if (!alive) return;
        if (mRow) setSentAction('matched');
        else if (cRow?.action === 'super_interest') setSentAction('super_interest');
        else if (cRow?.action === 'like') setSentAction('like');
      } catch { /* non-fatal */ }
    })();
    return () => { alive = false; };
  }, [me?.id, userId]);

  const onLike = async () => {
    if (!me || !userId || busy) return;
    if (!guardProfileGate('swipe')) return;
    setBusy(true);
    try {
      const result: any = await sendLike(me.id, userId, breakdown?.overallScore || 0, breakdownToScoreMap(breakdown), undefined, breakdown ? breakdown.overallScore : null);
      const match = result?.matchPromise ? await result.matchPromise : null;
      setSentAction(match ? 'matched' : 'like');
      notify(match ? "It's a match! You can message each other now." : 'Interest sent!');
      notifySidebarRefresh();
    } catch (e: any) { notify(e?.message || 'Could not send'); }
    finally { setBusy(false); }
  };
  const onPass = async () => {
    if (!me || !userId || busy) return;
    setBusy(true);
    try {
      await sendPass(me.id, userId, breakdown?.overallScore || 0, breakdownToScoreMap(breakdown), undefined, breakdown ? breakdown.overallScore : null);
      navigation.goBack();
    } catch (e: any) { notify(e?.message || 'Could not send'); }
    finally { setBusy(false); }
  };
  const monFlags = useMonetizationFlags();
  const [superComposerOpen, setSuperComposerOpen] = useState(false);
  const onSuper = () => {
    if (!me || !userId || sentAction === 'super_interest' || sentAction === 'matched') return;
    if (!guardProfileGate('super_interest')) return;
    setSuperComposerOpen(true);
  };
  const openMessages = (params?: Record<string, string>) => { try { navigation.navigate('WebMessages' as any, params); } catch { /* no-op */ } };
  // Message button. Already connected -> open the thread. Otherwise (renters) a message request, paid on the server with a
  // 24-Hour Pass conversation or 1 message credit (send_message_request, draft 98). Hosts are messaged from their listing.
  const onMessage = async () => {
    if (!userId) { openMessages(); return; }
    if (!me || busy || (me as any)?.role !== 'renter') { openMessages({ participantId: userId }); return; }
    const { data: existing } = await supabase
      .from('matches')
      .select('id')
      .or(`and(user_id_1.eq.${me.id},user_id_2.eq.${userId}),and(user_id_1.eq.${userId},user_id_2.eq.${me.id})`)
      .limit(1);
    if (existing && existing.length > 0) { openMessages({ matchId: String(existing[0].id), participantId: userId }); return; }
    const addons = await getMyRenterAddons();
    const name = displayNameOf(target?.user) || 'this person';
    if (!addons || (addons.passConversationsLeft <= 0 && addons.messageCredits <= 0)) {
      // Dec 24 2026: the 24-Hour Pass and message credits are OFF by default for the beta. Only offer "See prices?"
      // when at least one of them is on sale; otherwise just explain that matching comes first.
      if (!renterDayPassEnabled() && !messageCreditsEnabled()) {
        notify(`You haven't matched with ${name} yet. You can message once you match.`);
        return;
      }
      const go = await confirmAction(`You haven't matched with ${name} yet. To message them first, use a message credit or a 24-Hour Pass.\n\n${MESSAGE_CREDIT_SUMMARY}\n\nSee prices?`);
      if (go) { try { navigation.navigate('WebProfileBoost' as any); } catch { /* no-op */ } }
      return;
    }
    const cost = addons.passConversationsLeft > 0
      ? `This uses 1 of your 24-Hour Pass conversations (${addons.passConversationsLeft} left).`
      : `This uses 1 message credit (${addons.messageCredits} left).`;
    const text = await promptAction(`Message ${name}. You haven't matched yet. ${cost} They can reply; you can send more once they do.`);
    if (text == null || !text.trim()) return;
    setBusy(true);
    try {
      const r = await sendMessageRequest(userId, text);
      if (r.ok) { notify('Message sent.'); openMessages({ matchId: r.matchId, participantId: userId }); return; }
      if (r.code === 'already_connected') { openMessages({ participantId: userId }); return; }
      notify(r.message);
    } finally { setBusy(false); }
  };

  // CTO-233: on mobile web (<768) the dock replaces the glass tab bar and sits at the bottom of the screen.
  const dockReplacesTabBar = Platform.OS === 'web' && width < 768 && !loading && !!target?.user;
  useGlassTabBarDockReplacement(dockReplacesTabBar);
  const [dockHeight, setDockHeight] = useState(0);

  if (loading) {
    return <WebPage bg={D3.canvas}><View style={s.centered}><ActivityIndicator color={C.primary} /></View></WebPage>;
  }
  if (!target?.user) {
    return (
      <WebPage bg={D3.canvas}>
        <ScrollView contentContainerStyle={s.centered}>
          <Feather name="user-x" size={32} color={C.ink3} />
          <Text style={{ marginTop: 12, fontWeight: '700', color: C.ink }}>Profile not found</Text>
          <Sub style={{ marginTop: 4 }}>This roommate isn’t available right now.</Sub>
          <Button label="Go back" variant="outline" onPress={() => navigation.goBack()} style={{ marginTop: 16 }} />
        </ScrollView>
      </WebPage>
    );
  }

  const { user, profile } = target;
  const photos: string[] = (profile?.photos || []).filter(Boolean);
  const firstName = firstNameOf(displayNameOf(user, 'Roommate'), 'Roommate');
  const initials = initialsOf(displayNameOf(user, ''));
  const score = breakdown?.overallScore || 0;
  const matchColor = breakdown ? matchPillColor(score) : AMBER;
  const interests: string[] = (profile?.interests || profile?.lifestyle_tags || []) as string[];
  const myInterests: string[] = ((me as any)?.profileData?.interests || (me as any)?.interests || []) as string[];
  const profileNote: string | undefined = profile?.profileData?.profileNote || (profile as any)?.profile_note;
  const neighborhoods: string[] = profile?.preferred_neighborhoods || [];
  const budgetMin = profile?.budget_min;
  const budgetMax = profile?.budget_max;
  const budgetText = formatBudgetDisplay({
    min: budgetMin,
    max: budgetMax,
    noLimit: profile?.budget_no_limit,
    emptyLabel: 'Budget flexible',
    noLimitLabel: 'No limit',
    suffix: '/mo',
  });
  const moveIn = formatFriendlyMoveInDate(profile?.move_in_date || profile?.available_date) || 'ASAP';
  const rooms = profile?.bedrooms_needed || profile?.room_count || profile?.listing_type || '1 bd';
  const locationText = neighborhoods.length > 0 ? neighborhoods.slice(0, 3).join(', ') : (profile?.city || '—');
  const piText: string | undefined = profile?.ideal_roommate_text || profile?.looking_for;

  const myProfile: any = (me as any)?.profileData || {};
  const smokingComparable = smokingAnswered(profile?.smoking, profile?.dealbreakers)
    && smokingAnswered(myProfile?.smoking ?? (me as any)?.smoking, myProfile?.dealbreakers ?? (me as any)?.dealbreakers);
  const breakdownCategories = (breakdown?.categories || []).filter((c) => c.key !== 'smoking' || smokingComparable);
  const insights = breakdownCategories.reduce<{ strengths: BreakdownCategory[]; concerns: BreakdownCategory[] }>(
    (acc, c) => {
      if (c.status === 'excellent' || c.status === 'good') acc.strengths.push(c);
      else if (c.status === 'poor' || c.status === 'dealbreaker') acc.concerns.push(c);
      return acc;
    },
    { strengths: [], concerns: [] },
  );

  const lifestyleRows: { icon: any; title: string; sub: string }[] = [];
  if (profile?.cleanliness != null) {
    const v = Number(profile.cleanliness);
    const title = v >= 4 ? 'Very tidy' : v >= 3 ? 'Moderate' : 'Relaxed';
    lifestyleRows.push({ icon: 'star', title, sub: v >= 4 ? 'Keeps things clean' : v >= 3 ? 'Moderately tidy' : 'Easygoing about mess' });
  }
  if (profile?.noise_tolerance != null || profile?.social_level != null) {
    const v = Number(profile.social_level ?? profile.noise_tolerance);
    const title = v >= 4 ? 'Social' : v >= 3 ? 'Moderate' : 'Quiet';
    lifestyleRows.push({ icon: 'users', title, sub: v >= 4 ? 'Loves having people over' : v >= 3 ? 'Balanced — social but values quiet time' : 'Prefers a calm home' });
  }
  if (profile?.work_schedule) {
    lifestyleRows.push({ icon: 'briefcase', title: String(profile.work_schedule), sub: 'Schedule preference' });
  }
  // Pass 22: never show a default/unanswered smoking value as "No Smoking — Prefers a smoke-free home".
  if (profile?.smoking != null && smokingAnswered(profile.smoking, profile.dealbreakers)) {
    const smokes = profile.smoking === true || /^(yes|true|occasionally|sometimes|social|outside|only_outside|outside_only)$/i.test(String(profile.smoking).trim());
    lifestyleRows.push({ icon: smokes ? 'check' : 'x', title: smokes ? 'Smoker' : 'No Smoking', sub: smokes ? 'Open to smoking' : 'Prefers a smoke-free home' });
  }
  if (profile?.pets != null) {
    lifestyleRows.push({ icon: 'heart', title: profile.pets ? 'Pet friendly' : 'No pets', sub: profile.pets ? 'Has or welcomes pets' : 'Prefers pet-free living' });
  }

  const visibleBars = breakdownCategories.slice(0, isPremium ? undefined : 4);

  const canSafety = !!(userId && me?.id && me.id !== userId);
  const showGroupActions = !!(userId && me?.id && me.id !== userId && (me as any)?.role === 'renter' && (target?.user as any)?.role !== 'host');
  const interestedLabel = sentAction === 'matched' ? 'Matched' : sentAction === 'like' || sentAction === 'super_interest' ? 'Interest sent' : "I'm Interested";
  const interestedDisabled = busy || sentAction === 'like' || sentAction === 'super_interest' || sentAction === 'matched';

  /* Stat strip: Budget / Location / Move-in / Rooms */
  const statStrip = (
    <View style={[s.statStrip, !isTwoCol ? s.statStripMobile : null]} testID="roommate-detail-stats">
      <StatItem icon="dollar-sign" val={budgetText} lbl="Budget" half={!isTwoCol} />
      <StatItem icon="map-pin" val={locationText} lbl="Location" border half={!isTwoCol} />
      <StatItem icon="calendar" val={String(moveIn)} lbl="Move-in" border={!isTwoCol ? false : true} half={!isTwoCol} topBorder={!isTwoCol} />
      <StatItem icon="home" val={String(rooms)} lbl="Rooms" border half={!isTwoCol} topBorder={!isTwoCol} />
    </View>
  );

  const primaryActions = (
    <View style={s.actionRow}>
      <Pressable onPress={onPass} disabled={busy} style={s.actionCircle} accessibilityRole="button" accessibilityLabel="Pass">
        <Feather name="x" size={20} color={D3.ink} />
      </Pressable>
      <Pressable
        onPress={onLike}
        disabled={interestedDisabled}
        style={[s.btnInterested, interestedDisabled && sentAction !== 'none' ? { opacity: 0.72 } : null]}
        accessibilityRole="button"
        accessibilityLabel={interestedLabel}
      >
        <Feather name={sentAction === 'none' ? 'heart' : 'check'} size={18} color={D3.ink} />
        <Text style={s.btnInterestedText}>{interestedLabel}</Text>
      </Pressable>
      <Pressable onPress={onMessage} style={s.actionCircle} accessibilityRole="button" accessibilityLabel="Message">
        <Feather name="message-circle" size={20} color={D3.ink} />
      </Pressable>
    </View>
  );

  const targetOptedOut = (target?.user as any)?.accept_super_messages === false;
  const superInterestBtn = (!monFlags.superMessageEnabled || targetOptedOut) ? null : (
    <Pressable
      onPress={onSuper}
      disabled={busy || sentAction === 'super_interest' || sentAction === 'matched'}
      style={[s.superBtn, sentAction === 'super_interest' && { backgroundColor: '#FFF1EF' }, sentAction === 'matched' && { opacity: 0.7 }]}
      accessibilityRole="button"
      accessibilityLabel={sentAction === 'super_interest' ? 'Super sent' : 'Super'}
      testID="roommate-detail-super-btn"
    >
      <View style={{ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: sentAction === 'super_interest' ? '#FFF1EF' : '#FFFFFF', borderWidth: 1.5, borderColor: '#FF5A4A' }}><SuperStarIcon size={18} filled={sentAction === 'super_interest'} /></View>
      <Text style={s.superBtnText}>{sentAction === 'super_interest' ? 'Super sent' : 'Super'}</Text>
    </Pressable>
  );

  const groupActions = showGroupActions ? (
    <View style={{ marginTop: 10 }}>
      <WebGroupAddActions viewerId={me!.id} otherUserId={userId!} otherName={displayNameOf(target?.user) || 'them'} testIDPrefix="profile-group" appearance="d3" />
    </View>
  ) : null;

  const goBack = () => {
    try { if (navigation.canGoBack()) navigation.goBack(); else navigation.navigate('WebRoommates' as any); }
    catch { try { navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } }
  };

  const onShare = async () => {
    const url = typeof window !== 'undefined' && window.location ? window.location.href : '';
    const title = displayNameOf(target?.user, 'Roommate') + ' on Rhome';
    try {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (nav?.share) { await nav.share({ title, url }); return; }
      const Clipboard = require('expo-clipboard');
      await Clipboard.setStringAsync(url);
      notify('Profile link copied.');
    } catch { /* user dismissed the share sheet */ }
  };

  const trains: string[] = (() => {
    const raw: any = (profile as any)?.preferred_trains ?? (user as any)?.preferred_trains ?? (profile as any)?.profileData?.preferredTrains ?? [];
    const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,\s]+/) : [];
    return Array.from(new Set(list.map((t: any) => String(t || '').trim().toUpperCase()).filter(Boolean)));
  })();
  const hoodPill = neighborhoods.length > 0 ? neighborhoods[0] : (profile?.city || '');
  const photoCount = photos.length;
  const stepPhoto = (delta: number) => setActivePhoto((i) => stepPhotoIndex(i, delta, photoCount));

  // Horizontal photo swipe (Dec 28 2026): touch swipe on mobile web, mouse/pointer drag and horizontal
  // trackpad scroll on desktop. Only a clearly horizontal gesture (>= 35px and wider than it is tall)
  // changes the photo, so vertical page scrolling is never hijacked. Arrows, dots, counter and
  // thumbnails all read activePhoto, so they stay in sync.
  photoCountRef.current = photoCount;
  stepPhotoRef.current = stepPhoto;
  const beginPhotoGesture = (x: number, y: number, kind: 'touch' | 'mouse', pointerId?: number) => {
    photoGesture.current = { x, y, kind, pointerId };
  };
  const endPhotoGesture = (x: number, y: number, kind: 'touch' | 'mouse') => {
    const start = photoGesture.current;
    if (!start || start.kind !== kind) return;
    photoGesture.current = null;
    if (photoCountRef.current < 2) return;
    const step = photoSwipeStep(x - start.x, y - start.y);
    if (step) stepPhotoRef.current(step);
  };
  const touchPoint = (e: any) => {
    const ne = e?.nativeEvent ?? e;
    const t = ne?.changedTouches?.[0] ?? ne?.touches?.[0];
    return t ? { x: Number(t.clientX ?? t.pageX ?? 0), y: Number(t.clientY ?? t.pageY ?? 0) } : null;
  };
  const heroSwipeHandlers: any = Platform.OS === 'web' ? {
    onTouchStart: (e: any) => { const t = touchPoint(e); if (t) beginPhotoGesture(t.x, t.y, 'touch'); },
    onTouchEnd: (e: any) => { const t = touchPoint(e); if (t) endPhotoGesture(t.x, t.y, 'touch'); },
    onTouchCancel: () => { if (photoGesture.current?.kind === 'touch') photoGesture.current = null; },
    onPointerDown: (e: any) => {
      const ne = e?.nativeEvent ?? e;
      if (!ne || ne.pointerType === 'touch') return; // touch is handled by the touch events above
      if (ne.button != null && ne.button !== 0) return;
      beginPhotoGesture(Number(ne.clientX ?? 0), Number(ne.clientY ?? 0), 'mouse', ne.pointerId);
      try { e?.currentTarget?.setPointerCapture?.(ne.pointerId); } catch { /* no capture */ }
    },
    onPointerUp: (e: any) => {
      const ne = e?.nativeEvent ?? e;
      if (!ne || ne.pointerType === 'touch') return;
      endPhotoGesture(Number(ne.clientX ?? 0), Number(ne.clientY ?? 0), 'mouse');
    },
    onPointerCancel: () => { if (photoGesture.current?.kind === 'mouse') photoGesture.current = null; },
    onWheel: (e: any) => {
      const ne = e?.nativeEvent ?? e;
      if (!ne || photoCountRef.current < 2) return;
      const step = photoWheelStep(Number(ne.deltaX ?? 0), Number(ne.deltaY ?? 0));
      if (!step) return;
      const now = Date.now();
      if (now < wheelLockUntil.current) return;
      wheelLockUntil.current = now + 350;
      stepPhotoRef.current(step);
    },
  } : {};

  /* ===== Photo hero (R1 photo language) ===== */
  const hero = (
    <View>
      <View
        style={[s.hero, { height: isTwoCol ? 392 : 372 }, Platform.OS === 'web' && photoCount > 1 ? ({ touchAction: 'pan-y', userSelect: 'none', cursor: 'grab' } as any) : null]}
        testID="roommate-detail-hero"
        {...heroSwipeHandlers}
      >
        {photos[activePhoto] ? (
          <Image source={{ uri: photos[activePhoto] }} style={[s.photoImg, Platform.OS === 'web' ? ({ objectPosition: 'center 18%' } as any) : null]} resizeMode="cover" />
        ) : (
          <View style={[s.photoImg, s.photoFallback]}>
            <Text style={s.photoFallbackText}>{initials[0]}</Text>
          </View>
        )}
        <View style={s.heroTopLeft} pointerEvents="none">
          <View style={s.rmPill}><Text style={s.rmPillText}>ROOMMATE</Text></View>
        </View>
        {hoodPill ? (
          <View style={s.heroTopRight} pointerEvents="none">
            <View style={s.hoodPill}><Text style={s.hoodPillText} numberOfLines={1}>{String(hoodPill).toUpperCase()}</Text></View>
          </View>
        ) : null}
        {photoCount > 1 ? (
          <>
            <Pressable onPress={() => stepPhoto(-1)} style={[s.arrow, { left: 10 }]} accessibilityRole="button" accessibilityLabel="Previous photo" testID="roommate-detail-prev">
              <Feather name="chevron-left" size={22} color={D3.ink} />
            </Pressable>
            <Pressable onPress={() => stepPhoto(1)} style={[s.arrow, { right: 10 }]} accessibilityRole="button" accessibilityLabel="Next photo" testID="roommate-detail-next">
              <Feather name="chevron-right" size={22} color={D3.ink} />
            </Pressable>
            <View style={s.dots} pointerEvents="none">
              {photos.slice(0, 5).map((_, i) => (
                <View key={i} style={[s.dot, i === activePhoto && s.dotActive]} />
              ))}
            </View>
            <View style={s.counter} pointerEvents="none" testID="roommate-detail-counter">
              <Text style={s.counterText}>{Math.min(activePhoto, photoCount - 1) + 1}/{photoCount}</Text>
            </View>
          </>
        ) : null}
      </View>

      {photoCount > 1 && isTwoCol ? (
        <View style={s.thumbs}>
          {photos.slice(0, 5).map((p, i) => (
            <Pressable key={p + '-' + i} onPress={() => setActivePhoto(i)} style={[s.thumb, i === activePhoto && s.thumbActive]} accessibilityRole="button" accessibilityLabel={'Photo ' + (i + 1)}>
              <Image source={{ uri: p }} style={[{ width: '100%', height: '100%' }, Platform.OS === 'web' ? ({ objectPosition: 'center 18%' } as any) : null]} resizeMode="cover" />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );

  /* ===== Identity card (moved off the photo) ===== */
  const identity = (
    <View style={s.card} testID="roommate-detail-identity">
      <View style={s.idTopRow}>
        <Text style={[s.name, { fontSize: isTwoCol ? 26 : 24 }]}>{nameWithAge(displayNameOf(user, '') || firstName, renterAgeForViewer(me as any, user ? { ...user, id: user.id ?? userId } : null))}</Text>
        {breakdown ? (
          <View style={[s.matchBadge, { backgroundColor: detailMatchTone(score).bg }]} testID="roommate-detail-match">
            <Feather name="heart" size={13} color={detailMatchTone(score).fg} />
            <Text style={[s.matchBadgeText, { color: detailMatchTone(score).fg }]}>{score}% {matchLabel(score)}</Text>
          </View>
        ) : null}
      </View>
      <Text style={s.idBudget}>{budgetText}</Text>
      <View style={s.idLine}>
        {hoodPill ? <Text style={s.idHood}>{String(hoodPill).toUpperCase()}</Text> : null}
        {whatIDoLine(user) ? (
          <View style={s.idItem}>
            <Feather name="briefcase" size={14} color={D3.ink2} />
            <Text style={s.idItemText}>What I do: {whatIDoLine(user)}</Text>
          </View>
        ) : null}
        {(me as any)?.role === 'host' && me?.id !== user?.id ? <HostRenterGender renterId={user?.id} testID="detail-gender" /> : genderDisplayLabel(user?.gender) ? <Text style={s.idItemText} testID="detail-gender">{genderDisplayLabel(user?.gender)}</Text> : null}
        <View style={s.idItem}>
          <Feather name="calendar" size={14} color={D3.ink2} />
          <Text style={s.idItemText}>Move-in {String(moveIn)}</Text>
        </View>
      </View>
      {isTwoCol ? <View style={{ marginTop: 14 }}>{statStrip}</View> : null}
      {isTwoCol ? (
        <View style={{ marginTop: 14 }}>
          {primaryActions}
          {superInterestBtn}
          {superInterestBtn ? <Text testID="super-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: "400", color: "#4B5563" }}>{SUPER_EXPLAINER}</Text> : null}
          {groupActions}
        </View>
      ) : null}
    </View>
  );

  const aboutCard = (
    <View style={s.card}>
      <Text style={s.sectionTitle}>About</Text>
      {(user?.bio || profile?.about_me || profile?.bio) ? (
        <Text style={[s.bioText, { marginTop: 8 }]}>{user?.bio || profile?.about_me || profile?.bio}</Text>
      ) : (
        <Text style={[s.bioText, { marginTop: 8, color: D3.ink2, fontStyle: 'italic' }]}>
          {(firstName || 'This roommate') + " hasn't added a bio yet."}
        </Text>
      )}

      {/* In Their Own Words */}
      {profileNote ? (
        <View style={s.ownWordsCard}>
          <View style={s.ownWordsHeader}>
            <Feather name="edit-3" size={14} color={D3.link} />
            <Text style={s.ownWordsLabel}>In their own words</Text>
          </View>
          <Text style={s.ownWordsText}>"{profileNote}"</Text>
          <View style={s.ownWordsAttr}>
            <Feather name="eye" size={13} color={D3.ink2} />
            <Text style={s.ownWordsAttrText}>Written by {firstName}</Text>
          </View>
        </View>
      ) : null}

      {/* Pi Looking For */}
      {piText ? (
        <View style={s.piSection}>
          <View style={s.piHeader}>
            <Text style={s.piHeaderText}>π Looking for…</Text>
          </View>
          <Text style={s.piText}>"{piText}"</Text>
        </View>
      ) : null}
    </View>
  );

  const lifestyleCard = lifestyleRows.length > 0 ? (
    <View style={s.card}>
      <Text style={s.sectionTitle}>Lifestyle</Text>
      <View style={s.lifeGrid}>
        {lifestyleRows.map((row, i) => (
          <View key={i} style={s.lifeCell}>
            <View style={s.lifestyleIcon}>
              <Feather name={row.icon} size={16} color={D3.link} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={s.lifestyleTitle}>{row.title}</Text>
              <Text style={s.lifestyleSub}>{row.sub}</Text>
            </View>
          </View>
        ))}
      </View>
    </View>
  ) : null;

  const neighborhoodsCard = (neighborhoods.length > 0 || trains.length > 0) ? (
    <View style={s.card} testID="roommate-detail-neighborhoods">
      <Text style={s.sectionTitle}>{trains.length > 0 ? 'Target neighborhoods & trains' : 'Target neighborhoods'}</Text>
      {neighborhoods.length > 0 ? (
        <View style={s.wantsRow}>
          <Feather name="map-pin" size={15} color={D3.link} />
          <Text style={s.wantsText}>Wants: {neighborhoods.join(', ')}</Text>
        </View>
      ) : null}
      {trains.length > 0 ? (
        <View style={{ marginTop: 10 }}>
          <SubwayBullets lines={trains} commuteText={neighborhoods.length > 0 ? 'Trains near ' + neighborhoods[0] : undefined} />
        </View>
      ) : null}
    </View>
  ) : null;

  const interestsCard = interests.length > 0 ? (
    <View style={s.card}>
      <Text style={s.sectionTitle}>Interests</Text>
      <View style={[s.chipsWrap, { marginTop: 12, marginBottom: 0 }]}>
        {interests.map((t: string) => {
          const shared = myInterests.includes(t);
          return (
            <View key={t} style={[s.interestTag, shared && s.interestTagShared]}>
              {shared ? <Feather name="heart" size={12} color={D3.link} style={{ marginRight: 4 }} /> : null}
              <Text style={[s.interestTagText, shared && s.interestTagTextShared]}>{t}</Text>
            </View>
          );
        })}
      </View>
    </View>
  ) : null;

  /* ===== Pi Match Insights ===== */
  const whyPanel = whyOpen ? (
    <View testID="roommate-why-panel" style={s.whyPanel}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: '800', color: D3.ink }}>Why this match</Text>
        <Pressable onPress={() => setWhyOpen(false)} accessibilityRole="button" accessibilityLabel="Close match breakdown" style={s.whyClose}>
          <Feather name="x" size={18} color={D3.ink2} />
        </Pressable>
      </View>
      {breakdown && breakdownCategories.length > 0 ? (
        <View style={{ gap: 8 }}>
          <Text style={{ fontSize: 14, color: D3.ink2 }}>
            Overall compatibility: <Text style={{ fontWeight: '800', color: D3.green }}>{score}% ({matchLabel(score)})</Text>
          </Text>
          {breakdownCategories.map((cat, idx) => (
            <View key={(cat.label || '') + idx} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <Text style={{ fontSize: 14, color: D3.ink, flex: 1 }}>{cat.label}</Text>
              <Text style={{ fontSize: 14, fontWeight: '700', color: D3.ink }}>{Math.round(cat.score)}%</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ fontSize: 14, color: D3.ink2 }}>Add more lifestyle details in your profile to see a full compatibility breakdown with {firstName}.</Text>
      )}
    </View>
  ) : null;

  const piFooter = (
    <View style={s.aiBtnRow}>
      <Pressable
        style={s.btnAi}
        accessibilityRole="button"
        accessibilityLabel="Why this match?"
        testID="roommate-why-match"
        onPress={() => setWhyOpen((v) => !v)}
      >
        <Feather name="zap" size={14} color={D3.link} />
        <Text style={s.btnAiText}>Why this match?</Text>
      </Pressable>
      <Pressable
        style={[s.btnAi, s.btnPi]}
        accessibilityRole="button"
        accessibilityLabel={'Ask AI about ' + firstName}
        testID="roommate-ask-ai"
        onPress={() => {
          const prompt = 'Tell me about my compatibility with ' + displayNameOf(user, firstName) + ' as a potential roommate and what questions I should ask them.';
          try { navigation.navigate('WebAIAssistant' as any, { initialPrompt: prompt, aboutUserId: userId }); }
          catch { notify('Could not open Pi assistant.'); }
        }}
      >
        <Text style={s.piMarkTiny}>π</Text>
        <Text style={[s.btnAiText, { color: '#C62F28' }]} numberOfLines={1}>Ask AI about {firstName}</Text>
      </Pressable>
    </View>
  );

  const insightsCard = (
    <View style={s.piCard} testID="roommate-detail-insights">
      {breakdown ? (
        <>
          <View style={s.piCardHead}>
            <View style={s.piMark}><Text style={s.piMarkText}>π</Text></View>
            <Text style={s.piCardTitle}>Match Insights</Text>
            <View style={{ flex: 1 }} />
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={s.piScore}>{score}%</Text>
              <Text style={s.piScoreLabel}>{matchLabel(score)} match</Text>
            </View>
          </View>
          <View style={s.piCardBody}>
            {(insights.strengths.length > 0 || insights.concerns.length > 0) ? (
              <View style={s.chipsWrap}>
                {insights.strengths.slice(0, 3).map((c) => (
                  <View key={'s-' + c.key} style={[s.insightChip, { backgroundColor: D3.greenBg }]}>
                    <Feather name="check-circle" size={13} color={D3.green} />
                    <Text style={[s.insightChipText, { color: D3.green }]}>{c.label}</Text>
                  </View>
                ))}
                {insights.concerns.slice(0, 2).map((c) => (
                  <View key={'c-' + c.key} style={[s.insightChip, { backgroundColor: D3.concernBg }]}>
                    <Feather name="alert-circle" size={13} color={D3.concern} />
                    <Text style={[s.insightChipText, { color: D3.concern }]}>{c.label} mismatch</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={{ gap: 10 }}>
              {visibleBars.map((cat) => (
                <View key={cat.key} style={s.compatRow}>
                  <Text style={s.compatLabel}>{cat.label}</Text>
                  <View style={s.barTrack}>
                    <View style={[s.barFill, { width: (cat.score + '%') as any, backgroundColor: STATUS_COLOR[cat.status] }]} />
                  </View>
                  <Text style={s.compatPct}>{cat.score}%</Text>
                </View>
              ))}
            </View>
            {!isPremium && (breakdown.categories.length > 4) ? (
              <Pressable onPress={() => (renterAccess.gated ? requestRenterPaywall('compatibility_breakdown') : navigation.navigate('WebPlans' as any))} style={s.upgradeLink} accessibilityRole="link">
                <Text style={s.upgradeLinkText}>
                  Upgrade to see all {breakdown.categories.length} factors →
                </Text>
              </Pressable>
            ) : null}
            {piFooter}
            {whyPanel}
          </View>
        </>
      ) : (
        <View style={s.piCardBody}>
          <Text style={s.sectionTitle}>Match Insights</Text>
          {piFooter}
          {whyPanel}
        </View>
      )}
    </View>
  );

  const secondaryActions = (superInterestBtn || showGroupActions) ? (
    <View style={s.card}>
      {superInterestBtn}
      {superInterestBtn ? <Text testID="super-explainer" style={{ fontSize: 14, lineHeight: 20, fontWeight: "400", color: "#4B5563" }}>{SUPER_EXPLAINER}</Text> : null}
      {groupActions}
    </View>
  ) : null;

  const safetyCard = canSafety ? (
    <View style={[s.card, { paddingVertical: 4 }]}>
      <Pressable
        onPress={() => setSafetyOpen(true)}
        style={s.safeRow}
        accessibilityRole="button"
        accessibilityLabel={'Report or block ' + firstName}
        testID="roommate-report-block"
      >
        <Feather name="flag" size={16} color={D3.ink2} />
        <Text style={s.safeRowText}>Report or block</Text>
        <Feather name="chevron-right" size={18} color={D3.ink2} />
      </Pressable>
      <View style={s.safeDivider} />
      <Pressable onPress={() => { try { navigation.navigate('WebWriteTestimonial' as any, { userId }); } catch { /* no-op */ } }} style={s.safeRow} accessibilityRole="button" accessibilityLabel="Write a testimonial">
        <Feather name="edit-3" size={16} color={D3.ink2} />
        <Text style={s.safeRowText}>Write a testimonial</Text>
        <Feather name="chevron-right" size={18} color={D3.ink2} />
      </Pressable>
    </View>
  ) : null;

  return (
    <WebPage bg={D3.canvas}>
      {!isTwoCol ? (
        <View style={s.mobileTopBar} testID="roommate-detail-topbar">
          <Pressable onPress={goBack} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Back to Roommates">
            <Feather name="arrow-left" size={20} color={D3.ink} />
          </Pressable>
          <Text style={s.mobileTopTitle} numberOfLines={1}>Roommate profile</Text>
          <Pressable onPress={onShare} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Share profile" testID="roommate-detail-share">
            <Feather name="share" size={18} color={D3.ink} />
          </Pressable>
          {canSafety ? (
            <Pressable onPress={() => setSafetyOpen(true)} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={'More options, report or block ' + firstName} testID="roommate-detail-overflow">
              <Feather name="more-horizontal" size={20} color={D3.ink} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      <ScrollView style={{ flex: 1, backgroundColor: D3.canvas }} contentContainerStyle={[s.page, !isTwoCol ? { padding: 12, paddingBottom: dockReplacesTabBar && dockHeight ? dockHeight + 16 : 120 } : null]}>
        {isTwoCol ? (
          <View style={s.deskTopRow}>
            <Pressable onPress={goBack} style={s.backLink} accessibilityRole="button" accessibilityLabel="Back to Roommates">
              <Feather name="arrow-left" size={16} color={D3.ink2} />
              <Text style={s.backLinkText}>Back to Roommates</Text>
            </Pressable>
            <View style={{ flex: 1 }} />
            <Pressable onPress={onShare} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Share profile" testID="roommate-detail-share">
              <Feather name="share" size={18} color={D3.ink} />
            </Pressable>
            {canSafety ? (
              <Pressable onPress={() => setSafetyOpen(true)} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={'More options, report or block ' + firstName} testID="roommate-detail-overflow">
                <Feather name="more-horizontal" size={20} color={D3.ink} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {isTwoCol ? (
          <View style={s.layoutTwo}>
            <View style={s.leftCol}>
              {hero}
              {aboutCard}
              {lifestyleCard}
              {neighborhoodsCard}
              {interestsCard}
            </View>
            <View style={s.rightCol}>
              {identity}
              {insightsCard}
              {safetyCard}
            </View>
          </View>
        ) : (
          <View style={s.layoutOne}>
            {hero}
            {identity}
            {statStrip}
            {aboutCard}
            {lifestyleCard}
            {neighborhoodsCard}
            {insightsCard}
            {secondaryActions}
            {safetyCard}
            {interestsCard}
          </View>
        )}
      </ScrollView>
      {!isTwoCol ? (
        <View style={[s.dock, dockReplacesTabBar && { bottom: 0 }]} onLayout={(e) => setDockHeight(e.nativeEvent.layout.height)} testID="roommate-detail-dock">
          {primaryActions}
        </View>
      ) : null}
      <ReportBlockSheet
        visible={safetyOpen && !!userId && me?.id !== userId}
        onClose={() => setSafetyOpen(false)}
        userName={firstName}
        type="user"
        onReport={async (reason, details) => {
          if (!me?.id || !userId) throw new Error('Sign in to report.');
          await reportUser(me.id, userId, reason, details);
        }}
        onBlock={async () => {
          if (!me?.id || !userId) throw new Error('Sign in to block.');
          try { await blockUser(me.id, userId); }
          catch (e: any) { if (!isAlreadyBlockedError(e)) throw e; }
          try { navigation.navigate('WebRoommates' as any); } catch { /* no-op */ }
        }}
      />
      {gateModal}
    
      <SuperMessageComposerModal
        visible={superComposerOpen}
        onClose={() => setSuperComposerOpen(false)}
        recipientUserId={userId ?? null}
        recipientName={displayNameOf(target?.user, 'Member')}
        recipientAvatar={photos?.[0] ?? null}
        chargingEnabled={monFlags.superMessageChargingEnabled}
        onOpenPlans={() => { try { navigation.navigate('WebPlans' as any); } catch { /* ignore */ } }}
        onSent={(res) => {
          if (res.delivered) {
            setSentAction('super_interest');
            notify(SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5));
          } else {
            notify(SUPER_MESSAGE_COPY.undeliveredReturned);
          }
        }}
      />
    </WebPage>
  );
}


function StatItem({ icon, val, lbl, border, half, topBorder }: { icon: any; val: string; lbl: string; border?: boolean; half?: boolean; topBorder?: boolean }) {
  return (
    <View style={[s.statItem, half ? { flexBasis: '50%', flexGrow: 0 } : null, border ? { borderLeftWidth: 1, borderLeftColor: D3.hair } : null, topBorder ? { borderTopWidth: 1, borderTopColor: D3.hair } : null]}>
      <Feather name={icon} size={16} color={D3.link} style={{ marginBottom: 6 }} />
      <Text style={s.statVal}>{val}</Text>
      <Text style={s.statLbl}>{lbl}</Text>
    </View>
  );
}

const cardShadow: any = Platform.OS === 'web' ? { boxShadow: '0 2px 8px rgba(17,17,17,0.06)' } : {};

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 },
  page: { padding: 24, paddingBottom: 80, maxWidth: 1120, width: '100%', alignSelf: 'center' },
  deskTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 },
  layoutTwo: { flexDirection: 'row', gap: 24, alignItems: 'flex-start' },
  leftCol: { flex: 58, minWidth: 0, gap: 16 },
  rightCol: { flex: 42, minWidth: 0, gap: 16, position: ('sticky' as any), top: 88 },
  layoutOne: { flexDirection: 'column', gap: 12, maxWidth: 560, width: '100%', alignSelf: 'center' },

  mobileTopBar: { height: 48, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: D3.border },
  mobileTopTitle: { flex: 1, textAlign: 'center', fontSize: 16, fontWeight: '700', color: D3.ink },
  iconBtn: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3.border },

  backLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44 },
  backLinkText: { color: D3.ink2, fontSize: 14, fontWeight: '500' },

  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: D3.border, padding: 16, ...cardShadow },

  hero: { borderRadius: 16, overflow: 'hidden', position: 'relative', backgroundColor: '#E4E6EB', borderWidth: 1, borderColor: D3.border },
  photoImg: { width: '100%', height: '100%' },
  photoFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#E4E6EB' },
  photoFallbackText: { color: D3.ink, fontSize: 100, fontWeight: '700' },
  heroTopLeft: { position: 'absolute', top: 12, left: 12 },
  heroTopRight: { position: 'absolute', top: 12, right: 12, maxWidth: '60%' },
  rmPill: { minHeight: 28, justifyContent: 'center', paddingHorizontal: 10, borderRadius: 999, backgroundColor: '#111111' },
  rmPillText: { color: '#FFFFFF', fontSize: 14, fontWeight: '800', letterSpacing: 0.6 },
  hoodPill: { minHeight: 28, justifyContent: 'center', paddingHorizontal: 11, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.93)' },
  hoodPillText: { color: D3.ink, fontSize: 14, fontWeight: '700', letterSpacing: 0.4 },
  arrow: { position: 'absolute', top: '50%', marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(255,255,255,0.94)', alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'rgba(17,17,17,0.06)' },
  dots: { position: 'absolute', bottom: 14, left: 0, right: 0, flexDirection: 'row', gap: 6, justifyContent: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.55)' },
  dotActive: { backgroundColor: '#FFFFFF', width: 18 },
  counter: { position: 'absolute', bottom: 10, right: 10, paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999, backgroundColor: 'rgba(17,17,17,0.78)' },
  counterText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },

  thumbs: { flexDirection: 'row', gap: 8, marginTop: 12 },
  thumb: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', opacity: 0.7 },
  thumbActive: { borderColor: D3.coral, opacity: 1 },

  idTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' },
  name: { fontWeight: '800', color: D3.ink, letterSpacing: -0.3, flexShrink: 1 },
  matchBadge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: D3.greenBg },
  matchBadgeText: { fontSize: 14, fontWeight: '800', color: D3.green },
  idBudget: { marginTop: 6, fontSize: 18, fontWeight: '800', color: D3.ink },
  idLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12, rowGap: 6, marginTop: 8 },
  idHood: { fontSize: 14, fontWeight: '800', color: D3.link, letterSpacing: 0.4 },
  idItem: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  idItemText: { fontSize: 14, color: D3.ink2, flexShrink: 1 },

  actionRow: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  actionCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3.border, alignItems: 'center', justifyContent: 'center' },
  btnInterested: {
    flex: 1, minHeight: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12, paddingHorizontal: 12, borderRadius: 14, backgroundColor: D3.coral,
  },
  btnInterestedText: { fontSize: 16, fontWeight: '800', color: D3.ink },
  superBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 10, minHeight: 46, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: '#FF5A4A' },
  superBtnText: { color: D3.ink, fontWeight: '700', fontSize: 14 },

  dock: {
    // Sits above the 64px mobile web bottom tab bar (WebPage reserves that space on signed-in mobile web).
    position: 'absolute', left: 0, right: 0, bottom: 64,
    paddingHorizontal: 16, paddingTop: 10, paddingBottom: 22,
    backgroundColor: '#FFFFFF', borderTopWidth: 1, borderTopColor: D3.border,
    ...(Platform.OS === 'web' ? ({ paddingBottom: 'calc(22px + env(safe-area-inset-bottom))', boxShadow: '0 -2px 10px rgba(17,17,17,0.06)' } as any) : {}),
  },

  statStripMobile: { flexWrap: 'wrap' },
  statStrip: { flexDirection: 'row', backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: D3.border, ...cardShadow },
  statItem: { flex: 1, minWidth: 0, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6 },
  statVal: { fontSize: 14, fontWeight: '700', color: D3.ink, marginBottom: 2, textAlign: 'center', maxWidth: '100%', ...(Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as any) : {}) },
  statLbl: { fontSize: 14, fontWeight: '600', color: D3.ink2 },

  sectionTitle: { fontSize: 17, fontWeight: '800', color: D3.ink },

  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  insightChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  insightChipText: { fontSize: 14, fontWeight: '700' },

  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  compatLabel: { fontSize: 14, fontWeight: '600', color: D3.ink2, width: 104 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: D3.hair, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  compatPct: { fontSize: 14, fontWeight: '700', color: D3.ink, width: 40, textAlign: 'right' },
  upgradeLink: { marginTop: 12, minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  upgradeLinkText: { color: D3.link, fontWeight: '700', fontSize: 14, textDecorationLine: 'underline' },

  piCard: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: D3.border, overflow: 'hidden', ...cardShadow },
  piCardHead: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12, backgroundColor: '#FFF1EF', borderBottomWidth: 1, borderBottomColor: '#FF5A4A' },
  piMark: { width: 32, height: 32, borderRadius: 10, backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  piMarkText: { fontSize: 18, fontWeight: '800', color: '#C62F28' },
  piCardTitle: { fontSize: 14, fontWeight: '800', color: D3.ink, letterSpacing: 0.8, textTransform: 'uppercase' },
  piScore: { fontSize: 18, fontWeight: '800', color: D3.ink },
  piScoreLabel: { fontSize: 14, fontWeight: '600', color: '#C62F28' },
  piCardBody: { padding: 16 },

  bioText: { fontSize: 15, lineHeight: 25, color: D3.ink },

  piSection: { marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: '#FFF1EF', borderLeftWidth: 3, borderLeftColor: '#FF5A4A' },
  piHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  piHeaderText: { fontSize: 14, fontWeight: '800', color: '#C62F28', letterSpacing: 0.3 },
  piText: { fontSize: 14, lineHeight: 22, color: D3.ink, fontStyle: 'italic' },

  lifeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 12 },
  lifeCell: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, flexBasis: '46%', flexGrow: 1, minWidth: 130, padding: 10, backgroundColor: '#FAFAFB', borderRadius: 12, borderWidth: 1, borderColor: D3.hair },
  lifestyleIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: '#FFF0EE', alignItems: 'center', justifyContent: 'center' },
  lifestyleTitle: { fontSize: 15, fontWeight: '700', color: D3.ink, marginBottom: 2 },
  lifestyleSub: { fontSize: 14, lineHeight: 19, color: D3.ink2 },

  wantsRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 6, marginTop: 10 },
  wantsText: { flex: 1, fontSize: 15, fontWeight: '600', color: D3.ink },

  interestTag: { flexDirection: 'row', alignItems: 'center', minHeight: 32, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, backgroundColor: '#F5F6F8', borderWidth: 1, borderColor: D3.border },
  interestTagText: { fontSize: 14, fontWeight: '500', color: D3.ink },
  interestTagShared: { backgroundColor: '#FFF0EE', borderColor: '#FFD2CC' },
  interestTagTextShared: { color: D3.link, fontWeight: '700' },

  ownWordsCard: { marginTop: 14, padding: 14, backgroundColor: '#FFF6F5', borderRadius: 12, borderLeftWidth: 3, borderLeftColor: D3.coral },
  ownWordsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  ownWordsLabel: { fontSize: 14, fontWeight: '800', color: D3.link, letterSpacing: 0.4, textTransform: 'uppercase' },
  ownWordsText: { fontSize: 14, lineHeight: 21, color: D3.ink, fontStyle: 'italic' },
  ownWordsAttr: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  ownWordsAttrText: { fontSize: 14, color: D3.ink2 },

  aiBtnRow: { flexDirection: 'row', gap: 10, marginTop: 16 },
  btnAi: { flex: 1, minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 10, paddingHorizontal: 8, borderRadius: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: D3.border },
  btnPi: { backgroundColor: '#FFE9E6', borderColor: '#FF5A4A', borderRadius: 999 },
  btnAiText: { fontSize: 14, fontWeight: '700', color: D3.link },
  piMarkTiny: { fontSize: 15, fontWeight: '800', color: '#C62F28' },
  whyPanel: { marginTop: 12, padding: 14, borderRadius: 12, backgroundColor: '#FAFAFB', borderWidth: 1, borderColor: D3.hair },
  whyClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },

  safeRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 2 },
  safeRowText: { flex: 1, fontSize: 15, fontWeight: '600', color: D3.ink },
  safeDivider: { height: 1, backgroundColor: D3.hair },
});
