import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, StyleSheet, Pressable, Platform, useWindowDimensions } from 'react-native';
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
import { sendSuperInterest } from '../../services/superInterestService';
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

import { palette } from '../../constants/tokens';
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

function matchLabel(score: number): string {
  if (score >= 90) return 'Perfect';
  if (score >= 80) return 'Great';
  if (score >= 65) return 'Good';
  if (score >= 50) return 'Match';
  return 'Low';
}

const GRADIENTS: Array<[string, string]> = [
  ['#667eea', '#764ba2'],
  [palette.coral, '#ff5252'],
  ['#4ECDC4', '#44A08D'],
  ['#f59e0b', '#ef4444'],
  [palette.amber, '#667eea'],
];

export default function WebRoommateDetailScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { user: me } = useAuth();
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
  const onSuper = async () => {
    if (!me || !userId || busy) return;
    setBusy(true);
    try {
      // The % shown in the badge (only rendered when breakdown exists), stored on the Super Interest card (draft 136).
      const r = await sendSuperInterest(me.id, userId, breakdown ? breakdown.overallScore : null);
      setSentAction('super_interest');
      notify(r.spentFrom === 'already_sent' ? 'You already sent this person a Super Interest.' : 'Super interest sent!');
    }
    catch (e: any) { notify(e?.message || 'Could not send Super Interest.'); }
    finally { setBusy(false); }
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

  if (loading) {
    return <WebPage><View style={s.centered}><ActivityIndicator color={C.primary} /></View></WebPage>;
  }
  if (!target?.user) {
    return (
      <WebPage>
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

  /* ===== Left column: photo, thumbs, actions ===== */
  const photoColumn = (
    <View style={isTwoCol ? { width: 400, position: ('sticky' as any), top: 96 } : undefined}>
      <Pressable
        onPress={() => {
          try { if (navigation.canGoBack()) navigation.goBack(); else navigation.navigate('WebRoommates' as any); }
          catch { try { navigation.navigate('WebRoommates' as any); } catch { /* no-op */ } }
        }}
        style={s.backLink}
        accessibilityRole="button"
        accessibilityLabel="Back to Roommates"
      >
        <Feather name="arrow-left" size={16} color={C.ink2} />
        <Text style={s.backLinkText}>Back to Roommates</Text>
      </Pressable>

      <View style={s.photoCard}>
        {photos[activePhoto] ? (
          <Image source={{ uri: photos[activePhoto] }} style={s.photoImg} resizeMode="cover" />
        ) : (
          <View style={[s.photoImg, gradientStyle(GRADIENTS[activePhoto % GRADIENTS.length]), { alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={{ color: 'rgba(255,255,255,0.35)', fontSize: 100, fontWeight: '700' }}>{initials[0]}</Text>
          </View>
        )}
        <View style={s.photoGradient} pointerEvents="none">
          {photos.length > 1 ? (
            <View style={s.dots}>
              {photos.slice(0, 5).map((_, i) => (
                <View key={i} style={[s.dot, i === activePhoto && s.dotActive]} />
              ))}
            </View>
          ) : null}
          {breakdown ? (
            <View style={[s.matchBadge, { backgroundColor: matchColor }]}>
              <Feather name="heart" size={12} color="#fff" />
              <Text style={s.matchBadgeText}>{score}% {matchLabel(score)}</Text>
            </View>
          ) : null}
          <Text style={s.heroName}>{nameWithAge(displayNameOf(user, '') || firstName, renterAgeForViewer(me as any, user ? { ...user, id: user.id ?? userId } : null))}</Text>
          {whatIDoLine(user) ? <Text style={s.heroOccupation}>What I do: {whatIDoLine(user)}</Text> : null}
          {genderDisplayLabel(user?.gender) ? <Text style={s.heroOccupation} testID="detail-gender">{genderDisplayLabel(user?.gender)}</Text> : null}
        </View>
      </View>

      {photos.length > 1 ? (
        <View style={s.thumbs}>
          {photos.slice(0, 5).map((p, i) => (
            <Pressable key={`${p}-${i}`} onPress={() => setActivePhoto(i)} style={[s.thumb, i === activePhoto && s.thumbActive]}>
              <Image source={{ uri: p }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
            </Pressable>
          ))}
        </View>
      ) : null}

      <View style={s.actionRow}>
        <Pressable onPress={onPass} disabled={busy} style={s.actionCircle} accessibilityLabel="Pass">
          <Feather name="x" size={20} color={C.ink2} />
        </Pressable>
        <Pressable
          onPress={onLike}
          disabled={busy || sentAction === 'like' || sentAction === 'super_interest' || sentAction === 'matched'}
          style={[s.btnInterested, (sentAction === 'like' || sentAction === 'super_interest' || sentAction === 'matched') && { opacity: 0.72 }]}
          accessibilityLabel={sentAction === 'matched' ? 'Matched' : sentAction === 'like' || sentAction === 'super_interest' ? 'Interest sent' : "I'm Interested"}
        >
          <Feather name={sentAction === 'none' ? 'heart' : 'check'} size={18} color="#fff" />
          <Text style={s.btnInterestedText}>
            {sentAction === 'matched' ? 'Matched' : sentAction === 'like' || sentAction === 'super_interest' ? 'Interest sent' : "I'm Interested"}
          </Text>
        </Pressable>
        <Pressable onPress={onMessage} style={s.actionCircle} accessibilityLabel="Message">
          <Feather name="message-circle" size={20} color={C.ink2} />
        </Pressable>
      </View>

      <Pressable
        onPress={onSuper}
        disabled={busy || sentAction === 'super_interest' || sentAction === 'matched'}
        style={[s.superBtn, (sentAction === 'super_interest' || sentAction === 'matched') && { opacity: 0.7 }]}
        accessibilityRole="button"
        accessibilityLabel={sentAction === 'super_interest' ? 'Super Interest sent' : 'Send Super Interest'}
      >
        <Feather name={sentAction === 'super_interest' ? 'check' : 'star'} size={14} color="#3B82F6" />
        <Text style={s.superBtnText}>{sentAction === 'super_interest' ? 'Super Interest sent' : 'Send Super Interest'}</Text>
      </Pressable>

      {userId && me?.id && me.id !== userId && (me as any)?.role === 'renter' && (target?.user as any)?.role !== 'host' ? (
        <View style={{ marginTop: 12 }}>
          <WebGroupAddActions viewerId={me.id} otherUserId={userId} otherName={displayNameOf(target?.user) || 'them'} testIDPrefix="profile-group" />
        </View>
      ) : null}


      {userId && me?.id && me.id !== userId ? (
        <Pressable
          onPress={() => setSafetyOpen(true)}
          style={s.superBtn}
          accessibilityRole="button"
          accessibilityLabel={`Report or block ${firstName}`}
          testID="roommate-report-block"
        >
          <Feather name="flag" size={14} color={C.ink2} />
          <Text style={[s.superBtnText, { color: C.ink2 }]}>Report or block</Text>
        </Pressable>
      ) : null}
      {userId && me?.id && me.id !== userId ? (
        <Pressable onPress={() => { try { navigation.navigate('WebWriteTestimonial' as any, { userId }); } catch { /* no-op */ } }} style={s.superBtn}>
          <Feather name="edit-3" size={14} color={C.ink2} />
          <Text style={[s.superBtnText, { color: C.ink2 }]}>Write a testimonial</Text>
        </Pressable>
      ) : null}
    </View>
  );

  /* ===== Right column: details ===== */
  const detailColumn = (
    <View style={{ flex: 1, minWidth: 0 }}>
      {/* Stat strip */}
      <View style={s.statStrip}>
        <StatItem icon="dollar-sign" val={budgetText} lbl="Budget" />
        <StatItem icon="map-pin" val={locationText} lbl="Location" border />
        <StatItem icon="calendar" val={String(moveIn)} lbl="Move-in" border />
        <StatItem icon="home" val={String(rooms)} lbl="Rooms" border />
      </View>

      {/* Match Insights */}
      {breakdown ? (
        <>
          <Text style={s.sectionLabel}>Match Insights</Text>
          <Card>
            {(insights.strengths.length > 0 || insights.concerns.length > 0) ? (
              <View style={s.chipsWrap}>
                {insights.strengths.slice(0, 3).map((c) => (
                  <View key={`s-${c.key}`} style={[s.insightChip, { backgroundColor: 'rgba(46,204,113,0.1)' }]}>
                    <Feather name="check-circle" size={11} color={GREEN} />
                    <Text style={[s.insightChipText, { color: GREEN }]}>{c.label}</Text>
                  </View>
                ))}
                {insights.concerns.slice(0, 2).map((c) => (
                  <View key={`c-${c.key}`} style={[s.insightChip, { backgroundColor: 'rgba(245,158,11,0.1)' }]}>
                    <Feather name="alert-circle" size={11} color={AMBER} />
                    <Text style={[s.insightChipText, { color: AMBER }]}>{c.label} mismatch</Text>
                  </View>
                ))}
              </View>
            ) : null}
            <View style={{ gap: 8 }}>
              {visibleBars.map((cat) => (
                <View key={cat.key} style={s.compatRow}>
                  <Text style={s.compatLabel}>{cat.label}</Text>
                  <View style={s.barTrack}>
                    <View style={[s.barFill, { width: `${cat.score}%` as any, backgroundColor: STATUS_COLOR[cat.status] }]} />
                  </View>
                  <Text style={s.compatPct}>{cat.score}%</Text>
                </View>
              ))}
            </View>
            {!isPremium && (breakdown.categories.length > 4) ? (
              <Pressable onPress={() => (renterAccess.gated ? requestRenterPaywall('compatibility_breakdown') : navigation.navigate('WebPlans' as any))}>
                <Text style={{ color: C.primary, fontWeight: '700', fontSize: 13, marginTop: 12 }}>
                  Upgrade to see all {breakdown.categories.length} factors →
                </Text>
              </Pressable>
            ) : null}
          </Card>
        </>
      ) : null}

      {/* About */}
      <Text style={s.sectionLabel}>About</Text>
      <Card>
        {(user?.bio || profile?.about_me || profile?.bio) ? (
          <Text style={s.bioText}>{user?.bio || profile?.about_me || profile?.bio}</Text>
        ) : (
          <Text style={[s.bioText, { color: C.ink3, fontStyle: 'italic' }]}>
            {(firstName || 'This roommate') + " hasn't added a bio yet."}
          </Text>
        )}
      </Card>

      {/* In Their Own Words */}
      {profileNote ? (
        <View style={s.ownWordsCard}>
          <View style={s.ownWordsHeader}>
            <Feather name="edit-3" size={11} color={C.primary} />
            <Text style={s.ownWordsLabel}>In their own words</Text>
          </View>
          <Text style={s.ownWordsText}>"{profileNote}"</Text>
          <View style={s.ownWordsAttr}>
            <Feather name="eye" size={10} color={C.ink4} />
            <Text style={s.ownWordsAttrText}>Written by {firstName}</Text>
          </View>
        </View>
      ) : null}

      {/* Pi Looking For */}
      {piText ? (
        <View style={s.piSection}>
          <View style={s.piHeader}>
            <Feather name="cpu" size={12} color={AMBER_PI} />
            <Text style={s.piHeaderText}>π Looking for…</Text>
          </View>
          <Text style={s.piText}>"{piText}"</Text>
        </View>
      ) : null}

      {/* Lifestyle */}
      {lifestyleRows.length > 0 ? (
        <>
          <Text style={s.sectionLabel}>Lifestyle</Text>
          <View style={{ gap: 8 }}>
            {lifestyleRows.map((row, i) => (
              <View key={i} style={s.lifestyleRow}>
                <View style={s.lifestyleIcon}>
                  <Feather name={row.icon} size={15} color={C.primary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.lifestyleTitle}>{row.title}</Text>
                  <Text style={s.lifestyleSub}>{row.sub}</Text>
                </View>
              </View>
            ))}
          </View>
        </>
      ) : null}

      {/* Interests */}
      {interests.length > 0 ? (
        <>
          <Text style={s.sectionLabel}>Interests</Text>
          <View style={s.chipsWrap}>
            {interests.map((t: string) => {
              const shared = myInterests.includes(t);
              return (
                <View key={t} style={[s.interestTag, shared && s.interestTagShared]}>
                  {shared ? <Feather name="heart" size={10} color={C.primary} style={{ marginRight: 4 }} /> : null}
                  <Text style={[s.interestTagText, shared && s.interestTagTextShared]}>{t}</Text>
                </View>
              );
            })}
          </View>
        </>
      ) : null}

      {/* AI buttons */}
      <View style={s.aiBtnRow}>
        <Pressable
          style={s.btnAi}
          accessibilityRole="button"
          accessibilityLabel="Why this match?"
          testID="roommate-why-match"
          onPress={() => setWhyOpen((v) => !v)}
        >
          <Feather name="zap" size={14} color={C.primary} />
          <Text style={s.btnAiText}>Why this match?</Text>
        </Pressable>
        <Pressable
          style={s.btnAi}
          accessibilityRole="button"
          accessibilityLabel={`Ask AI about ${firstName}`}
          testID="roommate-ask-ai"
          onPress={() => {
            const prompt = `Tell me about my compatibility with ${displayNameOf(user, firstName)} as a potential roommate and what questions I should ask them.`;
            try { navigation.navigate('WebAIAssistant' as any, { initialPrompt: prompt, aboutUserId: userId }); }
            catch { notify('Could not open Pi assistant.'); }
          }}
        >
          <Feather name="cpu" size={14} color={C.primary} />
          <Text style={s.btnAiText} numberOfLines={1}>Ask AI about {firstName}</Text>
        </Pressable>
      </View>
      {whyOpen ? (
        <View testID="roommate-why-panel" style={{ marginTop: 12 }}>
        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <Text style={{ fontSize: 15, fontWeight: '800', color: C.ink }}>Why this match</Text>
            <Pressable onPress={() => setWhyOpen(false)} accessibilityRole="button" accessibilityLabel="Close match breakdown">
              <Feather name="x" size={16} color={C.ink3} />
            </Pressable>
          </View>
          {breakdown && breakdownCategories.length > 0 ? (
            <View style={{ gap: 8 }}>
              <Text style={{ fontSize: 13, color: C.ink2 }}>
                Overall compatibility: <Text style={{ fontWeight: '800', color: matchColor }}>{score}% ({matchLabel(score)})</Text>
              </Text>
              {breakdownCategories.map((cat, idx) => (
                <View key={`${cat.label || idx}`} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                  <Text style={{ fontSize: 13, color: C.ink, flex: 1 }}>{cat.label}</Text>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: STATUS_COLOR[cat.status] || C.ink2 }}>{Math.round(cat.score)}%</Text>
                </View>
              ))}
            </View>
          ) : (
            <Text style={{ fontSize: 13, color: C.ink3 }}>Add more lifestyle details in your profile to see a full compatibility breakdown with {firstName}.</Text>
          )}
        </Card>
        </View>
      ) : null}
    </View>
  );

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, paddingBottom: 80, maxWidth: 1000, width: '100%', alignSelf: 'center' }}>
        <View style={isTwoCol ? s.layoutTwo : s.layoutOne}>
          {photoColumn}
          {detailColumn}
        </View>
      </ScrollView>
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
</WebPage>
  );
}

function StatItem({ icon, val, lbl, border }: { icon: any; val: string; lbl: string; border?: boolean }) {
  return (
    <View style={[s.statItem, border ? { borderLeftWidth: 1, borderLeftColor: C.lineLight } : null]}>
      <Feather name={icon} size={16} color={C.primary} style={{ marginBottom: 6 }} />
      <Text style={s.statVal} numberOfLines={2}>{val}</Text>
      <Text style={s.statLbl}>{lbl}</Text>
    </View>
  );
}

function gradientStyle(g: [string, string]): any {
  if (Platform.OS === 'web') return { backgroundImage: `linear-gradient(135deg, ${g[0]} 0%, ${g[1]} 100%)` } as any;
  return { backgroundColor: g[0] };
}

const s = StyleSheet.create({
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 64 },
  layoutTwo: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  layoutOne: { flexDirection: 'column', gap: 24, maxWidth: 560, width: '100%', alignSelf: 'center' },

  backLink: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  backLinkText: { color: C.ink2, fontSize: 14, fontWeight: '500' },

  photoCard: { borderRadius: 20, overflow: 'hidden', position: 'relative', aspectRatio: 3 / 4, backgroundColor: '#ddd' },
  photoImg: { width: '100%', height: '100%' },
  photoGradient: {
    position: 'absolute', bottom: 0, left: 0, right: 0,
    paddingTop: 80, paddingHorizontal: 20, paddingBottom: 20,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.4) 50%, transparent 100%)' } as any)
      : { backgroundColor: 'rgba(0,0,0,0.5)' }),
  },
  dots: { flexDirection: 'row', gap: 6, justifyContent: 'center', marginBottom: 14 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotActive: { backgroundColor: '#fff' },
  matchBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 5, borderRadius: 100, marginBottom: 10 },
  matchBadgeText: { fontSize: 13, fontWeight: '700', color: '#fff' },
  heroName: { fontSize: 28, fontWeight: '700', color: '#fff', marginBottom: 4 },
  heroOccupation: { fontSize: 14, color: 'rgba(255,255,255,0.65)' },

  thumbs: { flexDirection: 'row', gap: 8, marginTop: 12 },
  thumb: { width: 64, height: 64, borderRadius: 10, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent', opacity: 0.6 },
  thumbActive: { borderColor: C.primary, opacity: 1 },

  actionRow: { flexDirection: 'row', gap: 10, marginTop: 16, alignItems: 'center' },
  actionCircle: { width: 50, height: 50, borderRadius: 25, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight, alignItems: 'center', justifyContent: 'center' },
  btnInterested: {
    flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 14, borderRadius: 14,
    ...(Platform.OS === 'web'
      ? ({ backgroundImage: 'linear-gradient(135deg, palette.coral, #ff5252)' } as any)
      : { backgroundColor: palette.coral }),
  },
  btnInterestedText: { fontSize: 16, fontWeight: '700', color: '#fff' },
  superBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: 'rgba(59,130,246,0.08)', borderWidth: 1, borderColor: 'rgba(59,130,246,0.2)' },
  superBtnText: { color: '#3B82F6', fontWeight: '600', fontSize: 13 },

  statStrip: { flexDirection: 'row', backgroundColor: C.bg, borderRadius: 16, borderWidth: 1, borderColor: C.lineLight, marginBottom: 8 },
  statItem: { flex: 1, alignItems: 'center', paddingVertical: 16, paddingHorizontal: 10 },
  statVal: { fontSize: 13, fontWeight: '700', color: C.ink, marginBottom: 2, textAlign: 'center' },
  statLbl: { fontSize: 10, fontWeight: '600', color: C.ink3, letterSpacing: 0.5, textTransform: 'uppercase' },

  sectionLabel: { fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 1, textTransform: 'uppercase', marginTop: 24, marginBottom: 10 },

  chipsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 14 },
  insightChip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12 },
  insightChipText: { fontSize: 12, fontWeight: '600' },

  compatRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  compatLabel: { fontSize: 12, fontWeight: '600', color: C.ink3, width: 65 },
  barTrack: { flex: 1, height: 6, borderRadius: 3, backgroundColor: C.bg2, overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: 3 },
  compatPct: { fontSize: 12, fontWeight: '600', color: C.ink2, width: 36, textAlign: 'right' },

  bioText: { fontSize: 15, lineHeight: 25, color: C.ink },

  piSection: { marginTop: 16, padding: 16, borderRadius: 14, backgroundColor: 'rgba(255,176,0,0.05)', borderLeftWidth: 3, borderLeftColor: AMBER_PI },
  piHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  piHeaderText: { fontSize: 11, fontWeight: '700', color: AMBER_PI, letterSpacing: 0.5 },
  piText: { fontSize: 14, lineHeight: 22, color: C.ink2, fontStyle: 'italic' },

  lifestyleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, backgroundColor: C.bg, borderRadius: 14, borderWidth: 1, borderColor: C.lineLight },
  lifestyleIcon: { width: 34, height: 34, borderRadius: 10, backgroundColor: 'rgba(255,107,91,0.08)', alignItems: 'center', justifyContent: 'center' },
  lifestyleTitle: { fontSize: 15, fontWeight: '600', color: C.ink, marginBottom: 2 },
  lifestyleSub: { fontSize: 12, color: C.ink3 },

  interestTag: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 12, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.lineLight },
  interestTagText: { fontSize: 12, fontWeight: '500', color: C.ink },
  interestTagShared: { backgroundColor: 'rgba(255,107,91,0.12)', borderColor: 'rgba(255,107,91,0.25)' },
  interestTagTextShared: { color: C.primary, fontWeight: '700' },

  ownWordsCard: { marginTop: 12, padding: 14, backgroundColor: 'rgba(255,107,91,0.04)', borderRadius: 14, borderLeftWidth: 3, borderLeftColor: palette.coral },
  ownWordsHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  ownWordsLabel: { fontSize: 11, fontWeight: '700', color: C.primary, letterSpacing: 0.5, textTransform: 'uppercase' },
  ownWordsText: { fontSize: 14, lineHeight: 21, color: C.ink2, fontStyle: 'italic' },
  ownWordsAttr: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 8 },
  ownWordsAttrText: { fontSize: 10, color: C.ink4 },

  aiBtnRow: { flexDirection: 'row', gap: 10, marginTop: 24, marginBottom: 32 },
  btnAi: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 12, borderRadius: 12, backgroundColor: 'rgba(255,107,91,0.08)', borderWidth: 1, borderColor: 'rgba(255,107,91,0.18)' },
  btnAiText: { fontSize: 13, fontWeight: '600', color: C.primary },
});
