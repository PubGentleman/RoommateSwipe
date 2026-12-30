import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { PrivateImage } from '../../components/PrivateImage';
import { useAuth } from '../../contexts/AuthContext';
import { getReceivedInterestCards } from '../../services/discoverService';
import { supabase } from '../../lib/supabase';
import { withTimeout } from './_actions';
import { useEntitlements } from '../../hooks/useEntitlements';
import { displayNameOf, safeInitials } from '../../utils/displayName';
import { RenterGateArea } from '../../components/renterPaywall/RenterGate';
import { useRenterAccess } from '../../hooks/useRenterAccess';
import { RENTER_PAYWALL_ENABLED } from '../../constants/renterPaywall';
import { countLikedYou } from '../../utils/sidebarStats';
import { peekRenterWeekCache, rememberRenterWeek } from '../../services/sidebarService';
import { notifySidebarRefresh } from '../../utils/sidebarRefresh';

import { palette } from '../../constants/tokens';
type Like = {
  id: string;
  initials: string;
  photo?: string | null;
  name: string;
  meta: string;
  match: number;
  blurred: boolean;
  grad: [string, string];
  senderId?: string;
  isSuper?: boolean;
};

const PALETTE: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];
function gradFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initialsOf(name: string) {
  return safeInitials(name);
}

export default function WebWhoLikedMeScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const ent = (() => { try { return useEntitlements(); } catch { return null; } })();
  // See who liked you is an Elite extra (FINAL split). While the paid plans are ON the server hides names from non-Elite.
  const renterAccess = useRenterAccess();
  // CTO-69: while renter paid plans are off nobody is blurred.
  const canSeeAll = !RENTER_PAYWALL_ENABLED || !!ent?.isRenterElite || (renterAccess.access.gated && !renterAccess.eliteLocked('see_who_liked'));

  const [likes, setLikes] = useState<Like[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    setLoadError(null);
    try {
      const [data, matchRes] = await Promise.all([
        withTimeout(getReceivedInterestCards(user.id), 10000, 'likes'),
        supabase.from('matches').select('user_id_1, user_id_2').or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`).eq('status', 'matched'),
      ]);
      const matchedIds = new Set<string>();
      for (const m of (matchRes?.data || [])) {
        if (m.user_id_1 === user.id && m.user_id_2) matchedIds.add(String(m.user_id_2));
        else if (m.user_id_2 === user.id && m.user_id_1) matchedIds.add(String(m.user_id_1));
      }
      const rows = (data || []).filter((c: any) => !c.sender_id || !matchedIds.has(String(c.sender_id)));
      const mapped: Like[] = rows.map((c: any) => {
        const name = displayNameOf(c.sender, 'Someone');
        const age = c.sender?.age;
        const occ = c.sender?.occupation;
        const city = c.sender?.city;
        return {
          id: c.id,
          initials: initialsOf(name),
          photo: c.sender?.avatar_url || null,
          name: age ? `${name}, ${age}` : name,
          meta: [occ, city].filter(Boolean).join(' · ') || 'Roommate match',
          match: Math.round(c.compatibility_score || 0),
          blurred: false,
          grad: gradFor(c.sender_id || c.id),
          senderId: c.sender_id,
          isSuper: c.action === 'super_interest',
        };
      });
      setLikes(mapped);
      // Keep THIS WEEK "People who liked you" strictly in sync with this freshly fetched list.
      const prev = peekRenterWeekCache(user.id);
      const freshCount = countLikedYou(rows);
      if (prev && prev.likedYou !== freshCount) {
        rememberRenterWeek(user.id, { ...prev, likedYou: freshCount });
        notifySidebarRefresh();
      }
    } catch (e: any) {
      setLoadError(e?.message || 'Could not load likes right now.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const display = useMemo(() => {
    if (canSeeAll) return likes;
    // Show first 2 unblurred, rest blurred as upgrade prompt
    return likes.map((l, i) => i < 2 ? l : { ...l, blurred: true, name: '???', meta: 'Upgrade to see', initials: '??' });
  }, [likes, canSeeAll]);

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <RenterGateArea reason="see_who_liked" mode="blur">
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 1080, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Feather name="heart" size={22} color={C.primary} />
          <H2 style={{ marginVertical: 0 }}>Who liked you</H2>
        </View>
        <Sub>{loading ? 'Loading…' : loadError ? loadError : `${likes.length} ${likes.length === 1 ? 'person' : 'people'} liked your profile`}</Sub>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : likes.length === 0 ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <Feather name="heart" size={28} color={C.ink4} />
            <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: C.ink2 }}>No likes yet</Text>
            <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 360 }}>
              Polish your profile and start swiping — you'll show up to more people.
            </Sub>
            <Pressable onPress={() => { try { nav.navigate('WebRoommates' as any); } catch { /* no-op */ } }} style={[s.cta, { marginTop: 16 }]}>
              <Feather name="search" size={14} color="#111111" />
              <Text style={s.ctaText}>Discover roommates</Text>
            </Pressable>
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginTop: 20 }}>
            {display.map((l) => (
              <Pressable
                key={l.id}
                style={s.card}
                accessibilityRole="button"
                accessibilityLabel={`View profile for ${l.name}`}
                onPress={() => {
                  if (!l.blurred && l.senderId) {
                    try { nav.navigate('WebRoommateDetail' as any, { userId: l.senderId }); } catch { /* no-op */ }
                  }
                }}
              >
                <View style={[s.cover, l.blurred ? ({ filter: 'blur(12px)' } as any) : null]}>
                  {!l.blurred && l.photo ? (
                    <PrivateImage source={{ uri: l.photo }} style={{ width: '100%', height: '100%' }} contentFit="cover" />
                  ) : (
                    <Avatar initials={l.initials} size={80} gradient={l.grad} />
                  )}
                </View>
                <View style={{ padding: 12 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }} numberOfLines={1}>{l.name}</Text>
                    {l.match > 0 ? <Badge variant="success">{l.match}%</Badge> : null}
                  </View>
                  <HostRenterGender renterId={l.senderId} />
                  {l.isSuper ? (
                    <View style={{ alignSelf: 'flex-start', marginTop: 4 }}>
                      <Badge variant="info">Super message</Badge>
                    </View>
                  ) : null}
                  <Text style={{ fontSize: 14, color: C.ink3, marginTop: 2 }} numberOfLines={1}>{l.meta}</Text>
                  {l.blurred ? (
                    <Button label="Unlock with Elite" onPress={() => { try { nav.navigate('WebPlans' as any); } catch { /* no-op */ } }} style={{ marginTop: 8 }} />
                  ) : (
                    <Button
                      label="View profile"
                      variant="outline"
                      onPress={() => { if (l.senderId) try { nav.navigate('WebRoommateDetail' as any, { userId: l.senderId }); } catch { /* no-op */ } }}
                      style={{ marginTop: 8 }}
                    />
                  )}
                </View>
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>
          </RenterGateArea>
    </WebPage>
  );
}

const s = StyleSheet.create({
  card: { width: 220, backgroundColor: C.bg, borderRadius: R.md, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  cover: { aspectRatio: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg2 },
  cta: { minHeight: 44, flexDirection: 'row', gap: 6, alignItems: 'center', paddingHorizontal: 14, paddingVertical: 9, borderRadius: 10, backgroundColor: C.primary },
  ctaText: { color: '#111111', fontSize: 14, fontWeight: '700' },
});
