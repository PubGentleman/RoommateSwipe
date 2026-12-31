import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSidebarMode } from '../web/SidebarPanel';
import { GLASS_LABELED } from '../navigation/glassTabBarLayout';
import { useNavigation } from '@react-navigation/native';
import { supabase } from '../../lib/supabase';
import { getMyListings } from '../../services/listingService';
import { getReceivedInterestCards, recordSwipeAction, undoLastAction } from '../../services/discoverService';
import { sendInvite } from '../../services/inviteToApplyService';
import { listMySentSuperMessages } from '../../services/superMessageService';
import { emptyHostDeckMessagePrefs, fetchHostDeckMessagePrefs, getSuperOfferState, type HostDeckMessagePrefs } from '../../services/hostDeckMessagePrefs';
import { filterHostDeckCandidateIds } from '../../services/liveInHostGenderService';
import { isEligibleSharedHomeListing } from '../../constants/sharedLivingGenderPref';
import { SUPER_MESSAGE_COPY } from '../../constants/superMessageCopy';
import { BETA_MODE } from '../../constants/betaConfig';
import { useMonetizationFlags } from '../../hooks/useMonetizationFlags';
import { DeckActionRow, DECK_ACTION_BUTTON_SIZE, type DeckSuperState } from '../deck/SharedDeckCard';
import { DeckChooseListing, listingRoomCount, type DeckListingChoice } from '../deck/DeckMenus';
import { SuperMessageComposerModal } from '../superMessage/SuperMessageComposerModal';
import { DeckHelperLine } from '../deck/UnifiedCards';
import { B6, B6_BODY } from './batch6Tokens';

type Action = 'like' | 'pass';
type Last = { action: Action; id?: string; mutual?: boolean };

export function StandaloneRenterProfileActions({ hostId, renterId, listingId, name, firstName, avatar, budgetMax, score, footerRef }: {
  footerRef?: React.RefObject<View | null>;
  hostId: string;
  renterId: string;
  listingId?: string;
  name: string;
  firstName: string;
  avatar: string | null;
  budgetMax: number | null;
  score?: number;
}) {
  const navigation = useNavigation<any>();
  const sidebarMode = useSidebarMode();
  const { width, height: windowHeight } = useWindowDimensions();
  const flags = useMonetizationFlags();
  const [ready, setReady] = useState(false);
  const [listings, setListings] = useState<DeckListingChoice[]>([]);
  const [prefs, setPrefs] = useState<HostDeckMessagePrefs>(() => emptyHostDeckMessagePrefs(false));
  const [interested, setInterested] = useState(false);
  const [superSent, setSuperSent] = useState(false);
  const [done, setDone] = useState(false);
  const [last, setLast] = useState<Last | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [choose, setChoose] = useState<DeckListingChoice[] | null>(null);
  const [composer, setComposer] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const matchId = async (): Promise<string | null> => {
    const { data, error } = await supabase.from('matches').select('id')
      .or('and(user_id_1.eq.' + hostId + ',user_id_2.eq.' + renterId + '),and(user_id_1.eq.' + renterId + ',user_id_2.eq.' + hostId + ')')
      .limit(1);
    if (error) throw new Error(error.message);
    return Array.isArray(data) && data[0]?.id ? String(data[0].id) : null;
  };

  useEffect(() => {
    let cancelled = false;
    setReady(false); setDone(false); setLast(null); setNotice(null); setChoose(null); setComposer(false);
    setPrefs(emptyHostDeckMessagePrefs(false)); setSuperSent(false); setInterested(false);
    (async () => {
      try {
        const [rows, received, preference, previous, sent] = await Promise.all([
          getMyListings(hostId),
          getReceivedInterestCards(hostId).catch(() => []),
          fetchHostDeckMessagePrefs([renterId]),
          supabase.from('interest_cards').select('id, action').eq('sender_id', hostId).eq('recipient_id', renterId).limit(1),
          listMySentSuperMessages().catch(() => []),
        ]);
        if (previous.error) throw new Error(previous.error.message);
        const options: DeckListingChoice[] = [];
        for (const l of (rows || []) as any[]) {
          if (l.is_archived || l.is_rented) continue;
          if (isEligibleSharedHomeListing(l) && l.preferred_tenant_gender && l.preferred_tenant_gender !== 'any') {
            const allowed = await filterHostDeckCandidateIds(String(l.id), [renterId]);
            if (!allowed.has(renterId)) continue;
          }
          const photos = Array.isArray(l.photos) ? l.photos : [];
          const first = photos[0];
          options.push({
            id: String(l.id),
            title: String(l.title || 'Private room'),
            neighborhood: String(l.neighborhood || l.city || 'NYC'),
            rent: Number(l.rent ?? l.price ?? 0) || 0,
            photo: first ? (typeof first === 'string' ? first : first.url || first.uri || null) : null,
            openRooms: listingRoomCount(l),
          });
        }
        if (cancelled) return;
        setListings(options);
        setPrefs(preference);
        setInterested((received || []).some((r: any) => String(r.sender_id || '') === renterId && (r.action === 'like' || r.action === 'super_interest' || r.action === 'super_like')));
        setSuperSent((sent || []).some((r: any) => r.recipientUserId === renterId && (r.status === 'delivered' || r.status === 'ignored' || r.status === 'replied')));
        setDone(Array.isArray(previous.data) && previous.data.length > 0);
        setReady(true);
      } catch {
        if (!cancelled) setNotice('Could not load profile actions. Please try again later.');
      }
    })();
    return () => { cancelled = true; };
  }, [hostId, renterId]);

  const fitting = listings.filter((l) => l.rent > 0 && budgetMax !== null && budgetMax >= l.rent);
  const selected = listingId ? listings.find((l) => l.id === listingId) : undefined;
  const defaultListing = selected || fitting[0] || listings[0] || null;

  const lock = () => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(true);
    setNotice(null);
    return true;
  };
  const unlock = () => { busyRef.current = false; setBusy(false); };

  const save = async (action: Action, chosenId?: string | null) => {
    if (!ready || done || !lock()) return;
    const chosen = chosenId !== undefined ? chosenId : defaultListing?.id ?? null;
    try {
      let existingMatch: string | null = null;
      if (action === 'like') {
        try { existingMatch = await matchId(); } catch { /* check again after saving */ }
      }
      const data = await recordSwipeAction(hostId, renterId, action, score, chosen);
      setDone(true);
      let mutual = false;
      if (action === 'like') {
        let found = existingMatch;
        if (!found) {
          try { found = await matchId(); } catch { /* the swipe itself was saved */ }
        }
        if (found || interested) {
          mutual = true;
          if (chosen) await sendInvite(renterId, chosen).catch(() => undefined);
        }
      }
      setLast(mutual ? null : { action, id: data?.id ? String(data.id) : undefined });
      if (mutual) setNotice("It's a match");
    } catch (e: any) {
      setNotice('Could not save. ' + (e?.message || 'Please try again.'));
    } finally {
      unlock();
    }
  };

  const like = () => {
    if (!ready || done || busyRef.current) return;
    if (!selected && fitting.length > 1) { setChoose(fitting); return; }
    void save('like');
  };

  const undo = async () => {
    if (!last || last.mutual || !lock()) return;
    try {
      const { data, error } = await supabase.from('interest_cards')
        .select('id, recipient_id, action').eq('sender_id', hostId)
        .order('created_at', { ascending: false, nullsFirst: false }).limit(1);
      if (error) throw new Error(error.message || 'Could not check the last swipe.');
      const row = Array.isArray(data) ? data[0] : null;
      if (!row || String(row.recipient_id) !== renterId || row.action !== last.action ||
          (last.id && String(row.id) !== last.id)) {
        setLast(null);
        throw new Error('The last swipe has changed.');
      }
      try {
        const undone = await undoLastAction(hostId);
        if (String(undone.recipient_id) !== renterId) throw new Error('The last swipe has changed.');
      } catch (e: any) {
        if (/already matched/i.test(String(e?.message || ''))) setLast(null);
        throw e;
      }
      setLast(null);
      setDone(false);
    } catch (e: any) {
      setNotice('Could not undo. ' + (e?.message || 'Please try again.'));
    } finally {
      unlock();
    }
  };

  const offer = getSuperOfferState(prefs, renterId, interested);
  const superState: DeckSuperState = !flags.superMessageEnabled || offer === 'hidden' || offer === 'opted_out'
    ? 'hidden' : superSent ? 'sent' : offer;

  const openSuper = async () => {
    if (!ready || busyRef.current || superState === 'hidden') return;
    if (superState === 'unavailable') {
      setNotice('Super is available when a renter likes your listing or is open to host messages.');
      return;
    }
    if (superState === 'sent') {
      let id: string | null = null;
      try {
        const rows = await listMySentSuperMessages();
        id = rows.find((r) => r.recipientUserId === renterId && r.matchId)?.matchId || null;
      } catch { /* open messages without a match */ }
      if (Platform.OS === 'web') navigation.navigate('WebMessages', { matchId: id || undefined, participantId: renterId });
      else if (id) navigation.navigate('Messages', { screen: 'Chat', params: { matchId: id } });
      else navigation.navigate('Messages', { screen: 'MessagesList' });
      return;
    }
    setNotice(null);
    setComposer(true);
  };

  return (
    <View ref={footerRef} collapsable={false} style={[s.footer, windowHeight < 667 && { paddingBottom: 6 }, {
      backgroundColor: Platform.OS === 'web' && width >= 1024 ? B6.card : B6.canvas,
      ...(Platform.OS === 'web' ? {
        position: 'sticky',
        bottom: sidebarMode === 'narrow' ? 'calc(' + GLASS_LABELED.height + 'px + max(' + GLASS_LABELED.minBottom + 'px, env(safe-area-inset-bottom, 0px)))' : 0,
        zIndex: 10,
      } : { paddingBottom: 12 }),
    } as any]} testID="host-standalone-profile-footer">
      <DeckActionRow
        hideLabels={windowHeight < 667}
        name={name}
        firstName={firstName}
        disabled={!ready || done}
        busy={busy}
        canUndo={!!last && !last.mutual}
        onPass={() => { void save('pass'); }}
        onUndo={() => { void undo(); }}
        onLike={like}
        onSuper={() => { void openSuper(); }}
        superState={superState}
        testIDPrefix="host-profile"
        rowTestID="host-profile-actions"
        buttonSize={DECK_ACTION_BUTTON_SIZE}
        style={{ marginTop: 0 }}
      />
      {notice ? <Text style={s.notice} accessibilityLiveRegion="polite" testID="host-standalone-profile-notice">{notice}</Text> : null}
      {windowHeight < 667 ? null : <DeckHelperLine testID="host-standalone-profile-helper" />}
      <DeckChooseListing
        visible={!!choose}
        name={firstName}
        options={choose || []}
        onCancel={() => setChoose(null)}
        onConfirm={(id) => { setChoose(null); void save('like', id); }}
      />
      <SuperMessageComposerModal
        visible={composer}
        onClose={() => setComposer(false)}
        recipientUserId={renterId}
        recipientName={name}
        recipientAvatar={avatar}
        isHostSender
        hostListings={listings.map((l) => ({ id: l.id, title: l.title, rent: l.rent, neighborhood: l.neighborhood, photo: l.photo }))}
        initialListingId={defaultListing?.id ?? null}
        chargingEnabled={!BETA_MODE && flags.superMessageChargingEnabled}
        openPacksWhenNoCredits={!BETA_MODE}
        onSent={async (res) => {
          setComposer(false);
          if (!res.delivered) { setNotice(SUPER_MESSAGE_COPY.undeliveredReturned); return; }
          setSuperSent(true);
          setLast(null);
          if (!done) {
            try {
              await recordSwipeAction(hostId, renterId, 'pass', score, defaultListing?.id ?? null);
              setDone(true);
            } catch {
              setDone(true);
            }
          }
          setNotice(SUPER_MESSAGE_COPY.sentToast(res.dailyRemaining ?? 0, res.dailyLimit ?? 5));
        }}
      />
    </View>
  );
}

const s = StyleSheet.create({
  footer: {
    flexShrink: 0,
    paddingTop: 6,
    paddingBottom: 0,
  },
  notice: { ...B6_BODY, fontSize: 14, lineHeight: 20, color: B6.secondary, textAlign: 'center', marginTop: 8 },
});
