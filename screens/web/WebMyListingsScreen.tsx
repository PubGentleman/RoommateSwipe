import { WAVE2_D3 } from '../../theme/wave2D3';
import RoomsManager from '../../components/rooms/RoomsManager';
import { WEB_WHOLE_PALETTE } from './_wholePalette';
import { ROOMS_FOR_RENT_ENABLED } from '../../constants/roomsForRentFlag';
import { safeInitials } from '../../utils/displayName';
import { hasPassedIdCheck } from '../../constants/verification';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform, ActivityIndicator, Alert, Modal, ScrollView, useWindowDimensions } from 'react-native';
import { PrivateRNImage as Image } from '../../components/PrivateImage';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { HostShell, Card, Btn, H1, Sub, H } from './host/_shell';
import { notify, confirmAction } from './_actions';
import { getMyListings, deleteListing, updateListing, duplicateListingAsDraft, mapListingToProperty, getCompanyAgents, reassignListingAgent, countActiveFromListingRows } from '../../services/listingService';
import { withTimeout } from '../../utils/asyncHelpers';
import { applyActiveListingsToSidebarCache } from '../../services/sidebarService';
import { notifySidebarActiveListings } from '../../utils/sidebarRefresh';
import { countListingInquiries } from '../../utils/hostInbox';
import { supabase } from '../../lib/supabase';
import { fetchHostListingViewCounts } from '../../services/hostViewCounts';
import { hasVerifiedBadge as planHasVerifiedBadge } from '../../utils/planGates';
import { ListingCard, getStatus, type Status } from './host/_listingCard';
import type { Property, HostPlanType } from '../../types/models';
import { useStateTermsGate } from '../../hooks/useStateTermsGate';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { listingWasPublished } from '../../services/stateTermsService';

import { palette } from '../../constants/tokens';
import { B6, B6_BODY } from '../../components/host/batch6Tokens';
type Tab = 'all' | Status;

const TAB_LABELS: Record<Tab, string> = {
  all: 'All', active: 'Active', draft: 'Drafts', paused: 'Paused', rented: 'Rented', archived: 'Archived',
};

export default function WebMyListingsScreen() {
  const navigation = useNavigation<any>();
  const { user, getHostPlan, canAddListing } = useAuth();
  const { ensureStateTerms, stateTermsModal } = useStateTermsGate(user?.role);
  const [active, setActive] = useState<Tab>('all');
  const [listings, setListings] = useState<Property[]>([]);
  const [inquiriesByListing, setInquiriesByListing] = useState<Record<string, number>>({});
  const [viewsByListing, setViewsByListing] = useState<Record<string, number>>({});
  const reqIdRef = useRef(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const duplicatingRef = useRef(new Set<string>());
  const [companyAgents, setCompanyAgents] = useState<{ id: string; full_name: string; avatar_url?: string }[]>([]);
  const [agentsLoading, setAgentsLoading] = useState(false);
  const [agentsError, setAgentsError] = useState<string | null>(null);
  const [agentPickerListingId, setAgentPickerListingId] = useState<string | null>(null);
  const isCompany = (user as any)?.hostType === 'company';
  const { width: winW } = useWindowDimensions();
  const twoCol = winW >= 1024;

  const go = (k: string, params?: any) => { try { navigation.navigate(k as any, params); } catch { /* no-op */ } };

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    const myReq = ++reqIdRef.current;
    setError(null);
    try {
      // Recommended DB indexes (do not apply here):
      //   listings(host_id, created_at desc), interest_cards(listing_id), matches(listing_id)
      const list = await withTimeout(getMyListings(user.id), 12000, 'getMyListings');
      if (myReq !== reqIdRef.current) return;

      const mapped = (list || []).map((l: any) => mapListingToProperty(l, user.name));
      setListings(mapped);
      setLoading(false);

      const liveActive = countActiveFromListingRows(mapped);
      applyActiveListingsToSidebarCache(user.id, liveActive);
      notifySidebarActiveListings(user.id, liveActive);

      const ids = (list || []).map((l: any) => l.id).filter(Boolean);
      if (ids.length === 0) {
        setViewsByListing({});
        setInquiriesByListing({});
        return;
      }

      // Secondary metrics load asynchronously with per-query timeouts so slow views/stats never block the listing grid.
      // fixes-1215b: inquiries = distinct renters with an interest card OR a "Contact host" thread (match with listing_id).
      const safe = <T,>(label: string, p: PromiseLike<T>, fallback: T): Promise<T> =>
        withTimeout(Promise.resolve(p), 8000, label).catch((err) => {
          console.warn(`[WebMyListings] ${label} failed`, err?.message || err);
          return fallback;
        });

      const [statsRes, cardsRes, matchesRes] = await Promise.all([
        safe<{ data: any[] | null }>('listing_view_stats', supabase.from('listing_view_stats').select('listing_id, unique_viewers').in('listing_id', ids), { data: [] }),
        safe<{ data: any[] | null }>('interest_cards', supabase.from('interest_cards').select('listing_id, sender_id, recipient_id, action').in('listing_id', ids), { data: [] }),
        safe<{ data: any[] | null }>('matches', supabase.from('matches').select('listing_id, user_id_1, user_id_2').in('listing_id', ids).or(`user_id_1.eq.${user.id},user_id_2.eq.${user.id}`), { data: [] }),
      ]);
      if (myReq !== reqIdRef.current) return;

      const views: Record<string, number> = {};
      for (const r of (statsRes as any)?.data || []) {
        if (r.listing_id) views[r.listing_id] = r.unique_viewers || 0;
      }
      // CTO-242: shared view counts (listing_analytics_events, all time), same as Dashboard.
      // If the RPC is not available yet, keep the previous listing_view_stats numbers.
      const shared = await safe<Awaited<ReturnType<typeof fetchHostListingViewCounts>>>('view_counts', fetchHostListingViewCounts(ids, null), null);
      if (shared) {
        for (const id of ids) views[id] = shared.get(String(id))?.views ?? 0;
      }
      setViewsByListing(views);
      setInquiriesByListing(countListingInquiries(user.id, (cardsRes as any)?.data || [], (matchesRes as any)?.data || []));
    } catch (e: any) {
      console.warn('[WebMyListings] load failed', e?.message || e);
      if (myReq === reqIdRef.current) setError(e?.message || 'Could not load listings');
    } finally {
      if (myReq === reqIdRef.current) setLoading(false);
    }
  }, [user?.id, user?.name]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const loadAgents = useCallback(async () => {
    if (!user?.id || !isCompany) return;
    setAgentsLoading(true);
    setAgentsError(null);
    try {
      const agents = await getCompanyAgents(user.id);
      setCompanyAgents(agents);
    } catch (e: any) {
      setAgentsError(e?.message || 'Could not load agents');
    } finally {
      setAgentsLoading(false);
    }
  }, [user?.id, isCompany]);

  useEffect(() => { loadAgents(); }, [loadAgents]);

  const listingIdsKey = listings.map(l => l.id).join(',');
  useEffect(() => {
    if (!user?.id) return;
    const ids = listingIdsKey ? listingIdsKey.split(',') : [];
    const channel = supabase
      .channel(`my-listings-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings', filter: `host_id=eq.${user.id}` }, () => load());
    if (ids.length > 0) {
      const filter = `listing_id=in.(${ids.join(',')})`;
      channel.on('postgres_changes', { event: '*', schema: 'public', table: 'interest_cards', filter }, () => load());
    }
    channel.subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [user?.id, load, listingIdsKey]);

  const counts: Record<Tab, number> = useMemo(() => ({
    all: listings.filter(p => getStatus(p) !== 'archived').length,
    active: listings.filter(p => getStatus(p) === 'active').length,
    draft: listings.filter(p => getStatus(p) === 'draft').length,
    paused: listings.filter(p => getStatus(p) === 'paused').length,
    rented: listings.filter(p => getStatus(p) === 'rented').length,
    archived: listings.filter(p => getStatus(p) === 'archived').length,
  }), [listings]);
  const tabs: Tab[] = ['all', 'active', 'draft', 'paused', 'rented', ...(counts.archived > 0 ? ['archived' as Tab] : [])];
  const filtered = listings.filter(p => {
    const st = getStatus(p);
    if (active === 'all') return st !== 'archived';
    return st === active;
  });

  const hostPlan = (getHostPlan?.() as HostPlanType) || 'free';
  const planTier = hostPlan.replace(/^(agent_|company_)/, '');
  // There is no separate "featured" switch (no listings.is_featured column): featured placement = a live 3-day or 7-day boost.
  const canFeature = false;
  void planTier;
  const limitInfo = canAddListing ? canAddListing(counts.active) : { allowed: true, limit: 0 };
  // Pass 14 polish: plan listing limits are a paid-plan rule; while the paywall is off for beta, never warn or block.
  const monetization = useMonetizationFlags();
  const planLimitsApply = !(monetization.loaded && !monetization.paywallLive);
  const hasFiniteLimit = planLimitsApply && !!limitInfo && limitInfo.limit > 0;
  const showLimitBanner = hasFiniteLimit && counts.active >= limitInfo.limit;

  const togglePause = async (p: Property) => {
    setMenuOpenId(null);
    const next = getStatus(p) !== 'paused';
    try {
      await updateListing(p.id, { is_paused: next, is_active: true }, user?.id);
      setListings((prev) => prev.map((x) => (x.id === p.id ? { ...x, isPaused: next, is_paused: next, isActive: true, is_active: true, available: !next && !x.isRented } as any : x)));
      notify(next ? 'Listing paused' : 'Listing resumed');
      await load();
    } catch (e: any) { notify(`Could not update: ${e?.message || 'unknown error'}`); }
  };

  const markRented = async (p: Property) => {
    setMenuOpenId(null);
    if (!(await confirmAction('Mark this listing as rented?'))) return;
    setError(null);
    try {
      await updateListing(p.id, { is_rented: true, is_active: false, is_paused: false, rented_date: new Date().toISOString() }, user?.id);
      notify('Marked as rented');
      await load();
    } catch (e: any) {
      const msg = `Could not mark as rented: ${e?.message || 'unknown error'}`;
      setError(msg);
      notify(msg);
    }
  };

  const markAvailable = async (p: Property) => {
    setMenuOpenId(null);
    // Per-state listing terms (draft 197): making a listing live again asks for that state's terms if not accepted yet.
    if (!(await ensureStateTerms({ listingState: p.state, publishing: true, wasPublished: listingWasPublished(p) }, () => markAvailable(p)))) return;
    setError(null);
    try {
      await updateListing(p.id, { is_rented: false, is_paused: false, is_active: true, rented_date: null }, user?.id);
      setListings((prev) => prev.map((x) => (x.id === p.id ? { ...x, isRented: false, is_rented: false, isPaused: false, is_paused: false, isActive: true, is_active: true, available: true } as any : x)));
      notify('Listing marked available');
      await load();
    } catch (e: any) {
      const msg = `Could not mark available: ${e?.message || 'unknown error'}`;
      setError(msg);
      notify(msg);
    }
  };

  const publishDraft = async (p: Property, skipConfirm = false) => {
    setMenuOpenId(null);
    if (!skipConfirm && !(await confirmAction(`Publish "${p.title}"? It will become visible to renters.`))) return;
    setError(null);
    // Per-state listing terms (draft 197): making a listing live again asks for that state's terms if not accepted yet.
    if (!(await ensureStateTerms({ listingState: p.state, publishing: true, wasPublished: listingWasPublished(p) }, () => publishDraft(p, true)))) return;
    try {
      await updateListing(p.id, { is_draft: false, is_active: true, is_paused: false }, user?.id);
      setListings((prev) => prev.map((x) => (x.id === p.id ? { ...x, isDraft: false, is_draft: false, isActive: true, is_active: true, isPaused: false, is_paused: false, available: true } as any : x)));
      notify('Listing published');
      await load();
    } catch (e: any) {
      const msg = `Could not publish listing: ${e?.message || 'unknown error'}`;
      setError(msg);
      notify(msg);
    }
  };

  const duplicateListing = async (p: Property) => {
    setMenuOpenId(null);
    if (!user?.id) { notify('You must be signed in to duplicate listings'); return; }
    if (duplicatingRef.current.has(p.id)) return;
    duplicatingRef.current.add(p.id);
    try {
      const draft: any = await duplicateListingAsDraft(user.id, p.id);
      notify('Draft copy created', draft?.id ? { label: 'Edit draft', onPress: () => go('WebCreateListing', { listingId: draft.id }) } : undefined);
      await load();
    } catch (e: any) {
      notify('Could not duplicate listing: ' + (e?.message || 'unknown error'));
      await load();
    } finally {
      duplicatingRef.current.delete(p.id);
    }
  };

  const archiveListing = async (p: Property) => {
    setMenuOpenId(null);
    if (!(await confirmAction(`Archive "${p.title}"? You can restore it later.`))) return;
    try {
      await updateListing(p.id, { is_active: false, is_paused: false, is_rented: false, is_archived: true, archived_at: new Date().toISOString() }, user?.id);
      notify('Listing archived');
      load();
    } catch (e: any) { notify(`Could not archive: ${e?.message || 'unknown error'}`); }
  };

  const restoreListing = async (p: Property) => {
    setMenuOpenId(null);
    // Per-state listing terms (draft 197): making a listing live again asks for that state's terms if not accepted yet.
    if (!(await ensureStateTerms({ listingState: p.state, publishing: true, wasPublished: listingWasPublished(p) }, () => restoreListing(p)))) return;
    try {
      await updateListing(p.id, { is_active: true, is_paused: false, is_rented: false, is_archived: false, archived_at: null }, user?.id);
      notify('Listing restored');
      load();
    } catch (e: any) { notify(`Could not restore: ${e?.message || 'unknown error'}`); }
  };

  const remove = async (p: Property) => {
    setMenuOpenId(null);
    if (!user?.id) { notify('You must be signed in to delete listings'); return; }
    if (!(await confirmAction(`Delete "${p.title}" permanently? This cannot be undone.`))) return;
    try {
      await deleteListing(p.id, user.id);
      notify('Listing deleted');
      load();
    } catch (e: any) { notify(`Could not delete: ${e?.message || 'unknown error'}`); }
  };

  const toggleFeatured = (_p: Property) => {
    notify('Featured placement comes with a 3-day or 7-day boost. Tap Boost on the listing.');
  };

  const handleAddListing = () => {
    if (planLimitsApply && limitInfo && !limitInfo.allowed) {
      notify(limitInfo.reason || `You've reached your plan's listing limit (${limitInfo.limit}). Upgrade to add more.`);
      go('WebBillingHistory');
      return;
    }
    go('WebCreateListing');
  };

  // Badge only when an ID check actually passed (never from a plan or a purchase).
  const verifiedHost = hasPassedIdCheck(user);

  return (
    <HostShell bg={WAVE2_D3.canvas} activeKey="WebMyListings">
      <View style={s.header}>
        <H1>My listings</H1>
      </View>

      {showLimitBanner ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCD34D', backgroundColor: '#FFFBEB' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Feather name="alert-triangle" size={18} color="#B45309" />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#92400E', fontWeight: '700' }}>You&apos;ve hit your active listing limit</Text>
              <Sub style={{ marginTop: 2, color: '#92400E' }}>
                {counts.active} of {limitInfo.limit} active listings used. Upgrade to add more.
              </Sub>
            </View>
            <Btn label="Upgrade" feather="arrow-up-right" size="sm" onPress={() => go('WebBillingHistory')} />
          </View>
        </Card>
      ) : null}

      <View style={ml.controls}>
        <View style={ml.chips}>
          {tabs.map((t) => (
            <Pressable
              key={t}
              onPress={() => setActive(t)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active === t }}
              style={[ml.chip, active === t && ml.chipActive]}
              testID={'my-listings-filter-' + t}
            >
              <Text style={[ml.chipText, active === t && ml.chipTextActive]}>
                {TAB_LABELS[t]} ({counts[t]})
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={ml.controlsRight}>
          <Pressable onPress={() => go('WebHostAnalytics')} accessibilityRole="button" accessibilityLabel="View analytics" style={ml.outlineBtn} testID="my-listings-view-analytics">
            <Text style={ml.btnText}>View analytics</Text>
          </Pressable>
          <Pressable onPress={handleAddListing} accessibilityRole="button" accessibilityLabel="New listing" style={ml.coralBtn} testID="my-listings-new">
            <Text style={ml.btnText}>+ New listing</Text>
          </Pressable>
        </View>
      </View>

      {error ? (
        <Card style={{ marginBottom: 16, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
          <Text style={{ color: '#B91C1C', fontWeight: '600' }}>Couldn&apos;t load your listings</Text>
          <Sub style={{ marginTop: 4 }}>{error}</Sub>
          <View style={{ marginTop: 12, alignSelf: 'flex-start' }}>
            <Btn label="Try again" feather="refresh-cw" size="sm" onPress={load} />
          </View>
        </Card>
      ) : null}

      {loading ? (
        <Card><ActivityIndicator color={H.primary} /></Card>
      ) : error && listings.length === 0 ? null : listings.length === 0 ? (
        <Card>
          <View style={{ alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="home" size={36} color={H.ink4} />
            <Text style={{ marginTop: 12, fontWeight: '700', color: H.ink, fontSize: 16 }}>No listings yet</Text>
            <Sub style={{ marginTop: 4, marginBottom: 16, textAlign: 'center' }}>
              Add your first listing to start receiving inquiries from renters and groups.
            </Sub>
            <Btn label="Create Listing" feather="plus" onPress={() => go('WebCreateListing')} />
          </View>
        </Card>
      ) : filtered.length === 0 ? (
        <Card>
          <Sub style={{ textAlign: 'center', paddingVertical: 16 }}>No {TAB_LABELS[active].toLowerCase()} listings.</Sub>
        </Card>
      ) : (
        <View style={s.grid}>
          {filtered.map((p) => (
            <View key={p.id} style={twoCol ? { width: '48.8%', maxWidth: '100%' } : { width: '100%' }}>
            <ListingCard
              key={p.id}
              p={p}
              views={viewsByListing[p.id] || 0}
              inquiries={inquiriesByListing[p.id] || 0}
              verifiedHost={verifiedHost}
              canFeature={canFeature}
              menuOpen={menuOpenId === p.id}
              onMenu={() => setMenuOpenId(menuOpenId === p.id ? null : p.id)}
              onClose={() => setMenuOpenId(null)}
              go={go}
              onTogglePause={() => togglePause(p)}
              onMarkRented={() => markRented(p)}
              onMarkAvailable={() => markAvailable(p)}
              onPublish={() => publishDraft(p)}
              onDuplicate={() => duplicateListing(p)}
              onArchive={() => archiveListing(p)}
              onRestore={() => restoreListing(p)}
              onDelete={() => remove(p)}
              onToggleFeatured={() => toggleFeatured(p)}
              isCompany={isCompany}
              assignedAgent={p.assigned_agent_id ? companyAgents.find(a => a.id === p.assigned_agent_id) || null : null}
              onAssignAgent={isCompany ? () => setAgentPickerListingId(p.id) : undefined}
            />
            {ROOMS_FOR_RENT_ENABLED ? (
              <RoomsManager
                p={WEB_WHOLE_PALETTE}
                listingId={p.id}
                testIDPrefix={'my-listings-rooms-' + p.id}
                containerStyle={{ marginTop: 6, marginBottom: 12, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg }}
                onEditRooms={() => go('WebCreateListing', { listingId: p.id })}
                onChanged={() => { load(); }}
              />
            ) : null}
            </View>
          ))}
        </View>
      )}
      {isCompany ? (
        <Modal
          visible={!!agentPickerListingId}
          transparent
          animationType="fade"
          onRequestClose={() => setAgentPickerListingId(null)}
        >
          <Pressable style={s.modalOverlay} onPress={() => setAgentPickerListingId(null)}>
            <Pressable style={s.modalCard} onPress={(e) => e.stopPropagation?.()}>
              <View style={s.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={s.modalTitle}>Assign Agent</Text>
                  <Sub style={{ marginTop: 4 }}>
                    Choose which agent handles this listing&apos;s inquiries and communication with renters.
                  </Sub>
                </View>
                <Pressable onPress={() => setAgentPickerListingId(null)} style={s.modalClose} accessibilityLabel="Close">
                  <Feather name="x" size={18} color={H.ink2} />
                </Pressable>
              </View>

              <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 8, paddingTop: 12 }}>
                {agentsLoading ? (
                  <View style={{ paddingVertical: 24, alignItems: 'center' }}>
                    <ActivityIndicator color={H.primary} />
                    <Sub style={{ marginTop: 8 }}>Loading your team…</Sub>
                  </View>
                ) : agentsError ? (
                  <View style={{ paddingVertical: 16, alignItems: 'center', gap: 10 }}>
                    <Feather name="alert-circle" size={20} color="#B91C1C" />
                    <Text style={{ color: '#B91C1C', fontWeight: '700', textAlign: 'center' }}>Couldn&apos;t load agents</Text>
                    <Sub style={{ textAlign: 'center' }}>{agentsError}</Sub>
                    <Btn label="Try again" feather="refresh-cw" size="sm" onPress={loadAgents} />
                  </View>
                ) : (() => {
                  const current = listings.find(l => l.id === agentPickerListingId);
                  const currentAgentId = current?.assigned_agent_id;
                  const items: Array<{ id: string | null; name: string; avatar?: string }> = [
                    { id: null, name: 'No Agent (Company handles)' },
                    ...companyAgents.map(a => ({ id: a.id, name: a.full_name, avatar: a.avatar_url })),
                  ];
                  return items.map((it) => {
                    const selected = (it.id || null) === (currentAgentId || null);
                    return (
                      <Pressable
                        key={it.id || 'none'}
                        style={[s.agentPick, selected && s.agentPickSelected]}
                        onPress={async () => {
                          if (!agentPickerListingId) return;
                          try {
                            const ok = await reassignListingAgent(agentPickerListingId, it.id || '', user?.id);
                            if (!ok) {
                              notify('Could not reassign agent. Please try again.');
                              return;
                            }
                            setListings(prev => prev.map(l =>
                              l.id === agentPickerListingId ? { ...l, assigned_agent_id: it.id || undefined } : l
                            ));
                            notify(it.id ? `Assigned to ${it.name}` : 'Agent unassigned');
                            setAgentPickerListingId(null);
                          } catch (e: any) {
                            notify(`Could not reassign: ${e?.message || 'unknown error'}`);
                          }
                        }}
                      >
                        <View style={[s.pickAv, !it.id && { backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line }]}>
                          {it.avatar ? (
                            <Image source={{ uri: it.avatar }} style={s.pickAvImg} />
                          ) : it.id ? (
                            <Text style={s.pickAvText}>{safeInitials(it.name).charAt(0)}</Text>
                          ) : (
                            <Feather name="x" size={14} color={H.ink3} />
                          )}
                        </View>
                        <Text style={s.pickName}>{it.name}</Text>
                        {selected ? <Feather name="check-circle" size={18} color="#166534" style={{ marginLeft: 'auto' as any }} /> : null}
                      </Pressable>
                    );
                  });
                })()}
                {!agentsLoading && !agentsError && companyAgents.length === 0 ? (
                  <Sub style={{ textAlign: 'center', paddingVertical: 12 }}>
                    No agents on your team yet. Invite agents from your team page.
                  </Sub>
                ) : null}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
      {stateTermsModal}
    </HostShell>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'space-between', alignItems: 'flex-end', marginBottom: 24 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', maxWidth: '100%', gap: 4, backgroundColor: H.bg, borderRadius: 12, padding: 4, borderWidth: 1, borderColor: H.line, marginBottom: 24, alignSelf: 'flex-start' },
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  tabActive: { backgroundColor: H.primaryLight },
  tabText: { fontSize: 14, fontWeight: '600', color: H.ink3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 20 },

  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { width: '100%', maxWidth: 520, backgroundColor: H.bg, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', padding: 20, boxShadow: '0 12px 36px rgba(0,0,0,0.18)' as any },
  modalHeader: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: H.ink },
  modalClose: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: H.bg2, borderWidth: 1, borderColor: H.line },
  agentPick: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: H.line, backgroundColor: H.bg2 },
  agentPickSelected: { borderColor: '#22C55E', backgroundColor: 'rgba(34,197,94,0.06)' },
  pickAv: { width: 36, height: 36, borderRadius: 18, backgroundColor: palette.coral, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  pickAvImg: { width: 36, height: 36, borderRadius: 18 },
  pickAvText: { color: '#111111', fontSize: 14, fontWeight: '800' },
  pickName: { fontSize: 14, fontWeight: '700', color: H.ink, flexShrink: 1 },
});

const ml = StyleSheet.create({
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 16 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 999, justifyContent: 'center', backgroundColor: B6.card, borderWidth: 1, borderColor: B6.lineStrong },
  chipActive: { backgroundColor: B6.ink, borderColor: B6.ink },
  chipText: { ...B6_BODY, fontSize: 14, fontWeight: '600', color: B6.ink },
  chipTextActive: { color: '#FFFFFF' },
  controlsRight: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  outlineBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: B6.card, borderWidth: 1.5, borderColor: B6.lineStrong },
  coralBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, justifyContent: 'center', backgroundColor: B6.coral },
  btnText: { ...B6_BODY, fontSize: 15, fontWeight: '600', color: B6.ink },
});
