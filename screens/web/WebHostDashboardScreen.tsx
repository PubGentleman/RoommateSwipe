import { WAVE2_D3 } from '../../theme/wave2D3';
import { fetchHostListingContacts, contactsWithoutCard } from '../../services/hostListingContacts';
import { firstNameOf } from '../../utils/displayName';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { isListingBoostActive } from '../../supabase/functions/_shared/boosts.ts';
import { View, Text, Pressable, StyleSheet, useWindowDimensions, Platform, ActivityIndicator } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { HostShell, Card, Btn, Badge, StatBox, H1, H4, Sub, Small, H } from './host/_shell';
import { getMyListings, countActiveFromListingRows } from '../../services/listingService';
import { withTimeout } from '../../utils/asyncHelpers';
import { applyActiveListingsToSidebarCache } from '../../services/sidebarService';
import { notifySidebarActiveListings } from '../../utils/sidebarRefresh';
import HostPlanUsageCard from '../../components/HostPlanUsageCard';
import { supabase } from '../../lib/supabase';
import { getFeedEvents, FeedEvent } from '../../services/activityFeedService';
import { getHostReviewSummaryResult } from '../../services/reviewService';
import { getHostChecklist, type HostChecklistStatus } from '../../utils/hostOnboardingChecklist';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { countListingInquiries } from '../../utils/hostInbox';

import { palette } from '../../constants/tokens';
interface ListingRow {
  id: string;
  title: string;
  rent: number;
  photos: string[];
  /** Raw DB value (null is treated as active, same as My Listings). */
  is_active: boolean | null;
  is_paused: boolean;
  is_rented: boolean;
  is_archived: boolean;
  is_draft: boolean;
  rented_date: string | null;
  /** Live boost from the real columns (boost_active AND boost_expires_at > now). */
  is_boosted: boolean;
  views: number;
  inquiries: number;
}

const CHECKLIST_DISMISS_KEY = (uid: string) => `host_checklist_web_dismissed_${uid}`;

const FALLBACK_GRADIENTS: Array<[string, string]> = [['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB'], ['#E4E6EB', '#E4E6EB']];

function statusFor(l: ListingRow): { label: string; variant: 'success' | 'warning' | 'neutral' | 'info' } {
  // Same precedence as My Listings getStatus / countActiveFromListingRows.
  if (l.is_archived) return { label: 'Archived', variant: 'neutral' };
  if (l.is_draft || (l.is_active === false && !l.is_paused && !l.is_rented)) return { label: 'Draft', variant: 'info' };
  if (l.is_rented || l.rented_date) return { label: 'Rented', variant: 'neutral' };
  if (l.is_paused) return { label: 'Paused', variant: 'warning' };
  if (l.is_active === false) return { label: 'Paused', variant: 'warning' };
  return { label: 'Active', variant: 'success' };
}

function timeAgo(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function feedIcon(type: string): keyof typeof Feather.glyphMap {
  if (type.includes('inquiry') || type.includes('message')) return 'mail';
  if (type.includes('view')) return 'eye';
  if (type.includes('match')) return 'heart';
  if (type.includes('group')) return 'users';
  if (type.includes('review') || type.includes('rating')) return 'star';
  if (type.includes('boost')) return 'zap';
  if (type.includes('price')) return 'tag';
  return 'bell';
}

export default function WebHostDashboardScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { width } = useWindowDimensions();
  const showRail = width >= 1180;
  const first = firstNameOf((user as any)?.firstName || user?.name, 'there');
  const go = (k: string, params?: any) => { try { navigation.navigate(k as any, params); } catch { /* no-op */ } };

  const [loading, setLoading] = useState(true);
  const [listings, setListings] = useState<ListingRow[]>([]);
  const [activity, setActivity] = useState<FeedEvent[]>([]);
  const [inquiryActivity, setInquiryActivity] = useState<any[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [reviewSummary, setReviewSummary] = useState<{ averageRating: number | null; reviewCount: number } | null>(null);
  // Active listings KPI uses the same predicate as the sidebar / My Listings (countActiveFromListingRows).
  const [activeListingCount, setActiveListingCount] = useState(0);
  const [checklist, setChecklist] = useState<HostChecklistStatus | null>(null);
  const [checklistDismissed, setChecklistDismissed] = useState(false);
  const reqIdRef = useRef(0);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);

    // Recommended DB indexes (do not apply here):
    //   host_reviews(host_id, created_at desc), listings(host_id, created_at desc),
    //   interest_cards(listing_id), matches(listing_id)
    // Resolves null on failure/timeout so callers can keep the previously loaded values instead of showing zeros.
    const safe = <T,>(label: string, p: PromiseLike<T>, ms = 8000): Promise<T | null> =>
      withTimeout(Promise.resolve(p), ms, label).catch((err) => {
        console.warn(`[WebHostDashboard] ${label} failed`, err?.message || err);
        return null;
      });

    // Fire independent reads immediately instead of waiting behind getMyListings (fixes >18s Reviews waterfall).
    const listingsPromise = withTimeout(getMyListings(user.id), 12000, 'getMyListings');
    const contactsPromise = safe('fetchHostListingContacts', fetchHostListingContacts(user.id));
    const feedPromise = safe('getFeedEvents', getFeedEvents(user.id, 6));
    const reviewsPromise = safe('getHostReviewSummary', getHostReviewSummaryResult(user.id), 6000);
    const dismissedPromise = AsyncStorage.getItem(CHECKLIST_DISMISS_KEY(user.id)).catch(() => null);

    // Update Reviews card the moment its query finishes (never waits for listings/feed/checklist).
    reviewsPromise
      .then((res) => {
        if (myReq !== reqIdRef.current) return;
        // Failed/timed-out refresh: keep the previous summary rather than overwriting it with zeros.
        if (!res || res.error) {
          setReviewSummary((prev) => { if (prev) return prev; return { averageRating: null, reviewCount: 0 }; });
          return;
        }
        setReviewSummary({ averageRating: res.summary.averageRating, reviewCount: res.summary.reviewCount });
      })
      .catch(() => {
        if (myReq === reqIdRef.current) setReviewSummary((prev) => { if (prev) return prev; return { averageRating: null, reviewCount: 0 }; });
      });
    // Update Activity feed independently too.
    feedPromise.then((feed) => {
      if (myReq !== reqIdRef.current || feed == null) return; // keep prior activity on failure
      setActivity(feed || []);
    });

    try {
      const rows = await listingsPromise;
      if (myReq !== reqIdRef.current) return;

      const baseMapped: ListingRow[] = (rows || []).map((r: any) => ({
        id: r.id,
        title: r.title || 'Untitled listing',
        rent: r.rent || 0,
        photos: r.photos || [],
        is_active: r.is_active ?? null,
        is_paused: r.is_paused ?? false,
        is_rented: r.is_rented ?? false,
        is_archived: r.is_archived === true,
        is_draft: r.is_draft === true,
        rented_date: r.rented_date ?? null,
        is_boosted: isListingBoostActive(r),
        views: 0,
        inquiries: 0,
      }));
      // Keep previously loaded views/inquiries while the secondary metrics refresh.
      setListings((prev) => {
        const prevById = new Map(prev.map((l) => [l.id, l]));
        return baseMapped.map((l) => {
          const old = prevById.get(l.id);
          return old ? { ...l, views: old.views, inquiries: old.inquiries } : l;
        });
      });
      setLoading(false);

      const liveActive = countActiveFromListingRows(rows || []);
      setActiveListingCount(liveActive);
      applyActiveListingsToSidebarCache(user.id, liveActive);
      notifySidebarActiveListings(user.id, liveActive);

      // Start checklist calculation as soon as listings + dismissed flag are ready.
      dismissedPromise.then(async (dismissed) => {
        if (myReq !== reqIdRef.current) return;
        try {
          if (dismissed === 'true') {
            setChecklistDismissed(true);
            setChecklist(null);
          } else {
            const checklistInput = baseMapped.map((l) => ({
              photos: l.photos,
              price: l.rent,
              featured: l.is_boosted,
              listingBoost: undefined,
            })) as any;
            const status = await getHostChecklist(user as any, checklistInput);
            if (myReq === reqIdRef.current) {
              setChecklist(status);
              setChecklistDismissed(status.dismissed);
            }
          }
        } catch (e: any) {
          console.warn('[WebHostDashboard] checklist load failed', e?.message || e);
          if (myReq === reqIdRef.current) setChecklist(null);
        }
      });

      const ids = (rows || []).map((r: any) => r.id).filter(Boolean);
      if (ids.length === 0) {
        setInquiryActivity([]);
        return;
      }

      // Same sources as /WebMyListings: unique viewers from listing_view_stats, inquiries = distinct renters
      // with an interest card or a "Contact host" thread. listing_events is not written by those flows.
      const [statsRes, cardsRes, matchesRes, contactsRaw] = await Promise.all([
        safe<{ data: any[] | null; error?: any }>('listing_view_stats', supabase.from('listing_view_stats').select('listing_id, unique_viewers').in('listing_id', ids)),
        safe<{ data: any[] | null; error?: any }>('interest_cards', supabase.from('interest_cards').select('listing_id, sender_id, created_at, personal_note, listing_title').in('listing_id', ids)),
        safe<{ data: any[] | null; error?: any }>('matches', supabase.from('matches').select('listing_id, user_id_1, user_id_2').in('listing_id', ids).or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`)),
        contactsPromise,
      ]);
      if (myReq !== reqIdRef.current) return;

      // Supabase returns query errors in `error` instead of throwing; treat those as failures too.
      const statsOk = !!statsRes && !(statsRes as any).error;
      const inquiriesOk = !!cardsRes && !(cardsRes as any).error && !!matchesRes && !(matchesRes as any).error && contactsRaw != null;

      const viewsById: Record<string, number> = {};
      for (const r of (statsRes as any)?.data || []) {
        if (r.listing_id) viewsById[r.listing_id] = r.unique_viewers || 0;
      }
      const cardsData = (cardsRes as any)?.data || [];
      const matchesData = (matchesRes as any)?.data || [];
      const inquiriesById = countListingInquiries(user.id, cardsData, matchesData);
      const cardInquiries = cardsData.filter((c: any) => c.listing_id);
      const contacts = contactsWithoutCard(contactsRaw || [], cardsData);
      const recentInquiries = [
        ...cardInquiries,
        ...contacts.map((c) => ({ listing_id: c.listingId, sender_id: c.renterId, created_at: c.createdAt, listing_title: c.listingTitle, personal_note: 'Contacted you about this listing.' })),
      ]
        .sort((a: any, b: any) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
        .slice(0, 6);

      setListings((prev) => prev.map((l) => ({
        ...l,
        views: statsOk ? (viewsById[l.id] || 0) : l.views,
        inquiries: inquiriesOk ? (inquiriesById[l.id] || 0) : l.inquiries,
      })));
      if (inquiriesOk) setInquiryActivity(recentInquiries);
    } catch (e: any) {
      console.warn('[WebHostDashboard] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load dashboard');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  // Account switch / sign-out: drop the previous account's dashboard data immediately.
  const prevUserIdRef = useRef<string | undefined>(user?.id);
  useEffect(() => {
    if (prevUserIdRef.current === user?.id) return;
    prevUserIdRef.current = user?.id;
    reqIdRef.current++;
    setListings([]);
    setActivity([]);
    setInquiryActivity([]);
    setReviewSummary(null);
    setActiveListingCount(0);
    setChecklist(null);
    setError(null);
    setLoading(!!user?.id);
    if (user?.id) load();
  }, [user?.id, load]);

  useEffect(() => {
    if (!user?.id) return;
    // Debounce bursts of listing changes into a single reload.
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const channel = supabase
      .channel(`host-dashboard-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings', filter: `host_id=eq.${user.id}` }, () => {
        if (debounceTimer) clearTimeout(debounceTimer);
        debounceTimer = setTimeout(() => { debounceTimer = null; load(); }, 400);
      })
      .subscribe();
    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      supabase.removeChannel(channel);
    };
  }, [user?.id, load]);

  const activeCount = activeListingCount;
  const totalViews = listings.reduce((s, l) => s + l.views, 0);
  const totalInquiries = listings.reduce((s, l) => s + l.inquiries, 0);
  const monthlyRevenue = listings.filter((l) => l.is_rented).reduce((s, l) => s + l.rent, 0);

  return (
    <HostShell bg={WAVE2_D3.canvas} activeKey="WebHostDashboard">
      <View style={s.headerRow}>
        <View>
          <H1>Dashboard</H1>
          <Sub style={{ marginTop: 6 }}>Welcome back, {first}</Sub>
        </View>
        <Pressable style={s.iconBtn} onPress={() => go('WebNotifications')}>
          <Feather name="bell" size={18} color={H.ink} />
        </Pressable>
      </View>

      {/* Plan usage (Dec 14 2026): same card as the phone Dashboard. */}
      <View style={{ marginBottom: 20 }}>
        <HostPlanUsageCard
          user={user}
          colors={{ card: H.bg, ink: H.ink, muted: H.ink3, line: H.bg3, accent: palette.amber }}
          onOpen={(t) => go(t === 'claims' ? 'WebGroupMatches' : t === 'analytics' ? 'WebHostAnalytics' : 'WebBoostManagement')}
        />
      </View>

      <View style={s.kpiRow}>
        <View style={s.kpiCell}><StatBox value={loading ? '—' : String(activeCount)} label="Active Listings" /></View>
        <View style={s.kpiCell}><StatBox value={loading ? '—' : String(totalInquiries)} label="Inquiries (Total)" /></View>
        <View style={s.kpiCell}><StatBox value={loading ? '—' : String(totalViews)} label="Views" /></View>
        <View style={s.kpiCell}><StatBox value={monthlyRevenue > 0 ? `$${monthlyRevenue.toLocaleString()}` : '—'} label="Monthly Revenue" /></View>
      </View>

      {error ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn’t load your dashboard</Text>
          <Sub style={{ marginTop: 4 }}>{error}</Sub>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {checklist && !checklist.allComplete && !checklistDismissed ? (
        <Card style={{ marginBottom: 24, borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Feather name="check-circle" size={16} color="#B45309" />
                <Text style={{ fontWeight: '700', color: '#92400E' }}>
                  Listing setup & tips · {checklist.completedCount}/{checklist.totalSteps}
                </Text>
              </View>
              {checklist.currentStep ? (
                <>
                  <Text style={{ color: H.ink, fontWeight: '600', marginBottom: 2 }}>
                    Next: {checklist.currentStep.title}
                  </Text>
                  <Sub>{checklist.currentStep.description}</Sub>
                  {checklist.currentStep.tip ? (
                    <Small style={{ marginTop: 6, color: '#92400E' }}>Tip: {checklist.currentStep.tip}</Small>
                  ) : null}
                </>
              ) : (
                <Sub>Keep going to unlock your full host experience.</Sub>
              )}
              <View style={{ height: 6, backgroundColor: '#FDE68A', borderRadius: 3, marginTop: 12, overflow: 'hidden' }}>
                <View style={{ width: `${(checklist.completedCount / Math.max(1, checklist.totalSteps)) * 100}%`, height: '100%', backgroundColor: '#FF5A4A' }} />
              </View>
              {checklist.currentStep?.action ? (
                <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
                  <Btn
                    label={checklist.currentStep.action.label}
                    feather="arrow-right"
                    size="sm"
                    onPress={() => {
                      const id = checklist.currentStep?.id;
                      const route =
                        id === 'first_listing' ? 'WebCreateListing'
                        : id === 'photos' || id === 'pricing' ? 'WebMyListings'
                        : id === 'boost' ? 'WebListingBoost'
                        : 'WebProfile';
                      go(route);
                    }}
                  />
                </View>
              ) : null}
            </View>
            <Pressable
              onPress={async () => {
                if (!user?.id) return;
                await AsyncStorage.setItem(CHECKLIST_DISMISS_KEY(user.id), 'true');
                setChecklistDismissed(true);
              }}
              hitSlop={8}
            >
              <Feather name="x" size={16} color="#92400E" />
            </Pressable>
          </View>
        </Card>
      ) : null}

      <View style={[s.layout, !showRail && { flexDirection: 'column' }]}>
        <View style={{ flex: 1, gap: 24 }}>
          <Card>
            <H4 style={{ marginBottom: 16 }}>Recent Activity</H4>
            {loading ? (
              <ActivityIndicator color={H.primary} />
            ) : activity.length === 0 && inquiryActivity.length === 0 ? (
              <Sub>No activity yet. New inquiries and group outreach will show up here.</Sub>
            ) : (
              <View style={{ gap: 14 }}>
                {inquiryActivity.map((c: any, i: number) => (
                  <View key={'inq-' + (c.sender_id || i) + '-' + i} style={s.actRow}>
                    <View style={s.actIcon}><Feather name="message-circle" size={16} color={H.primary} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, color: H.ink2 }}>
                        <Text style={{ fontWeight: '700', color: H.ink }}>New inquiry</Text>
                        {c.listing_title ? ` on ${c.listing_title}` : ''}
                        {c.personal_note ? ` · ${String(c.personal_note).slice(0, 80)}` : ''}
                      </Text>
                    </View>
                  </View>
                ))}
                {activity.map((a, i) => (
                  <View key={a.id || i} style={[s.actRow, i < activity.length - 1 && { borderBottomWidth: 1, borderBottomColor: H.lineLight, paddingBottom: 14 }]}>
                    <View style={s.actIcon}><Feather name={feedIcon(a.eventType)} size={16} color={H.primary} /></View>
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, color: H.ink2 }}>
                        <Text style={{ fontWeight: '700', color: H.ink }}>{a.title || a.eventType}</Text>
                        {a.body ? ` ${a.body}` : ''}
                      </Text>
                      <Text style={{ fontSize: 14, color: H.ink4, marginTop: 4 }}>{a.createdAt ? timeAgo(a.createdAt) : ''}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>

          <Card>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <H4>Your Listings</H4>
              {listings.length > 0 ? (
                <Pressable onPress={() => go('WebMyListings')}>
                  <Text style={{ color: '#C62F28', fontWeight: '600', fontSize: 14 }}>View all →</Text>
                </Pressable>
              ) : null}
            </View>
            {loading ? (
              <ActivityIndicator color={H.primary} />
            ) : listings.length === 0 ? (
              <View style={{ alignItems: 'center', paddingVertical: 24 }}>
                <Feather name="home" size={32} color={H.ink4} />
                <Text style={{ marginTop: 12, fontWeight: '700', color: H.ink }}>No listings yet</Text>
                <Sub style={{ marginTop: 4, marginBottom: 16, textAlign: 'center' }}>
                  Add your first listing to start receiving inquiries.
                </Sub>
                <Btn label="Add Listing" feather="plus" onPress={() => go('WebCreateListing')} />
              </View>
            ) : (
              <View style={s.listingGrid}>
                {listings.slice(0, 3).map((p, idx) => {
                  const st = statusFor(p);
                  const photo = p.photos?.[0];
                  const grad = FALLBACK_GRADIENTS[idx % FALLBACK_GRADIENTS.length];
                  return (
                    <Pressable key={p.id} style={s.listingTile} onPress={() => go('WebHostListingDetail', { listingId: p.id })}>
                      {photo ? (
                        <Image source={{ uri: photo }} style={s.listingThumb} resizeMode="cover" />
                      ) : (
                        <View style={[s.listingThumb, { backgroundColor: grad[0] }]}>
                          <Feather name="home" size={32} color="#4B5563" />
                        </View>
                      )}
                      <View style={{ padding: 14 }}>
                        <Text numberOfLines={1} style={{ fontWeight: '700', color: H.ink, fontSize: 14, marginBottom: 6 }}>{p.title}</Text>
                        <Text style={{ color: '#111111', fontWeight: '700', fontSize: 14, marginBottom: 8 }}>${p.rent.toLocaleString()}/mo</Text>
                        <View style={{ marginBottom: 10 }}><Badge variant={st.variant}>{st.label}</Badge></View>
                        <Small>{p.views} views · {p.inquiries} inquiries</Small>
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            )}
          </Card>
        </View>

        {showRail ? (
          <View style={{ width: 320, gap: 16 }}>
            <Card>
              <H4 style={{ marginBottom: 14 }}>Quick Actions</H4>
              <View style={{ gap: 10 }}>
                <Btn label="Add Listing" feather="plus" full onPress={() => go('WebCreateListing')} />
                <Btn label="Inquiries" feather="message-circle" variant="outline" full onPress={() => go('WebHostInquiries')} />
                <Btn label="View Analytics" feather="bar-chart-2" variant="outline" full onPress={() => go('WebHostAnalytics')} />
                {user?.hostType === 'company' ? (
                  <Btn label="Team Management" feather="briefcase" variant="outline" full onPress={() => go('WebTeamManagement')} />
                ) : null}
                {user?.hostType === 'agent' ? (
                  <Btn label="My Renter Groups" feather="users" variant="outline" full onPress={() => go('WebAgentGroups')} />
                ) : null}
                <Btn label="Subscription" feather="credit-card" variant="outline" full onPress={() => go('WebHostSubscription')} />
              </View>
            </Card>
            <Card>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <H4>Reviews</H4>
                {reviewSummary && reviewSummary.reviewCount > 0 ? (
                  <Pressable onPress={() => go('WebProfile')}>
                    <Text style={{ color: '#C62F28', fontWeight: '600', fontSize: 14 }}>View all →</Text>
                  </Pressable>
                ) : null}
              </View>
              {!reviewSummary ? (
                <Sub>Loading…</Sub>
              ) : reviewSummary.reviewCount === 0 ? (
                <Sub>No reviews yet. Renters can review you after a confirmed booking or showing.</Sub>
              ) : (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                    <Feather name="star" size={18} color="#7A4B00" />
                    <Text style={{ fontSize: 22, fontWeight: '700', color: H.ink }}>
                      {reviewSummary.averageRating != null ? reviewSummary.averageRating.toFixed(1) : '—'}
                    </Text>
                  </View>
                  <Sub>
                    {reviewSummary.reviewCount} review{reviewSummary.reviewCount === 1 ? '' : 's'}
                  </Sub>
                </View>
              )}
            </Card>
            {listings.length === 0 ? null : totalViews === 0 ? (
              <Card>
                <H4 style={{ marginBottom: 8 }}>Tip</H4>
                <Sub style={{ marginBottom: 12 }}>Your listings haven’t been seen yet. Sharing your listing link drives early views.</Sub>
                <Btn label="Manage Listings" feather="external-link" size="sm" full onPress={() => go('WebMyListings')} />
              </Card>
            ) : (
              <Card>
                <H4 style={{ marginBottom: 8 }}>Tip</H4>
                <Sub style={{ marginBottom: 12 }}>A boost places your listing higher for a fixed time. Try one on your top listing.</Sub>
                <Btn label="Boost a Listing" feather="zap" size="sm" full onPress={() => go('WebBoostManagement')} />
              </Card>
            )}
          </View>
        ) : null}
      </View>
    </HostShell>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 },
  iconBtn: { width: 44, height: 44, borderRadius: 10, borderWidth: 1, borderColor: H.line, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg },
  kpiRow: { flexDirection: 'row', gap: 16, marginBottom: 32, flexWrap: 'wrap' },
  kpiCell: { flexGrow: 1, flexBasis: 150 },
  layout: { flexDirection: 'row', gap: 32, alignItems: 'flex-start' },
  actRow: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  actIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: H.primaryLight, alignItems: 'center', justifyContent: 'center' },
  listingGrid: { flexDirection: 'row', gap: 16, flexWrap: 'wrap' },
  listingTile: { width: 'calc(33.333% - 11px)' as any, minWidth: 260, flexGrow: 1, borderRadius: 16, overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', backgroundColor: H.bg },
  listingThumb: { aspectRatio: 16 / 10, alignItems: 'center', justifyContent: 'center', width: '100%' },
});
