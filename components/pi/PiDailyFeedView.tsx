/**
 * Pi Daily Feed (CTO-61, Dec 25 2026) — shared by iOS (screens/renter/AIAssistantScreen.tsx) and Web
 * (screens/web/WebAIAssistantScreen.tsx). Replaces the old Pi chat / RhomeAISheet pop-up path for renters.
 *
 * Light theme first, unified amber #FFB000 with a 1px #111111 keyline, 1px hairlines (no shadows), all text >= 14px,
 * composer input 16px (prevents iOS Safari zoom).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, Text, Pressable, ScrollView, TextInput, StyleSheet, ActivityIndicator, Platform, KeyboardAvoidingView,
  useWindowDimensions, type ViewStyle,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isWholeOrGroupRenterProfile } from '../../utils/wholeApartment';
import { PiBadge, PI_POWERED_LABEL } from '../ui/PiBadge';
import { ListingPhoto } from '../ListingPhoto';
import {
  BookmarkIcon, XIcon, CheckIcon, MessageIcon, UsersIcon, SettingsIcon,
} from '../ui/LucideIcons';
import { loadPiDailyFeed, type PiDailyFeedData } from '../../services/piDailyFeedService';
import { nyDayKey, type PiActionCard, type PiDailyPick } from '../../services/piDailyFeedModel';
import { saveListing, unsaveListing } from '../../services/savedListingService';
import { sendLike } from '../../services/discoverService';
import { createSavedSearch } from '../../services/savedSearchService';
import { supabase } from '../../lib/supabase';
import { storeComposerPrefill } from './DraftWithPiButton';
import {
  askPiLive, PI_LIVE_CHIPS, PI_PAUSED_MESSAGE, type PiLiveChip, type PiLiveResponse, type PiChatTurn,
} from '../../services/piLiveAiService';

import { palette } from '../../constants/tokens';
export const PI = {
  amber: '#FFB000', onAmber: '#111111', amberText: '#7A4B00', amberTint: '#FFF1D6',
  border: '#111111', bg: '#F4F4F2', surface: '#FFFFFF', surfaceMuted: '#E8E8E4',
  text: '#111111', muted: '#4A4F55', action: palette.coral, success: '#166534', error: '#B91C1C',
};
const MONO = Platform.OS === 'web' ? ({ fontFamily: "'JetBrains Mono', ui-monospace, monospace" } as any) : {};
const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Archivo', system-ui, sans-serif" } as any) : {};

type CardState = 'default' | 'loading' | 'applied' | 'error';
type QaTurn = { id: string; role: 'user' | 'pi'; text: string; res?: PiLiveResponse };

const dismissKey = (uid: string) => `pi_feed_dismissed:${uid}:${nyDayKey()}`;

export default function PiDailyFeedView() {
  const { user } = useAuth() as any;
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && width >= 1024;
  const stackButtons = width < 560;

  const [data, setData] = useState<PiDailyFeedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [cardState, setCardState] = useState<Record<string, CardState>>({});
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [interested, setInterested] = useState<Set<string>>(new Set());
  const [splitEdit, setSplitEdit] = useState<number[] | null>(null);
  const [iceText, setIceText] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const scrollRef = useRef<ScrollView>(null);

  const uid: string | undefined = user?.id;
  const wholeOnly = isWholeOrGroupRenterProfile(user);
  const chipLabel = (chip: { id: PiLiveChip; label: string }) => (wholeOnly && chip.id === 'compare_saved' ? 'Compare my saved apartments' : chip.label);

  const load = useCallback(async () => {
    if (!uid) { setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      let dis: string[] = [];
      try { dis = JSON.parse((await AsyncStorage.getItem(dismissKey(uid))) ?? '[]'); } catch { dis = []; }
      setDismissed(dis);
      const d = await loadPiDailyFeed(uid, { dismissed: dis });
      setData(d);
      setSaved(new Set(d.savedListingIds));
    } catch (e: any) {
      setError('Pi could not load today\'s feed. Try again.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => { load(); }, [load]);

  const visibleCards = useMemo(() => (data?.cards ?? []).filter((c) => !dismissed.includes(c.kind)), [data, dismissed]);

  const dismissCard = async (kind: string) => {
    const next = [...new Set([...dismissed, kind])];
    setDismissed(next);
    if (uid) { try { await AsyncStorage.setItem(dismissKey(uid), JSON.stringify(next)); } catch { /* ignore */ } }
  };

  // ---------------- navigation ----------------
  const go = (routes: Array<[string, any?]>) => {
    for (const [name, params] of routes) {
      try { navigation.navigate(name as never, params as never); return true; } catch { /* try next */ }
    }
    return false;
  };

  const openPick = (p: PiDailyPick) => {
    if (p.kind === 'listing') {
      if (Platform.OS === 'web') go([['WebListingDetail', { listingId: p.id }]]);
      else go([['Explore', { screen: 'ExploreMain', params: { viewListingId: p.id } }], ['ExploreMain', { viewListingId: p.id }]]);
    } else if (p.kind === 'roommate') {
      if (Platform.OS === 'web') go([['WebRoommateDetail', { userId: p.id }]]);
      else go([['Roommates', { screen: 'RoommatesList' }], ['RoommatesList']]);
    } else {
      if (Platform.OS === 'web') go([['WebOpenGroups'], ['WebGroups']]);
      else go([['Groups', { screen: 'OpenGroups' }], ['OpenGroups'], ['Groups']]);
    }
  };

  /** Find the existing 1:1 match thread with another renter (conv_<matchId>), or null when not matched yet. */
  const matchConversationWith = async (otherId: string): Promise<string | null> => {
    if (!uid) return null;
    try {
      const { data } = await supabase.from('matches').select('id')
        .or(`and(user_id_1.eq.${uid},user_id_2.eq.${otherId}),and(user_id_1.eq.${otherId},user_id_2.eq.${uid})`)
        .limit(1);
      const id = (data as any[])?.[0]?.id;
      return id ? `conv_${id}` : null;
    } catch { return null; }
  };

  const openChat = (conversationId: string, other: { id: string; name: string }, prefill?: string) => {
    if (Platform.OS === 'web') go([['WebChat', { conversationId, matchId: conversationId, prefill }]]);
    else go([['Chat', { conversationId, otherUser: other, prefill }], ['Messages', { screen: 'Chat', params: { conversationId, otherUser: other, prefill } }]]);
  };

  const openPreferences = () => {
    if (Platform.OS === 'web') go([['WebPrivacySecurity'], ['WebSettings'], ['WebProfile']]);
    else go([['PrivacySecurity'], ['Profile', { screen: 'PrivacySecurity' }], ['Profile']]);
  };

  const openExplore = (sortByFit = false) => {
    const params = sortByFit ? { piSortByFit: true } : undefined;
    if (Platform.OS === 'web') go([['WebExplore', params], ['WebDiscover', params]]);
    else go([['Explore', { screen: 'ExploreMain', params }], ['ExploreMain', params]]);
  };

  // ---------------- pick actions ----------------
  const toggleSave = async (listingId: string) => {
    if (!uid) return;
    const isSaved = saved.has(listingId);
    setSaved((s) => { const n = new Set(s); if (isSaved) n.delete(listingId); else n.add(listingId); return n; });
    try { if (isSaved) await unsaveListing(uid, listingId); else await saveListing(uid, listingId); }
    catch { setSaved((s) => { const n = new Set(s); if (isSaved) n.add(listingId); else n.delete(listingId); return n; }); }
  };

  const primaryPickAction = async (p: PiDailyPick) => {
    if (p.kind === 'roommate') {
      if (!uid || interested.has(p.id)) return;
      try { await sendLike(uid, p.id, p.score ?? undefined); setInterested((s) => new Set(s).add(p.id)); }
      catch { openPick(p); }
    } else openPick(p);
  };

  // ---------------- card actions ----------------
  const setState = (k: string, s: CardState) => setCardState((m) => ({ ...m, [k]: s }));

  const applyNudge = async (c: PiActionCard) => {
    if (!uid || !c.nudge) return;
    setState(c.kind, 'loading');
    try {
      await createSavedSearch(uid, 'Pi filter from my saves', c.nudge.filters as any, 'daily', false);
      setState(c.kind, 'applied');
    } catch {
      setState(c.kind, 'error');
      setCardError((m) => ({ ...m, [c.kind]: 'Could not save that filter. Try again.' }));
    }
  };

  const alertMe = async (c: PiActionCard) => {
    if (!uid) return;
    setState(c.kind, 'loading');
    try {
      await createSavedSearch(uid, 'Pi: alert me on new rooms', {}, 'daily', true);
      setState(c.kind, 'applied');
    } catch {
      setState(c.kind, 'error');
      setCardError((m) => ({ ...m, [c.kind]: 'Could not turn on alerts. Try again.' }));
    }
  };

  const useIcebreaker = async (c: PiActionCard) => {
    if (!c.icebreaker || !c.targetUserId) return;
    const text = iceText ?? c.icebreaker.starter;
    const convId = await matchConversationWith(c.targetUserId);
    // Prefill only: puts the starter in the chat composer (or copies it nowhere else). Never sends.
    if (convId) {
      await storeComposerPrefill(convId, text);
      openChat(convId, { id: c.targetUserId, name: c.targetName ?? 'Roommate' }, text);
    } else {
      // Not matched yet: show interest first; the opener is kept for the thread once it opens.
      if (uid) { try { await sendLike(uid, c.targetUserId); } catch { /* ignore */ } }
      setState(c.kind, 'applied');
    }
  };

  const proposeSplit = (c: PiActionCard) => {
    if (!c.split) return;
    const rows = splitEdit ?? c.split.rows.map((r) => r.amount);
    const text = `Pi rent split proposal for ${'$' + c.split.total.toLocaleString('en-US')}/mo: ` +
      c.split.rows.map((r, i) => `${r.room} (${r.descriptor}) ${'$' + Math.round(rows[i] ?? r.amount).toLocaleString('en-US')}`).join(', ') +
      '. What do you all think?';
    if (c.groupId) {
      storeComposerPrefill(`group-${c.groupId}`, text);
      // Prefill only: the group chat composer gets the proposal; the renter decides whether to send.
      if (Platform.OS === 'web') go([['WebChat', { conversationId: `group-${c.groupId}`, prefill: text }], ['WebMessages']]);
      else go([['Chat', { conversationId: `group-${c.groupId}`, prefill: text }], ['Groups', { screen: 'Chat', params: { conversationId: `group-${c.groupId}`, prefill: text } }]]);
    }
    setState(c.kind, 'applied');
  };

  // ---------------- live Q&A ----------------
  const ask = async (question: string, chip?: PiLiveChip) => {
    const q = question.trim();
    if ((!q && !chip) || asking) return;
    setAsking(true);
    setDraft('');
    const id = String(Date.now());
    const foundChip = chip ? PI_LIVE_CHIPS.find((c) => c.id === chip) : undefined;
    const label = foundChip ? chipLabel(foundChip) : q;
    setTurns((t) => [...t, { id: id + 'u', role: 'user', text: label }]);
    const history: PiChatTurn[] = turns.slice(-6).map((t) => ({ role: t.role === 'user' ? 'user' : 'assistant', content: t.text }));
    const res = await askPiLive({ question: q, chip, history });
    let text = res.answer ?? '';
    if (!text && res.filterDiff?.length) text = res.filterDiff.map((f) => `${f.filter.replace(/_/g, ' ')}: ${f.from ?? '—'} → ${f.to}${f.reason ? ` (${f.reason})` : ''}`).join('\n');
    if (!text && res.whyYouMatch?.length) text = res.whyYouMatch.join('\n');
    if (!text) text = localChipFallback(chip, data);
    const paused = !res.live ? (res.message ?? PI_PAUSED_MESSAGE) : null;
    setTurns((t) => [...t, { id: id + 'p', role: 'pi', text: paused ? `${paused}\n${text}` : text, res }]);
    setAsking(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  };

  // ---------------- render ----------------
  const picks = (data?.picks ?? []).filter((p) => {
    if (!wholeOnly) return true;
    if (p.kind === 'roommate') return false;
    if (p.kind === 'listing' && /room in shared|shared room|private room/i.test(String(p.tag || ''))) return false;
    return true;
  });

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} testID="pi-daily-feed">
      <View style={[s.layout, isDesktop ? { flexDirection: 'row', justifyContent: 'center' } : null]}>
        <View style={[s.column, isDesktop ? s.columnDesktop : null]}>
          <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
            <View style={s.header}>
              <PiBadge size={36} />
              <View style={{ flex: 1 }}>
                <Text style={[s.h1, isDesktop ? { fontSize: 28, lineHeight: 32 } : null]} accessibilityRole="header">Pi Daily Feed</Text>
                <Text style={s.meta}>{loading ? 'LOADING TODAY\'S PICKS' : `TODAY · ${picks.length} PICK${picks.length === 1 ? '' : 'S'} · CURATED BY PI`}</Text>
              </View>
            </View>

            {loading ? <View style={s.center}><ActivityIndicator color={PI.text} /><Text style={s.secondary}>Loading today&apos;s picks…</Text></View> : null}
            {error ? (
              <View style={s.card}>
                <Text style={[s.secondary, { color: PI.error, padding: 12 }]}>{error}</Text>
                <Pressable onPress={load} style={[s.secondaryBtn, { margin: 12 }]} accessibilityRole="button"><Text style={s.btnText}>Retry</Text></Pressable>
              </View>
            ) : null}

            {!loading && !error ? (
              <>
                <View style={s.sectionRow}>
                  <Text style={s.section}>Today&apos;s picks</Text>
                  <Text style={s.meta}>CURATED BY PI</Text>
                </View>
                {picks.length === 0 ? (
                  <View style={[s.card, { padding: 12 }]} testID="pi-no-picks">
                    <Text style={s.secondary}>No active picks for you right now. Check back later or browse Explore.</Text>
                    <Pressable onPress={() => openExplore(false)} style={[s.secondaryBtn, { marginTop: 8 }]} accessibilityRole="button"><Text style={s.btnText}>Browse Explore</Text></Pressable>
                  </View>
                ) : picks.map((p) => (
                  <PickCard
                    key={`${p.kind}:${p.id}`}
                    pick={p}
                    saved={p.kind === 'listing' && saved.has(p.id)}
                    interested={interested.has(p.id)}
                    onOpen={() => openPick(p)}
                    onPrimary={() => primaryPickAction(p)}
                    onSave={p.kind === 'listing' ? () => toggleSave(p.id) : undefined}
                  />
                ))}

                {visibleCards.length ? (
                  <View style={s.sectionRow}>
                    <Text style={s.section}>From Pi</Text>
                    <Text style={s.meta}>ONE-TAP ACTIONS</Text>
                  </View>
                ) : null}
                {visibleCards.map((c) => (
                  <ActionCard
                    key={c.kind}
                    card={c}
                    state={cardState[c.kind] ?? 'default'}
                    error={cardError[c.kind]}
                    stack={stackButtons}
                    learningOptIn={data?.learningOptIn === true}
                    splitEdit={splitEdit}
                    setSplitEdit={setSplitEdit}
                    iceText={iceText}
                    setIceText={setIceText}
                    onDismiss={() => dismissCard(c.kind)}
                    onApplyNudge={() => applyNudge(c)}
                    onAlertMe={() => alertMe(c)}
                    onWiden={() => openExplore(true)}
                    onUseIcebreaker={() => useIcebreaker(c)}
                    onProposeSplit={() => proposeSplit(c)}
                    wholeOnly={wholeOnly}
                    onPreferences={openPreferences}
                  />
                ))}
              </>
            ) : null}

            {turns.length ? (
              <View style={{ gap: 8, marginTop: 8 }} testID="pi-qa-thread">
                {turns.map((t) => (
                  <View key={t.id} style={[s.bubble, t.role === 'user' ? s.bubbleUser : s.bubblePi]}>
                    <Text style={s.body}>{t.text}</Text>
                  </View>
                ))}
                {asking ? <Text style={s.secondary}>Pi is thinking…</Text> : null}
              </View>
            ) : null}
          </ScrollView>

          <View style={s.composer} testID="pi-qa-bar">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxWidth: '100%' }} contentContainerStyle={{ gap: 8, paddingBottom: 8 }}>
              {PI_LIVE_CHIPS.map((chip) => (
                <Pressable key={chip.id} onPress={() => ask('', chip.id)} style={s.chip} accessibilityRole="button" accessibilityLabel={chipLabel(chip)} testID={`pi-chip-${chip.id}`}>
                  <Text style={s.chipText}>{chipLabel(chip)}</Text>
                </Pressable>
              ))}
            </ScrollView>
            <View style={s.inputRow}>
              <PiBadge size={40} />
              <TextInput
                value={draft}
                onChangeText={setDraft}
                placeholder="Ask Pi about a listing or your search"
                placeholderTextColor={PI.muted}
                style={s.input}
                onSubmitEditing={() => ask(draft)}
                returnKeyType="send"
                accessibilityLabel="Ask Pi"
                testID="pi-qa-input"
              />
              <Pressable
                onPress={() => ask(draft)}
                disabled={!draft.trim() || asking}
                style={[s.send, !draft.trim() || asking ? { opacity: 0.5 } : null]}
                accessibilityRole="button"
                accessibilityLabel="Send to Pi"
                testID="pi-qa-send"
              >
                <Text style={s.sendText}>↑</Text>
              </Pressable>
            </View>
            <Text style={s.attrib}>{PI_POWERED_LABEL}</Text>
          </View>
        </View>

        {isDesktop && width >= 1200 ? (
          <View style={s.rail}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <PiBadge size={28} />
              <Text style={s.cardTitle}>Ask Pi</Text>
            </View>
            {PI_LIVE_CHIPS.map((chip) => (
              <Pressable key={chip.id} onPress={() => ask('', chip.id)} style={s.railPrompt} accessibilityRole="button">
                <Text style={s.secondary}>{chipLabel(chip)}</Text>
              </Pressable>
            ))}
            <View style={s.note}>
              <Text style={[s.chipText, { color: PI.amberText }]}>Pi learning is off by default. Turn it on or off in Preferences.</Text>
            </View>
            <Text style={s.meta}>NYC ONLY · 18+ · BETA</Text>
          </View>
        ) : null}
      </View>
    </KeyboardAvoidingView>
  );
}

function localChipFallback(chip: PiLiveChip | undefined, data: PiDailyFeedData | null): string {
  if (chip === 'compare_saved') {
    const n = data?.savedListingIds.length ?? 0;
    return n ? `You have ${n} saved listing${n === 1 ? '' : 's'}. Open Saved to compare rent, room type, move-in and lease terms side by side.` : 'You have no saved rooms yet. Save a few from Explore and Pi can compare them.';
  }
  if (chip === 'refine_filters') return 'Open Explore filters to adjust budget, neighborhoods, move-in date and room type. Try "Sorted by Fit" to order listings by your own budget, commute, size, move-in and amenities.';
  if (chip === 'write_intro') return 'Try "Draft with Pi" inside a new chat to get a starter message you can edit before sending.';
  return 'Here is what Pi can help with: your daily picks above, listing breakdowns via "Ask Pi" on any listing, and drafts for new chats.';
}

function PickCard({ pick, saved, interested, onOpen, onPrimary, onSave }: {
  pick: PiDailyPick; saved: boolean; interested: boolean; onOpen: () => void; onPrimary: () => void; onSave?: () => void;
}) {
  const cta = pick.kind === 'roommate' ? (interested ? 'Interest sent' : pick.cta) : pick.cta;
  return (
    <Pressable onPress={onOpen} style={s.card} accessibilityRole="button" accessibilityLabel={`${pick.tag}: ${pick.title}. Open details`} testID={`pi-pick-${pick.kind}`}>
      <View style={s.pickTop}>
        {pick.kind !== 'group' ? (
          <ListingPhoto uri={pick.photoUrl} photos={pick.photos} style={s.thumb} accessibilityLabel={`${pick.title} photo`} iconSize={22} />
        ) : null}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={s.tagRow}>
            <View style={s.tag}><Text style={s.tagText}>{pick.tag}</Text></View>
            {pick.neighborhood ? <Text style={s.meta} numberOfLines={1}>{pick.neighborhood}</Text> : null}
          </View>
          <Text style={s.cardTitle} numberOfLines={2}>{pick.title}</Text>
          {pick.price ? (
            <Text style={s.figure}>{pick.price}{pick.priceUnit ? <Text style={[s.meta, { textTransform: 'none' }]}> {pick.priceUnit}</Text> : null}</Text>
          ) : null}
        </View>
      </View>
      <Text style={s.why} numberOfLines={2}><Text style={{ fontWeight: '700' }}>Why you match: </Text>{pick.why}</Text>
      <View style={s.ctaRow}>
        <Pressable onPress={onPrimary} style={[s.cta, { flex: 1 }]} accessibilityRole="button" accessibilityLabel={cta} testID={`pi-pick-cta-${pick.kind}`}>
          {pick.kind === 'group' ? <UsersIcon size={20} color={PI.text} /> : <MessageIcon size={20} color={PI.text} />}
          <Text style={s.btnText}>{cta}</Text>
        </Pressable>
        {onSave ? (
          <Pressable onPress={onSave} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={saved ? 'Remove from saved' : 'Save listing'} accessibilityState={{ selected: saved }} testID="pi-pick-save">
            <BookmarkIcon size={20} color={PI.text} filled={saved} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

function ActionCard(props: {
  card: PiActionCard; state: CardState; error?: string; stack: boolean; learningOptIn: boolean;
  splitEdit: number[] | null; setSplitEdit: (v: number[] | null) => void;
  iceText: string | null; setIceText: (v: string | null) => void;
  onDismiss: () => void; onApplyNudge: () => void; onAlertMe: () => void; onWiden: () => void;
  onUseIcebreaker: () => void; onProposeSplit: () => void; onPreferences: () => void; wholeOnly?: boolean;
}) {
  const { card: c, state } = props;
  const busy = state === 'loading';
  const applied = state === 'applied';
  const btnRow: ViewStyle = { flexDirection: props.stack ? 'column' : 'row', gap: 8, marginTop: 10 };
  const amounts = c.split ? (props.splitEdit ?? c.split.rows.map((r) => r.amount)) : [];
  const sum = amounts.reduce((a, b) => a + (Number(b) || 0), 0);

  return (
    <View style={[s.card, { padding: 12 }]} testID={`pi-card-${c.kind}`}>
      <View style={s.actionHeader}>
        <PiBadge size={28} />
        <Text style={[s.tagText, { flex: 1 }]}>{c.label}</Text>
        <Pressable onPress={props.onDismiss} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Dismiss" testID={`pi-dismiss-${c.kind}`}>
          <XIcon size={20} color={PI.text} />
        </Pressable>
      </View>
      <Text style={s.cardTitle}>{c.title}</Text>
      <Text style={s.secondary}>{c.sub}</Text>

      {c.kind === 'rent_split_proposal' && c.split ? (
        <View style={s.table}>
          {c.split.rows.map((r, i) => (
            <View key={r.room + i} style={s.tr}>
              <Text style={[s.tagText, { flex: 1.1 }]} numberOfLines={1}>{r.room}</Text>
              <Text style={[s.meta, { flex: 1.3 }]} numberOfLines={1}>{r.descriptor}</Text>
              {props.splitEdit ? (
                <TextInput
                  value={String(amounts[i] ?? '')}
                  onChangeText={(v) => { const next = [...amounts]; next[i] = Number(v.replace(/[^0-9]/g, '')) || 0; props.setSplitEdit(next); }}
                  keyboardType="number-pad"
                  style={s.splitInput}
                  accessibilityLabel={`${r.room} amount`}
                />
              ) : <Text style={[s.figure, { fontSize: 16 }]}>{'$' + r.amount.toLocaleString('en-US')}</Text>}
            </View>
          ))}
          <View style={[s.tr, { backgroundColor: PI.surfaceMuted, borderBottomWidth: 0 }]}>
            <Text style={[s.tagText, { flex: 1 }]}>TOTAL</Text>
            <Text style={[s.figure, { fontSize: 16 }, props.splitEdit && sum !== c.split.total ? { color: PI.error } : null]}>
              {'$' + (props.splitEdit ? sum : c.split.total).toLocaleString('en-US')}/mo
            </Text>
          </View>
          {props.splitEdit && sum !== c.split.total ? <Text style={[s.meta, { color: PI.error, padding: 6 }]}>SHARES MUST ADD UP TO {'$' + c.split.total.toLocaleString('en-US')}</Text> : null}
        </View>
      ) : null}

      {c.kind === 'shared_habit_icebreaker' && c.icebreaker ? (
        <View style={s.quote}>
          <TextInput
            value={props.iceText ?? c.icebreaker.starter}
            onChangeText={props.setIceText}
            multiline
            style={s.quoteInput}
            accessibilityLabel="Edit starter message"
            testID="pi-icebreaker-text"
          />
        </View>
      ) : null}

      <View style={btnRow}>
        {c.kind === 'rent_split_proposal' ? (
          <>
            <Pressable onPress={props.onProposeSplit} disabled={busy || (!!props.splitEdit && sum !== c.split?.total)} style={[applied ? s.appliedBtn : s.piBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" testID="pi-propose-split">
              {applied ? <CheckIcon size={20} color={PI.success} /> : null}
              <Text style={[s.btnText, applied ? { color: PI.success } : null]}>{applied ? (c.groupId ? 'Added to group chat draft' : 'Split ready') : 'Propose split'}</Text>
            </Pressable>
            <Pressable onPress={() => props.setSplitEdit(props.splitEdit ? null : c.split!.rows.map((r) => r.amount))} style={[s.secondaryBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button">
              <Text style={s.btnText}>{props.splitEdit ? 'Done adjusting' : 'Adjust'}</Text>
            </Pressable>
          </>
        ) : null}
        {c.kind === 'swipe_filter_nudge' ? (
          <>
            <Pressable onPress={props.onApplyNudge} disabled={busy || applied} style={[applied ? s.appliedBtn : s.piBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" accessibilityState={{ busy }} testID="pi-apply-filter">
              {busy ? <ActivityIndicator color={PI.text} /> : applied ? <CheckIcon size={20} color={PI.success} /> : null}
              <Text style={[s.btnText, applied ? { color: PI.success } : null]}>{busy ? 'Applying…' : applied ? 'Filter saved' : 'Apply filter'}</Text>
            </Pressable>
            <Pressable onPress={props.onDismiss} style={[s.secondaryBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button"><Text style={s.btnText}>Keep current</Text></Pressable>
          </>
        ) : null}
        {c.kind === 'shared_habit_icebreaker' ? (
          <Pressable onPress={props.onUseIcebreaker} style={[s.piBtn, { flex: 1 }]} accessibilityRole="button" accessibilityLabel="Use this opener in chat. It will not be sent." testID="pi-use-opener">
            <MessageIcon size={20} color={PI.text} />
            <Text style={s.btnText}>{applied ? 'Interest sent · opener ready once matched' : 'Use opener in chat · Free'}</Text>
          </Pressable>
        ) : null}
        {c.kind === 'nyc_beta_empty_rescue' ? (
          <>
            <Pressable onPress={props.onWiden} style={[s.piBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" testID="pi-widen"><Text style={s.btnText}>Widen by 1 subway stop</Text></Pressable>
            <Pressable onPress={props.onAlertMe} disabled={busy || applied} style={[applied ? s.appliedBtn : s.secondaryBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" accessibilityState={{ busy }}>
              {applied ? <CheckIcon size={20} color={PI.success} /> : null}
              <Text style={[s.btnText, applied ? { color: PI.success } : null]}>{busy ? 'Saving…' : applied ? 'Alerts on' : (props.wholeOnly ? 'Alert me on new apartments' : 'Alert me on new rooms')}</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      {c.kind === 'swipe_filter_nudge' ? (
        <Pressable onPress={props.onPreferences} style={s.optIn} accessibilityRole="button" accessibilityLabel="Pi learning is on. Manage in Preferences">
          <SettingsIcon size={16} color={PI.muted} />
          <Text style={[s.chipText, { color: PI.muted }]}>Based on your own saves · Pi learning is {props.learningOptIn ? 'on' : 'off'} · Manage in Preferences</Text>
        </Pressable>
      ) : null}
      {state === 'error' && props.error ? <Text style={[s.chipText, { color: PI.error, marginTop: 6 }]}>{props.error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: PI.bg },
  layout: { flex: 1 },
  column: { flex: 1, backgroundColor: PI.bg },
  columnDesktop: { width: 680, maxWidth: 680, flexGrow: 0, flexBasis: 680, borderLeftWidth: 1, borderRightWidth: 1, borderColor: PI.border },
  scroll: { padding: 16, gap: 8, paddingBottom: 24 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 6 },
  h1: { ...DISPLAY, fontSize: 24, lineHeight: 28, fontWeight: '900', textTransform: 'uppercase', color: PI.text },
  meta: { ...MONO, fontSize: 14, lineHeight: 18, fontWeight: '500', letterSpacing: 0.4, textTransform: 'uppercase', color: PI.muted },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8 },
  section: { ...DISPLAY, fontSize: 18, lineHeight: 22, fontWeight: '800', textTransform: 'uppercase', color: PI.text },
  center: { alignItems: 'center', padding: 24, gap: 8 },
  card: { backgroundColor: PI.surface, borderWidth: 1, borderColor: PI.border, borderRadius: 0 },
  pickTop: { flexDirection: 'row', gap: 12, padding: 12, paddingBottom: 6 },
  thumb: { width: 64, height: 64, borderWidth: 1, borderColor: PI.border },
  tagRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tag: { borderWidth: 1, borderColor: PI.border, borderRadius: 2, paddingHorizontal: 6, paddingVertical: 1 },
  tagText: { ...MONO, fontSize: 14, lineHeight: 18, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', color: PI.text },
  cardTitle: { ...DISPLAY, fontSize: 18, lineHeight: 22, fontWeight: '800', color: PI.text },
  figure: { ...MONO, fontSize: 18, lineHeight: 22, fontWeight: '700', color: PI.text },
  why: { fontSize: 15, lineHeight: 21, color: PI.text, paddingHorizontal: 12, paddingBottom: 8 },
  secondary: { fontSize: 15, lineHeight: 21, color: PI.muted },
  body: { fontSize: 16, lineHeight: 24, color: PI.text },
  ctaRow: { flexDirection: 'row', gap: 8, padding: 12, paddingTop: 4 },
  cta: { minHeight: 44, borderRadius: 4, backgroundColor: PI.action, borderWidth: 1, borderColor: PI.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 4, borderWidth: 1, borderColor: PI.border, alignItems: 'center', justifyContent: 'center', backgroundColor: PI.surface },
  btnText: { fontSize: 16, lineHeight: 20, fontWeight: '600', color: PI.text, textAlign: 'center' },
  piBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 4, backgroundColor: PI.amber, borderWidth: 1, borderColor: PI.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  secondaryBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 4, backgroundColor: PI.surface, borderWidth: 1, borderColor: PI.border, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  appliedBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 4, backgroundColor: PI.surface, borderWidth: 1, borderColor: PI.success, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  actionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  table: { borderWidth: 1, borderColor: PI.border, marginTop: 10 },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 36, paddingHorizontal: 10, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: PI.border },
  splitInput: { width: 90, height: 36, borderWidth: 1, borderColor: PI.border, borderRadius: 4, paddingHorizontal: 8, fontSize: 16, color: PI.text, textAlign: 'right' },
  quote: { borderWidth: 1, borderColor: PI.border, backgroundColor: PI.bg, marginTop: 10, paddingHorizontal: 10, paddingVertical: 6 },
  quoteInput: { fontSize: 16, lineHeight: 23, color: PI.text, minHeight: 44 },
  optIn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginTop: 4 },
  bubble: { borderWidth: 1, borderColor: PI.border, padding: 10, maxWidth: '92%' },
  bubbleUser: { alignSelf: 'flex-end', backgroundColor: PI.surfaceMuted },
  bubblePi: { alignSelf: 'flex-start', backgroundColor: PI.surface },
  composer: { backgroundColor: PI.surface, borderTopWidth: 1, borderTopColor: PI.border, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, maxWidth: '100%', overflow: 'hidden' },
  chip: { height: 44, paddingHorizontal: 12, borderRadius: 2, borderWidth: 1, borderColor: PI.border, justifyContent: 'center', backgroundColor: PI.surface },
  chipText: { fontSize: 14, lineHeight: 18, fontWeight: '600', color: PI.text },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%', minWidth: 0 },
  input: { flex: 1, minWidth: 0, height: 48, paddingHorizontal: 12, borderRadius: 4, borderWidth: 1, borderColor: PI.border, backgroundColor: PI.bg, fontSize: 16, color: PI.text },
  send: { width: 44, height: 44, borderRadius: 4, backgroundColor: PI.amber, borderWidth: 1, borderColor: PI.border, alignItems: 'center', justifyContent: 'center' },
  sendText: { fontSize: 22, lineHeight: 26, fontWeight: '700', color: PI.onAmber },
  attrib: { ...MONO, fontSize: 14, lineHeight: 18, color: PI.muted, textAlign: 'right', marginTop: 6 },
  rail: { width: 320, padding: 16, gap: 10, borderRightWidth: 1, borderRightColor: PI.border, backgroundColor: PI.surface },
  railPrompt: { minHeight: 44, borderWidth: 1, borderColor: PI.border, borderRadius: 4, justifyContent: 'center', paddingHorizontal: 12 },
  note: { backgroundColor: PI.amberTint, borderWidth: 1, borderColor: PI.border, padding: 10 },
});
