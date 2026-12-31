import { buildPiFeedChips, type PiFeedChip } from '../../utils/piFeedChips';
import { ThreadMenu, IconButton } from '../messages/MessagesD3';
import PiHostTopMatch from './PiHostTopMatch';
import { isHostSide, resolveAppRole } from '../../utils/roleAccess';
import { SharedPiPill, SharedPiContent, SharedPiMark, sharedPiPillStyle } from '../ui/SharedPiPill';
/**
 * Pi Daily Feed (Phase 2) — shared by iOS (screens/renter/AIAssistantScreen.tsx) and Web
 * (screens/web/WebAIAssistantScreen.tsx). Dedicated feed with Today's Picks, Proactive One-Tap Action Cards,
 * and the sticky live Pi Q&A bar. Replaces the old Pi chat / RhomeAISheet pop-up path for renters.
 *
 * Light theme first, unified amber from central tokens, elevated white cards on the marketplace canvas,
 * all text >= 14px, composer input 16px (prevents iOS Safari zoom).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { SaveHeartIcon } from '../ui/SaveHeartIcon';
import {
  View, Text, Pressable, ScrollView, TextInput, StyleSheet, ActivityIndicator, Platform, KeyboardAvoidingView,
  useWindowDimensions, Modal, Image, type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { resolveBorough } from '../../utils/smartPricing';
import { Feather } from '../VectorIcons';
import { PiLearningSettingsToggle } from '../PiLearningSettingsToggle';
import {
  PiSummaryConsentModal,
  loadPiSummaryModalEligibility,
  dismissPiSummaryModalNotNow,
  savePiSummaryChoiceLocal,
  type PiSummaryChoice,
} from './PiSummaryConsentModal';
import { useNativeRenterShell } from '../NativeRenterChrome';
import { Batch4ShellContext } from '../navigation/Batch4Shell';
import { G1Avatar, G1Check, G1PiPill } from '../groups/G1GroupCard';
import { fromOpenListing, spotsLeft, spotsLabel } from '../../utils/groupG1';
import { transitForCard } from '../../utils/transitFit';
import { useMyTransit } from '../../hooks/useMyTransit';
import { enforcePiProximity, piProximityFromWalk } from '../../supabase/functions/_shared/piProximity';
import { PI_TABS, PI_PREFILL_NOTE, piTabPills, piInlineCards, piCardKindLabel, piGreeting, isPiAreaQuestion, isPiDraftQuestion, type PiTabId, type PiPill } from '../../utils/piConcierge';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { isWholeOrGroupRenterProfile, isSoloWholeApartmentMode } from '../../utils/wholeApartment';
import { PiBadge, PI_POWERED_LABEL } from '../ui/PiBadge';
import { ListingPhoto } from '../ListingPhoto';
import { formatRoommateMoveIn, formatMoveInDateShort } from '../../utils/formatMoveInDate';
import {
  XIcon, CheckIcon, MessageIcon, UsersIcon, SettingsIcon,
  SplitIcon, SlidersHorizontalIcon, PencilIcon, SendIcon, ArrowUpIcon, BellIcon, TrainFrontIcon, LoaderCircleIcon,
} from '../ui/LucideIcons';
import { loadPiDailyFeed, type PiDailyFeedData } from '../../services/piDailyFeedService';
import { nyDayKey, piSafeText, type PiActionCard, type PiDailyPick } from '../../services/piDailyFeedModel';
import { saveListing, unsaveListing } from '../../services/savedListingService';
import { sendLike } from '../../services/discoverService';
import { createSavedSearch } from '../../services/savedSearchService';
import { supabase } from '../../lib/supabase';
import { storeComposerPrefill } from './DraftWithPiButton';
import { PI_DRAFT_COPY } from '../../constants/piDraftCopy';
import {
  askPiLive, PI_LIVE_CHIPS, PI_PAUSED_MESSAGE, type PiLiveChip, type PiLiveResponse, type PiChatTurn,
} from '../../services/piLiveAiService';
import { getPiColors, piSize } from '../../theme/piTokens';
import { getSubwayColor } from '../../theme/rhomeTokens';
import { readPiPrefill, PI_WRITE_INTRO_PROMPT } from '../../utils/piPrefill';
import { readPiListingId, PI_NEARBY_CHIPS } from '../../utils/piNearbyChips';
import {
  rankPiStarterPrompts, matchPiStarterIntent, piStarterAudience, loadPiIntentFrequency, recordPiIntentUsage,
  loadPiBrowseContext, recordPiBrowseContext, PI_STARTER_PILL_CAP,
  type PiIntentFrequency, type PiBrowseContext, type PiStarterIntentId,
} from '../../utils/piStarterPrompts';

const PI = getPiColors('light');
const MONO = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif", fontVariantNumeric: 'tabular-nums' } as any) : {};
const DISPLAY = Platform.OS === 'web' ? ({ fontFamily: "'Plus Jakarta Sans', Inter, system-ui, sans-serif" } as any) : {};
const BODY = Platform.OS === 'web' ? ({ fontFamily: "'Inter', system-ui, sans-serif" } as any) : {};
const CARD_SHADOW = Platform.OS === 'web' ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.04), 0 6px 18px rgba(17,17,17,0.05)' } as any) : {};

type CardState = 'default' | 'loading' | 'applied' | 'error';
type QaTurn = { id: string; role: 'user' | 'pi'; text: string; res?: PiLiveResponse; cards?: PiDailyPick[]; draft?: boolean; hidden?: boolean };
const SKYLINE = require('../../assets/photos/nyc-skyline-golden.jpg');
const SUBWAY = require('../../assets/photos/nyc-subway-platform.jpg');

const dismissKey = (uid: string) => `pi_feed_dismissed:${uid}:${nyDayKey()}`;

// Intelligent Pi starter pills (Dec 27 2026): catalog, 4-pill cap and ranking live in utils/piStarterPrompts.ts.

export default function PiDailyFeedView() {
  const { user } = useAuth() as any;
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { width, height: windowHeight } = useWindowDimensions();
  const shortScreen = windowHeight < 700;
  const isDesktop = Platform.OS === 'web' && width >= 1024;
  // Wave 1 D3 P1: native safe-area padding (Dynamic Island / home indicator / Android system bars).
  const insets = useSafeAreaInsets();
  const inBatch4Shell = React.useContext(Batch4ShellContext);
  const nativeSafe = Platform.OS !== 'web' && !inBatch4Shell;
  const showRail = false;
  const stackButtons = width < 560;
  const inShell = useNativeRenterShell();
  const shellTab = inShell && route?.name === 'Pi';
  const myTransit = useMyTransit();
  const [tab, setTab] = useState<PiTabId>('ask');
  const [learningOpen, setLearningOpen] = useState(false);
  const [piMenuOpen, setPiMenuOpen] = useState(false);
  const [learningOn, setLearningOn] = useState(false);
  const [prefilled, setPrefilled] = useState(false);

  const [data, setData] = useState<PiDailyFeedData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [undoKind, setUndoKind] = useState<string | null>(null);
  const [saved, setSaved] = useState<Set<string>>(new Set());
  const [cardState, setCardState] = useState<Record<string, CardState>>({});
  const [cardError, setCardError] = useState<Record<string, string>>({});
  const [interested, setInterested] = useState<Set<string>>(new Set());
  const [splitEdit, setSplitEdit] = useState<number[] | null>(null);
  const [iceText, setIceText] = useState<string | null>(null);
  const [iceEditing, setIceEditing] = useState(false);

  const [draft, setDraft] = useState('');
  const [asking, setAsking] = useState(false);
  const [summaryModalOpen, setSummaryModalOpen] = useState(false);
  const [summaryChoice, setSummaryChoice] = useState<PiSummaryChoice | null>(null);

  useEffect(() => {
    let alive = true;
    const forceModal =
      Platform.OS === 'web' &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('piModal') === '1';
    if (forceModal) {
      setSummaryModalOpen(true);
      return () => { alive = false; };
    }
    if (!user?.id) return () => { alive = false; };
    loadPiSummaryModalEligibility().then(({ shouldShow, savedChoice }) => {
      if (!alive) return;
      setSummaryChoice(savedChoice);
      if (shouldShow) setSummaryModalOpen(true);
    });
    return () => { alive = false; };
  }, [user?.id]);

  const handleDismissSummaryModal = useCallback(() => {
    setSummaryModalOpen(false);
    void dismissPiSummaryModalNotNow();
  }, []);

  const handleSaveSummaryChoice = useCallback((choice: PiSummaryChoice) => {
    setSummaryChoice(choice);
    setSummaryModalOpen(false);
    void savePiSummaryChoiceLocal(choice);
  }, []);
  const [turns, setTurns] = useState<QaTurn[]>([]);
  const scrollRef = useRef<ScrollView>(null);
  const composerRef = useRef<TextInput>(null);

  // Pass 19: shortcuts ("Write an intro w/ Pi", "Ask Pi about this room") open the feed with ?initialPrompt=…
  // Prefill the composer only. Never auto-send.
  const routePrefill = readPiPrefill(
    route?.params,
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.search : null,
  );
  useEffect(() => {
    if (!routePrefill) return;
    setDraft(routePrefill);
    const t = setTimeout(() => { try { composerRef.current?.focus(); } catch { /* ignore */ } }, 150);
    return () => clearTimeout(t);
  }, [routePrefill]);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // CTO-187: opened from ListingDetail's "Ask Pi" -> listing-context chat (nearby places answered for this listing).
  const chatContextNote = (() => {
    const p = route?.params || {};
    const who = typeof p.participantName === 'string' ? p.participantName.trim() : '';
    const group = typeof p.groupName === 'string' ? p.groupName.trim() : '';
    const listing = typeof p.listingTitle === 'string' ? p.listingTitle.trim() : '';
    const bits = [];
    if (group) bits.push('group chat "' + group + '"');
    else if (who) bits.push('conversation with ' + who);
    if (listing) bits.push('listing "' + listing + '"');
    if (!bits.length && (p.conversationId || p.participantId || p.groupId)) bits.push('the conversation the user opened Pi from');
    return bits.length ? 'Context: the user is asking from their ' + bits.join(', ') + '. ' : '';
  })();

  const listingContextId = readPiListingId(
    route?.params,
    Platform.OS === 'web' && typeof window !== 'undefined' ? window.location?.search : null,
  );

  const uid: string | undefined = user?.id;
  const isHost = isHostSide(resolveAppRole(user ?? null));
  const wholeOnly = isWholeOrGroupRenterProfile(user);
  // CTO-159: solo whole-apartment renters also lose group picks and roommate/rent-split prompts.
  const soloWhole = isSoloWholeApartmentMode(user);
  const starterAudience = piStarterAudience(user);
  const [intentFreq, setIntentFreq] = useState<PiIntentFrequency>({});
  const [browseCtx, setBrowseCtx] = useState<PiBrowseContext | null>(null);
  const [lastAskedIntent, setLastAskedIntent] = useState<PiStarterIntentId | null>(null);
  useEffect(() => {
    let alive = true;
    Promise.all([loadPiIntentFrequency(uid), loadPiBrowseContext(uid)]).then(([f, b]) => {
      if (!alive) return;
      setIntentFreq(f);
      setBrowseCtx(b);
    }).catch(() => { /* ignore */ });
    return () => { alive = false; };
  }, [uid]);
  // Refresh browse context when returning to Pi (e.g. after viewing a listing, roommate or group).
  useEffect(() => {
    const unsub = navigation?.addListener?.('focus', () => {
      loadPiBrowseContext(uid).then(setBrowseCtx).catch(() => { /* ignore */ });
    });
    return () => { try { unsub?.(); } catch { /* ignore */ } };
  }, [navigation, uid]);
  const noteIntent = (intent: PiStarterIntentId | null) => {
    if (!intent) return;
    setLastAskedIntent(intent);
    recordPiIntentUsage(uid, intent).then(setIntentFreq).catch(() => { /* ignore */ });
  };
  const starterPills = useMemo(
    () => rankPiStarterPrompts({ audience: starterAudience, frequency: intentFreq, browse: browseCtx, lastAskedIntent, limit: PI_STARTER_PILL_CAP }),
    [starterAudience, intentFreq, browseCtx, lastAskedIntent],
  );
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
      setLearningOn(d.learningOptIn === true);
      setSaved(new Set(d.savedListingIds));
    } catch {
      setError('Pi could not load today\'s feed. Try again.');
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => { load(); }, [load]);
  const piFocusedOnce = useRef(false);
  useEffect(() => {
    const unsub = navigation?.addListener?.('focus', () => {
      if (!piFocusedOnce.current) { piFocusedOnce.current = true; return; }
      void load();
    });
    return () => { try { unsub?.(); } catch { /* ignore */ } };
  }, [navigation, load]);
  useEffect(() => () => { if (undoTimer.current) clearTimeout(undoTimer.current); }, []);

  const visibleCards = useMemo(() => (data?.cards ?? []).filter((c) => !dismissed.includes(c.kind) && !(soloWhole && c.kind === 'rent_split_proposal')), [data, dismissed, soloWhole]);

  const persistDismissed = async (next: string[]) => {
    setDismissed(next);
    if (uid) { try { await AsyncStorage.setItem(dismissKey(uid), JSON.stringify(next)); } catch { /* ignore */ } }
  };

  const dismissCard = async (kind: string) => {
    const next = [...new Set([...dismissed, kind])];
    await persistDismissed(next);
    setUndoKind(kind);
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setUndoKind(null), 5000);
  };

  const undoDismiss = async () => {
    if (!undoKind) return;
    await persistDismissed(dismissed.filter((k) => k !== undoKind));
    setUndoKind(null);
    if (undoTimer.current) clearTimeout(undoTimer.current);
  };

  const go = (routes: Array<[string, any?]>) => {
    for (const [name, params] of routes) {
      try { navigation.navigate(name as never, params as never); return true; } catch { /* try next */ }
    }
    return false;
  };

  const openPick = (p: PiDailyPick) => {
    recordPiBrowseContext(uid, {
      topic: p.kind === 'listing' ? 'listing' : p.kind === 'roommate' ? 'roommate' : 'group',
      whole: p.kind === 'listing' && /whole|entire|apartment/i.test(String(p.tag || '')),
      neighborhood: p.neighborhood,
    }).catch(() => { /* ignore */ });
    if (p.kind === 'listing') {
      if (Platform.OS === 'web') go([['WebListingDetail', { listingId: p.id }]]);
      else go([['Explore', { screen: 'ExploreMain', params: { viewListingId: p.id } }], ['ExploreMain', { viewListingId: p.id }]]);
    } else if (p.kind === 'roommate') {
      if (Platform.OS === 'web') go([['WebRoommateDetail', { userId: p.id }]]);
      else go([['Roommates', { screen: 'RoommatesList', params: { viewUserId: p.id } }], ['RoommatesList', { viewUserId: p.id }]]);
    } else {
      const listing = p.raw?.groupType ? p.raw : undefined;
      if (Platform.OS === 'web') go([['WebRoommateGroupDetail', { id: p.id, groupId: p.id, listing }], ['WebOpenGroups'], ['WebGroups']]);
      else go([['Groups', { screen: 'RoommateGroupDetail', params: { groupId: p.id, listing } }], ['RoommateGroupDetail', { groupId: p.id, listing }], ['Groups']]);
    }
  };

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

  const openPreferences = () => setLearningOpen(true);
  const openPiSettings = () => {
    if (Platform.OS === 'web') openPiRootRoute('WebPiAutoMatchSettings');
    else openPiRootRoute('Main', { screen: 'Profile', params: { screen: 'PiAutoMatchSettings' } });
  };

  const openPiRootRoute = (name: string, params?: any) => {
    let root = navigation;
    while (root?.getParent?.()) root = root.getParent();
    const target = root?.getState?.()?.routeNames?.includes(name) ? root : navigation;
    target.navigate(name, params);
  };
  const openMoveDetails = () => {
    if (Platform.OS === 'web') openPiRootRoute('WebProfileQuestionnaire', { section: 'move' });
    else openPiRootRoute('Main', { screen: 'Profile', params: { screen: 'ProfileQuestionnaire', params: { missingSteps: ['moveBasics'] } } });
  };

  const openExplore = (sortByFit = false) => {
    const params = sortByFit ? { piSortByFit: true } : undefined;
    if (Platform.OS === 'web') go([['WebExplore', params], ['WebDiscover', params]]);
    else go([['Explore', { screen: 'ExploreMain', params }], ['ExploreMain', params]]);
  };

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

  const [iceNote, setIceNote] = useState<string | null>(null);

  const useIcebreaker = async (c: PiActionCard) => {
    if (!c.icebreaker || !c.targetUserId) return;
    const text = iceText ?? c.icebreaker.starter;
    // Pass 19: "Use opener in chat" ("It will not be sent") never sends interest, a swipe or a push.
    // Matched already: open that chat with the opener in the composer (not sent).
    // Not matched yet: copy the opener so the renter can paste it once matched. No mutation either way.
    const convId = await matchConversationWith(c.targetUserId);
    if (convId) {
      await storeComposerPrefill(convId, text);
      openChat(convId, { id: c.targetUserId, name: c.targetName ?? 'Roommate' }, text);
      return;
    }
    let copied = false;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && (navigator as any).clipboard?.writeText) {
      try { await (navigator as any).clipboard.writeText(text); copied = true; } catch { copied = false; }
    }
    setIceNote(copied
      ? 'Opener copied. Paste it into the chat once you match. Nothing was sent.'
      : 'Opener ready. Copy it and paste it into the chat once you match. Nothing was sent.');
    setState(c.kind, 'applied');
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

  const picks = (data?.picks ?? []).filter((p) => {
    if (!wholeOnly) return true;
    if (p.kind === 'roommate') return false;
    if (soloWhole && p.kind === 'group') return false;
    if (p.kind === 'listing' && /room in shared|shared room|private room/i.test(String(p.tag || ''))) return false;
    return true;
  });
  const areaListing = picks.find((p) => p.kind === 'listing') ?? null;

  const ask = async (question: string, chip?: PiLiveChip, shown?: string) => {
    const q = question.trim();
    if ((!q && !chip) || asking) return;
    // Count the canonical intent (never the raw text) so the starter bar ranks by most-asked questions.
    noteIntent(chip ? (chip as PiStarterIntentId) : matchPiStarterIntent(q));
    setTab('ask');
    setAsking(true);
    setDraft('');
    setPrefilled(false);
    const id = String(Date.now());
    const foundChip = chip ? PI_LIVE_CHIPS.find((c) => c.id === chip) : undefined;
    const label = shown || (foundChip ? chipLabel(foundChip) : q);
    setTurns((t) => [...t, { id: id + 'u', role: 'user', text: label }]);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    const history: PiChatTurn[] = turns.slice(-6).map((t) => ({ role: t.role === 'user' ? 'user' : 'assistant', content: t.text }));
    // Nearby questions outside a listing use today's listing pick, so Pi has a real place to look around.
    const areaContext = !listingContextId && !chip && isPiAreaQuestion(q) && areaListing && /^[0-9a-f-]{36}$/i.test(areaListing.id) ? areaListing.id : undefined;
    const res = await askPiLive({ question: chatContextNote ? chatContextNote + q : q, chip, history, listingId: listingContextId ?? areaContext });
    let text = res.answer ?? '';
    if (!text && res.filterDiff?.length) text = res.filterDiff.map((f) => `${f.filter.replace(/_/g, ' ')}: ${f.from ?? '—'} → ${f.to}${f.reason ? ` (${f.reason})` : ''}`).join('\n');
    if (!text && res.whyYouMatch?.length) text = res.whyYouMatch.join('\n');
    const cards = piInlineCards(label + ' ' + q, text, picks, chip);
    if (!text) text = !chip && cards.length ? 'Here ' + (cards.length === 1 ? 'is a pick' : 'are a few picks') + ' for you today.' : localChipFallback(chip, data);
    text = enforcePiProximity(text);
    if (areaContext && areaListing && res.live && (res as any).nearby?.status === 'ok') text = `Around ${areaListing.title}:\n${text}`;
    const paused = !res.live ? (res.message ?? PI_PAUSED_MESSAGE) : null;
    const isDraft = res.live && !!res.answer && isPiDraftQuestion(q, chip);
    setTurns((t) => [...t, { id: id + 'p', role: 'pi', text: paused ? `${paused}\n${text}` : text, res, cards, draft: isDraft }]);
    setAsking(false);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
  };

  // Pass 19: "Help me write an intro" only prefills the composer; the renter reviews and presses Send.
  const prefillIntro = () => {
    setTab('ask');
    setDraft(PI_WRITE_INTRO_PROMPT);
    setPrefilled(true);
    try { composerRef.current?.focus(); } catch { /* ignore */ }
  };
  const chipPress = (id: PiLiveChip) => (id === 'write_intro' ? prefillIntro() : ask('', id));
  const nearbyChips = listingContextId
    ? PI_NEARBY_CHIPS.map((c) => ({ key: c.key, label: c.label, onPress: () => ask(c.question) }))
    : [];
  const pressPill = (p: PiPill) => {
    if (p.chip === 'write_intro') noteIntent('write_intro');
    if (p.chip) chipPress(p.chip); else ask(p.question, undefined, p.label);
  };
  const composerChips = piTabPills(tab, { audience: starterAudience, ranked: starterPills, listingContext: nearbyChips.length > 0 })
    .map((p) => ({ key: p.key, label: p.chip ? chipLabel({ id: p.chip, label: p.label }) : p.label, onPress: () => pressPill(p) }));

  const hero = false;
  const d3Card: ViewStyle = { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', padding: 18, gap: 12 };
  const composer = (
    <View style={[s.composer, { backgroundColor: '#FFFFFF', borderRadius: 0, borderTopLeftRadius: 0, borderTopRightRadius: 0, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)', paddingHorizontal: 12, paddingTop: 10, paddingBottom: 10 }, Platform.OS === 'web' ? ({ boxShadow: 'none' } as any) : null, nativeSafe ? (shellTab ? { paddingBottom: insets.bottom + 72 } : { paddingBottom: Math.max(insets.bottom, 10) }) : null]} testID="pi-qa-bar">
      <View style={s.inputRow}>
        <TextInput
          ref={composerRef}
          value={draft}
          onChangeText={(v) => { setDraft(v); if (!v) setPrefilled(false); }}
          placeholder="Ask Pi about NYC listings or roommates…"
          placeholderTextColor="#757575"
          style={[s.input, { height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1, borderColor: '#CBD0D6', backgroundColor: '#FFFFFF', color: '#111111' }]}
          onSubmitEditing={() => ask(draft)}
          returnKeyType="send"
          accessibilityLabel="Ask Pi"
          accessibilityHint={PI_POWERED_LABEL}
          testID="pi-qa-input"
        />
        <Pressable
          onPress={() => ask(draft)}
          disabled={!draft.trim() || asking}
          style={s.send}
          accessibilityRole="button"
          accessibilityLabel="Send to Pi"
          testID="pi-qa-send"
        >
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#111111" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z" />
          </Svg>
        </Pressable>
      </View>
      {prefilled || (routePrefill && draft === routePrefill) ? <Text style={[s.meta, { marginTop: 6 }]} testID="pi-prefill-hint">Prefilled by Pi · review and edit before you send</Text> : null}
    </View>
  );

  const feedStatus = loading ? (
    <View style={{ gap: 12 }} testID="pi-feed-skeleton">
      {[0, 1, 2].map((i) => (
        <View key={i} style={[s.card, { padding: 16, gap: 10 }]}>
          <View style={{ width: '48%', height: 16, borderRadius: 8, backgroundColor: '#E8E9EC' }} />
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={{ width: 76, height: 76, borderRadius: 12, backgroundColor: '#E8E9EC' }} />
            <View style={{ flex: 1, gap: 8 }}>
              <View style={{ width: '75%', height: 14, borderRadius: 7, backgroundColor: '#E8E9EC' }} />
              <View style={{ width: '55%', height: 12, borderRadius: 6, backgroundColor: '#F0F1F3' }} />
            </View>
          </View>
        </View>
      ))}
    </View>
  ) : error ? (
    <View style={[s.card, { backgroundColor: '#FFF1EF', borderColor: 'rgba(198,47,40,0.3)', padding: 16, gap: 10 }]} testID="pi-feed-error" accessibilityRole="alert">
      <Text style={{ fontSize: 16, fontWeight: '700', color: '#C62F28' }}>Could not load Pi feed</Text>
      <Text style={s.secondary}>{error}</Text>
      <Pressable onPress={load} style={{ alignSelf: 'flex-start', minHeight: 44, paddingHorizontal: 18, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }} accessibilityRole="button" testID="pi-feed-retry">
        <Text style={{ fontSize: 15, fontWeight: '700', color: '#111111' }}>Try again</Text>
      </Pressable>
    </View>
  ) : null;

  const areaTransit = areaListing ? transitForCard({
    lat: areaListing.raw?.latitude ?? areaListing.raw?.lat, lng: areaListing.raw?.longitude ?? areaListing.raw?.lng,
    coordinates: areaListing.raw?.coordinates, neighborhood: areaListing.raw?.neighborhood ?? null, transitInfo: areaListing.raw?.transit_info,
  }, myTransit) : null;

  const hideTurn = (tid: string) => setTurns((all) => all.map((x) => (x.id === tid ? { ...x, hidden: true } : x)));

  const topPick = areaListing;
  const topRaw: any = topPick?.raw ?? {};
  const topPlace = piSafeText(resolveBorough({ borough: topRaw.borough, zip: topRaw.zip_code, city: topRaw.city, neighborhood: topRaw.neighborhood }))
    ?? piSafeText(topRaw.neighborhood);
  const topLine = areaTransit?.view?.lines?.[0]?.line;
  const topDate = formatMoveInDateShort(topRaw.available_date ?? topRaw.availableDate ?? null);
  const topMeta = topPick ? [
    topPick.price ? topPick.price + (topPick.priceUnit ?? '') : null,
    topLine ? 'Near ' + topLine + ' train' : piSafeText(topRaw.neighborhood),
    topDate,
  ].filter(Boolean).join(' · ') : '';

  const feedChips: PiFeedChip[] = (isHost ? [
    'Who fits my room?',
    'How should I price my room?',
    'How do group requests work?',
  ].map((p) => ({ label: p, question: p })) : buildPiFeedChips({
    defaults: [
      'Rooms under $1,700 in Brooklyn',
      'Near the L or G train',
      'How do group applications work?',
    ],
    cards: visibleCards,
    ranked: starterPills,
    audience: starterAudience,
    frequency: intentFreq,
    browse: browseCtx,
  })).slice(0, 3);
  const pressFeedChip = (chip: PiFeedChip) => {
    if (chip.intro) { noteIntent('write_intro'); prefillIntro(); return; }
    if (chip.compareSaved) { chipPress('compare_saved'); return; }
    if (chip.refineFilters) { chipPress('refine_filters'); return; }
    void ask(chip.question, undefined, chip.label === chip.question ? undefined : chip.label);
  };

  return (
    <KeyboardAvoidingView style={s.root} behavior={Platform.OS === 'ios' ? 'padding' : undefined} testID="pi-daily-feed">
      <View style={[s.layout, isDesktop ? { flexDirection: 'row', justifyContent: 'center' } : null]}>
        <View style={[s.column, isDesktop ? s.columnDesktop : null]}>
          <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={[s.scroll, nativeSafe ? { paddingTop: insets.top + 8 } : null]} keyboardShouldPersistTaps="handled">
            <View style={s.header}>
              <View style={{ width: 40, height: 40, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }} testID="pi-header-mark" accessible={false}>
                <PiD3Mark />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[s.h1, width <= 340 ? { fontSize: 21, lineHeight: 25 } : null]} accessibilityRole="header">Pi daily feed</Text>
                <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: '#4A4F55' }]}>NYC picks & quick answers</Text>
              </View>
              <IconButton icon="more-horizontal" label="Pi options" onPress={() => setPiMenuOpen(true)} expanded={piMenuOpen} testID="pi-feed-menu" />
            </View>
            <ThreadMenu visible={piMenuOpen} onClose={() => setPiMenuOpen(false)} anchorTop={isDesktop ? 132 : 128 + insets.top} items={[{
              id: 'pi-settings', label: 'Pi settings', icon: 'settings', onPress: openPiSettings,
            }]} />

            {isHost ? <PiHostTopMatch userId={uid} listingContextId={listingContextId} /> : (
              <>
            {feedStatus}
            {!loading && !error && topPick ? (
              <View style={[d3Card, { backgroundColor: '#FFF1EF', borderColor: 'rgba(255,90,74,0.25)' }]} testID="pi-top-pick">
                <Text style={[BODY, { fontWeight: '800', fontSize: 16, color: '#111111' }]} accessibilityRole="header">{topPlace ? "Today's top pick in " + topPlace : "Today's top pick"}</Text>
                <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
                  <ListingPhoto uri={topPick.photoUrl} photos={topPick.photos} style={{ width: 76, height: 76, borderRadius: 12 }} accessibilityLabel={topPick.title + ' photo'} iconSize={22} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[BODY, { fontWeight: '700', fontSize: 16, color: '#111111' }]}>{topPick.title}</Text>
                    {topMeta ? <Text style={[BODY, { fontSize: 14, lineHeight: 20, color: '#4A4F55' }]}>{topMeta}</Text> : null}
                    <Pressable onPress={() => openPick(topPick)} style={{ alignSelf: 'flex-start' }} accessibilityRole="link" accessibilityLabel="View listing" testID="pi-top-pick-open">
                      <Text style={[BODY, { color: '#C62F28', fontWeight: '600', fontSize: 14, lineHeight: 20 }]}>View listing →</Text>
                    </Pressable>
                  </View>
                </View>
              </View>
            ) : null}
            {!loading && !error && !topPick ? (
              <View style={{ gap: 4 }} testID="pi-no-picks">
                <Text style={s.secondary}>Set your move details and Pi will pick a place for you each day.</Text>
                <Pressable onPress={openMoveDetails} style={{ alignSelf: 'flex-start' }} accessibilityRole="link" accessibilityLabel="Set move details" testID="pi-set-move-details">
                  <Text style={[BODY, { color: '#C62F28', fontWeight: '600', fontSize: 14, lineHeight: 20 }]}>Set move details</Text>
                </Pressable>
              </View>
            ) : null}

              </>
            )}

            <View style={d3Card} testID="pi-starter-pills">
              <Text style={[BODY, { fontWeight: '700', fontSize: 15, color: '#111111' }]}>Ask Pi anything about NYC housing</Text>
              <View style={s.pillWrap}>
                {feedChips.map((chip, i) => {
                  const prompt = chip.label;
                  return (
                  <Pressable key={prompt} onPress={() => pressFeedChip(chip)} disabled={asking} accessibilityRole="button" accessibilityLabel={prompt} testID={'pi-chip-d3-' + i}
                    style={{ minHeight: 36, maxWidth: '100%', paddingHorizontal: width <= 340 ? 10 : 14, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', backgroundColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 6 }}>
                    <Text style={[BODY, { fontSize: 14, fontWeight: '600', color: '#111111' }]}>{prompt}</Text>
                  </Pressable>
                  );
                })}
              </View>
            </View>

            {turns.length > 0 || asking ? (
              <View style={{ gap: 14 }} testID="pi-qa-thread">                  {turns.map((t) => t.role === 'user' ? (
                    <View key={t.id} style={[s.bubble, s.bubbleUser]} testID="pi-user-question"><Text style={[s.body, { color: '#111111' }]}>{t.text}</Text></View>
                  ) : (
                    <View key={t.id} style={{ gap: 8, alignItems: 'flex-start', width: '100%' }}>
                      <View style={[d3Card, { flexDirection: 'row', gap: 10, alignItems: 'flex-start', alignSelf: 'flex-start', maxWidth: '92%' }]} testID="pi-answer">
                        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}><SharedPiMark size={14} /></View>
                        {t.draft && !t.hidden ? (
                          <View style={s.draftCard} testID="pi-draft-card">
                            <Text style={s.tagText}>{PI_DRAFT_COPY.feedIntroTag}</Text>
                            <Text style={s.body}>{t.text}</Text>
                            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                              <Pressable onPress={() => { setDraft(t.text); setPrefilled(true); composerRef.current?.focus(); }} style={s.piBtn} accessibilityRole="button"><Text style={[s.btnText, { color: PI.onAmber }]}>Edit in message box</Text></Pressable>
                              <Pressable onPress={() => hideTurn(t.id)} style={s.secondaryBtn} accessibilityRole="button"><Text style={s.btnText}>Dismiss</Text></Pressable>
                            </View>
                            <Text style={s.meta}>{PI_PREFILL_NOTE}</Text>
                          </View>
                        ) : (
                          <View style={{ flexShrink: 1, minWidth: 0 }}><Text style={[BODY, { fontSize: 15, lineHeight: 22.5, color: '#111111' }]}>{t.text}</Text></View>
                        )}
                      </View>
                      {t.res?.filterDiff?.length && !t.hidden ? (
                        <View style={[s.draftCard, { marginLeft: 36, alignSelf: 'stretch' }]} testID="pi-filter-card">
                          <Text style={s.tagText}>Suggested filters · not applied</Text>
                          {t.res.filterDiff.map((f, i) => <Text key={i} style={s.secondary}>{`${f.filter.replace(/_/g, ' ')}: ${f.from ?? '—'} → ${f.to}`}</Text>)}
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                            <Pressable onPress={() => openExplore(true)} style={s.piBtn} accessibilityRole="button"><Text style={[s.btnText, { color: PI.onAmber }]}>Review in Places</Text></Pressable>
                            <Pressable onPress={() => hideTurn(t.id)} style={s.secondaryBtn} accessibilityRole="button"><Text style={s.btnText}>Dismiss</Text></Pressable>
                          </View>
                          <Text style={s.meta}>Pi only suggests. Nothing changes until you apply it.</Text>
                        </View>
                      ) : null}
                      {(t.cards ?? []).map((c) => <InlineCard key={`${c.kind}:${c.id}`} pick={c} onOpen={() => openPick(c)} />)}
                    </View>
                  ))}
                  {asking ? (
                    <View style={[d3Card, { flexDirection: 'row', gap: 10, alignItems: 'center', alignSelf: 'flex-start', maxWidth: '92%' }]}>
                      <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' }}><SharedPiMark size={14} /></View>
                      <Text style={s.secondary} accessibilityLiveRegion="polite">Pi is thinking…</Text>
                    </View>
                  ) : null}
              </View>
            ) : null}

          </ScrollView>

          {composer}
        </View>

      </View>

      <Modal visible={learningOpen} transparent animationType={isDesktop ? 'fade' : 'slide'} onRequestClose={() => setLearningOpen(false)}>
        <Pressable style={[s.scrim, { justifyContent: isDesktop ? 'center' : 'flex-end' }]} onPress={() => setLearningOpen(false)}>
          <Pressable onPress={() => {}} style={[s.sheet, isDesktop ? { width: 520, borderRadius: 16 } : { width: '100%', paddingBottom: insets.bottom + 16 }]} testID="pi-learning-sheet">
            <Text style={s.section} accessibilityRole="header">Pi learning</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <View style={[s.tag, learningOn ? { backgroundColor: '#FFE9E6' } : null]}><Text style={s.tagText} testID="pi-learning-status">{learningOn ? 'Currently on' : 'Currently off'}</Text></View>
              <Text style={s.chipText}>Pi learning is off by default</Text>
            </View>
            {uid ? <PiLearningSettingsToggle onChange={setLearningOn} /> : <Text style={s.secondary}>Sign in to change this setting.</Text>}
            <Pressable onPress={() => setLearningOpen(false)} style={s.cta} accessibilityRole="button" testID="pi-learning-done"><Text style={s.btnText}>Done</Text></Pressable>
          </Pressable>
        </Pressable>
      </Modal>
          <PiSummaryConsentModal
        visible={summaryModalOpen}
        initialChoice={summaryChoice}
        onDismissNotNow={handleDismissSummaryModal}
        onSaveChoice={handleSaveSummaryChoice}
      />
    </KeyboardAvoidingView>
  );
}

function PiD3Mark() {
  return <SharedPiMark size={16} />;
}

function InlineCard({ pick, onOpen }: { pick: PiDailyPick; onOpen: () => void }) {
  const kind = piCardKindLabel(pick.kind, pick.tag);
  const group = pick.kind === 'group' && pick.raw ? fromOpenListing(pick.raw) : null;
  return (
    <Pressable onPress={onOpen} style={s.inline} accessibilityRole="button" accessibilityLabel={`${kind}: ${pick.title}. Open details`} testID={`pi-inline-${pick.kind}`}>
      {group ? <G1Avatar m={group.members[0] ?? { id: pick.id, name: pick.title, photo: null }} size={64} radius={12} /> : (
        <ListingPhoto uri={pick.photoUrl} photos={pick.photos} style={[s.thumb, { width: 64, height: 64 }]} accessibilityLabel={`${pick.title} photo`} iconSize={20} />
      )}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[s.meta, { color: '#C62F28', fontWeight: '700' }]}>{kind}{pick.kind === 'roommate' && pick.score ? ` · ${Math.round(pick.score)}% Pi Match` : ''}</Text>
        <Text style={[s.cardTitle, { fontSize: 16, lineHeight: 20 }]} numberOfLines={1}>{pick.title}</Text>
        <Text style={s.meta} numberOfLines={1}>{[pick.price ? `${pick.price}${pick.priceUnit || ''}` : null, pick.neighborhood].filter(Boolean).join(' · ') || pick.why}</Text>
      </View>
      <Feather name="chevron-right" size={20} color={PI.muted} />
    </Pressable>
  );
}

function localChipFallback(chip: PiLiveChip | undefined, data: PiDailyFeedData | null): string {
  if (chip === 'compare_saved') {
    const n = data?.savedListingIds.length ?? 0;
    return n ? `You have ${n} saved listing${n === 1 ? '' : 's'}. Open Saved to compare rent, room type, move-in and lease terms side by side.` : 'You have no saved rooms yet. Save a few from Explore and Pi can compare them.';
  }
  if (chip === 'refine_filters') return 'Open Explore filters to adjust budget, neighborhoods, move-in date and room type. Try "Sorted by Fit" to order listings by your own budget, commute, size, move-in and amenities.';
  if (chip === 'write_intro') return PI_DRAFT_COPY.feedWriteIntro;
  return PI_DRAFT_COPY.feedFallback;
}

function pickCta(pick: PiDailyPick, interested: boolean): string {
  if (pick.kind === 'roommate') return interested ? 'Interest sent' : 'Message';
  if (pick.kind === 'group') return 'View group';
  return 'Message host';
}

function transitLines(pick: PiDailyPick): string[] {
  const raw = pick.raw ?? {};
  const lines = raw.transit_info?.lines ?? raw.transitLines ?? raw.trains ?? [];
  return Array.isArray(lines) ? lines.map((l: any) => String(l)).filter(Boolean).slice(0, 3) : [];
}


/** Dec 27 (Errol): Pi roommate picks show more about the person. Fair Housing: no gender, age, or occupation on Pi surfaces. */
function PiRoommateDetails({ pick }: { pick: PiDailyPick }) {
  const raw: any = pick.raw ?? {};
  const p: any = raw.profile ?? raw;
  const chips: string[] = [];
  const add = (label: string, v: any) => {
    if (v === null || v === undefined || v === '') return;
    const t = typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).replace(/_/g, ' ');
    const safe = piSafeText(label + ': ' + t.charAt(0).toUpperCase() + t.slice(1));
    if (safe && !chips.includes(safe)) chips.push(safe);
  };
  const moveIn = p.move_in_date ?? raw.move_in_date;
  if (moveIn) {
    const label = formatRoommateMoveIn(moveIn);
    if (label) chips.push(label);
  }
  const hoods: string[] = Array.isArray(p.preferred_neighborhoods) ? p.preferred_neighborhoods.filter((h: any) => typeof h === 'string') : [];
  if (hoods.length) { const h = piSafeText('Wants: ' + hoods.slice(0, 3).join(', ')); if (h) chips.push(h); }
  add('Cleanliness', p.cleanliness);
  add('Sleep', p.sleep_schedule);
  add('Noise', p.noise_tolerance);
  add('Smoking', p.smoking);
  add('Pets', p.pets_okay ?? p.pets);
  add('Guests', p.guest_policy ?? p.guests);
  for (const t of (Array.isArray(p.lifestyle_tags) ? p.lifestyle_tags : [])) { const safe = piSafeText(t); if (safe && !chips.includes(safe)) chips.push(safe); }
  const bio = piSafeText(p.bio ?? raw.bio);
  const whatIDo = piSafeText(p.what_i_do ?? raw.what_i_do);
  if (!chips.length && !bio && !whatIDo) return null;
  return (
    <View style={{ gap: 6, paddingHorizontal: 12, paddingBottom: 8 }} testID="pi-roommate-details">
      {whatIDo ? <Text style={s.secondary} numberOfLines={1}>{whatIDo}</Text> : null}
      {bio ? <Text style={s.secondary} numberOfLines={3}>{bio}</Text> : null}
      {chips.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {chips.slice(0, 9).map((c) => (
            <View key={c} style={{ backgroundColor: PI.surfaceMuted, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 }}>
              <Text style={{ fontSize: 14, fontWeight: '600', color: PI.text }}>{c}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

function PickCard({ pick, desktop, saved, interested, onOpen, onPrimary, onSave }: {
  pick: PiDailyPick; desktop: boolean; saved: boolean; interested: boolean; onOpen: () => void; onPrimary: () => void; onSave?: () => void;
}) {
  const cta = pickCta(pick, interested);
  const lines = pick.kind === 'listing' ? transitLines(pick) : [];
  const thumb = desktop ? 84 : 72;
  const raw: any = pick.raw ?? {};
  const prof: any = raw.profile ?? raw;
  const checked = pick.kind === 'roommate' && !!(raw.phone_verified || raw.identity_verified || prof.phone_verified || prof.identity_verified);
  const group = pick.kind === 'group' && pick.raw ? fromOpenListing(pick.raw) : null;
  const faces = group ? group.members.filter((m) => !m.anonymous).slice(0, 3) : [];
  return (
    <Pressable onPress={onOpen} style={s.card} accessibilityRole="button" accessibilityLabel={`${pick.tag}: ${pick.title}. Open details`} testID={`pi-pick-${pick.kind}`}>
      {desktop ? (
        <View style={s.pickHeader}>
          <View style={s.tag}><Text style={s.tagText}>{pick.tag}</Text></View>
          <View style={{ flex: 1 }} />
          {onSave ? (
            <Pressable onPress={onSave} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={saved ? 'Remove from saved' : 'Save listing'} accessibilityState={{ selected: saved }} testID="pi-pick-save">
              <SaveHeartIcon saved={saved} size={20} color={PI.text} />
            </Pressable>
          ) : <View style={{ width: 44 }} />}
        </View>
      ) : null}
      <View style={s.pickTop}>
        {pick.photoUrl || pick.kind !== 'group' ? (
          <ListingPhoto uri={pick.photoUrl} photos={pick.photos} style={[s.thumb, { width: thumb, height: thumb }]} accessibilityLabel={`${pick.title} photo`} iconSize={22} />
        ) : null}
        <View style={{ flex: 1, gap: 4 }}>
          {!desktop ? (
            <View style={s.tagRow}>
              <View style={s.tag}><Text style={s.tagText}>{pick.tag}</Text></View>
              {pick.neighborhood && !String(pick.title).toLowerCase().includes(String(pick.neighborhood).toLowerCase()) ? (
                <Text style={s.meta} numberOfLines={1}>{pick.neighborhood}</Text>
              ) : null}
            </View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={[s.cardTitle, { flexShrink: 1 }]} numberOfLines={2}>{pick.title}</Text>
            {checked ? <G1Check /> : null}
          </View>
          {pick.kind === 'roommate' && pick.score ? <View style={{ alignSelf: 'flex-start' }}><G1PiPill label={`${Math.round(pick.score)}% Pi Match`} /></View> : null}
          {group ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
              {faces.map((m) => <G1Avatar key={m.id} m={m} size={32} />)}
              {spotsLeft(group) > 0 ? <View style={[s.tag, { backgroundColor: '#FFE9E6' }]}><Text style={[s.tagText, { color: '#C62F28' }]}>{spotsLabel(group)}</Text></View> : null}
            </View>
          ) : null}
          {pick.price ? (
            <Text style={s.figure}>
              {pick.price}
              {pick.priceUnit ? <Text style={[s.meta, { textTransform: 'none' }]}> {pick.priceUnit}</Text> : null}
              {desktop && pick.neighborhood ? <Text style={s.meta}> · {pick.neighborhood}</Text> : null}
              {!desktop && pick.neighborhood && String(pick.title).toLowerCase().includes(String(pick.neighborhood).toLowerCase()) ? <Text style={s.meta}> · {pick.neighborhood}</Text> : null}
            </Text>
          ) : pick.neighborhood && desktop ? <Text style={s.meta}>{pick.neighborhood}</Text> : null}
          {lines.length ? (
            <View style={s.transitRow}>
              {lines.map((line) => {
                const c = getSubwayColor(line);
                return (
                  <View key={line} style={[s.bullet, { backgroundColor: c.bg }]}>
                    <Text style={[s.bulletText, { color: c.fg }]}>{line}</Text>
                  </View>
                );
              })}
            </View>
          ) : null}
        </View>
      </View>
      {pick.kind === 'roommate' ? <PiRoommateDetails pick={pick} /> : null}
      <View style={s.whyBox}><Text style={[s.why, desktop ? { fontSize: 16, lineHeight: 23 } : null]} numberOfLines={pick.kind === 'roommate' ? 4 : 2}><Text style={{ fontWeight: '700', color: '#C62F28' }}>Why you match: </Text>{enforcePiProximity(pick.why)}</Text></View>
      <View style={s.ctaRow}>
        <Pressable onPress={onPrimary} style={[s.cta, { flex: 1 }]} accessibilityRole="button" accessibilityLabel={cta} testID={`pi-pick-cta-${pick.kind}`}>
          {pick.kind === 'group' ? <UsersIcon size={20} color={PI.text} /> : <MessageIcon size={20} color={PI.text} />}
          <Text style={s.btnText}>{cta}</Text>
        </Pressable>
        {!desktop && onSave ? (
          <Pressable onPress={onSave} style={s.iconBtn} accessibilityRole="button" accessibilityLabel={saved ? 'Remove from saved' : 'Save listing'} accessibilityState={{ selected: saved }} testID="pi-pick-save">
            <SaveHeartIcon saved={saved} size={20} color={PI.text} />
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

function kindIcon(kind: PiActionCard['kind']) {
  if (kind === 'rent_split_proposal') return <SplitIcon size={20} color={PI.text} />;
  if (kind === 'swipe_filter_nudge') return <SlidersHorizontalIcon size={20} color={PI.text} />;
  if (kind === 'shared_habit_icebreaker') return <MessageIcon size={20} color={PI.text} />;
  return <TrainFrontIcon size={20} color={PI.text} />;
}

function ActionCard(props: {
  card: PiActionCard; state: CardState; error?: string; stack: boolean; learningOptIn: boolean;
  splitEdit: number[] | null; setSplitEdit: (v: number[] | null) => void;
  iceText: string | null; setIceText: (v: string | null) => void;
  iceEditing: boolean; setIceEditing: (v: boolean) => void;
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
        {kindIcon(c.kind)}
        <Text style={[s.tagText, { flex: 1 }]}>{c.label}</Text>
        <Pressable onPress={props.onDismiss} style={s.iconBtn} accessibilityRole="button" accessibilityLabel="Dismiss" testID={`pi-dismiss-${c.kind}`}>
          <XIcon size={20} color={PI.text} />
        </Pressable>
      </View>
      <Text style={s.cardTitle}>{c.title}</Text>
      <Text style={s.secondary}>{c.kind === 'nyc_beta_empty_rescue' && props.wholeOnly ? c.sub.replace(/for new rooms\.?/i, 'for new apartments.') : c.sub}</Text>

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
          {props.iceEditing ? (
            <TextInput
              value={props.iceText ?? c.icebreaker.starter}
              onChangeText={props.setIceText}
              multiline
              style={s.quoteInput}
              accessibilityLabel="Edit starter message"
              testID="pi-icebreaker-text"
            />
          ) : (
            <Text style={s.quoteText} testID="pi-icebreaker-text">{props.iceText ?? c.icebreaker.starter}</Text>
          )}
          <Pressable onPress={() => props.setIceEditing(!props.iceEditing)} style={s.editBtn} accessibilityRole="button" accessibilityLabel="Edit starter message">
            <PencilIcon size={18} color={PI.text} />
            <Text style={s.chipText}>{props.iceEditing ? 'Done' : 'Edit'}</Text>
          </Pressable>
        </View>
      ) : null}

      <View style={btnRow}>
        {c.kind === 'rent_split_proposal' ? (
          <>
            <Pressable onPress={props.onProposeSplit} disabled={busy || (!!props.splitEdit && sum !== c.split?.total)} style={[applied ? s.appliedBtn : s.piBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" testID="pi-propose-split">
              {applied ? <CheckIcon size={20} color={PI.success} /> : null}
              <Text style={[s.btnText, applied ? { color: PI.success } : { color: PI.onAmber }]}>{applied ? (c.groupId ? 'Added to group chat draft' : 'Split proposed') : 'Propose split'}</Text>
            </Pressable>
            <Pressable onPress={() => props.setSplitEdit(props.splitEdit ? null : c.split!.rows.map((r) => r.amount))} style={[s.secondaryBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button">
              <Text style={s.btnText}>{props.splitEdit ? 'Done adjusting' : 'Adjust'}</Text>
            </Pressable>
          </>
        ) : null}
        {c.kind === 'swipe_filter_nudge' ? (
          <>
            <Pressable onPress={props.onApplyNudge} disabled={busy || applied} style={[applied ? s.appliedBtn : s.piBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" accessibilityState={{ busy }} testID="pi-apply-filter">
              {busy ? <LoaderCircleIcon size={20} color={PI.onAmber} /> : applied ? <CheckIcon size={20} color={PI.success} /> : null}
              <Text style={[s.btnText, applied ? { color: PI.success } : { color: PI.onAmber }]}>{busy ? 'Applying…' : applied ? 'Filter applied' : 'Apply filter'}</Text>
            </Pressable>
            <Pressable onPress={props.onDismiss} style={[s.secondaryBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button"><Text style={s.btnText}>Keep current</Text></Pressable>
          </>
        ) : null}
        {c.kind === 'shared_habit_icebreaker' ? (
          <Pressable onPress={props.onUseIcebreaker} style={[applied ? s.appliedBtn : s.piBtn, { flex: 1 }]} accessibilityRole="button" accessibilityLabel="Use this opener in chat. It will not be sent." testID="pi-use-opener">
            {applied ? <CheckIcon size={20} color={PI.success} /> : <SendIcon size={20} color={PI.onAmber} />}
            <Text style={[s.btnText, applied ? { color: PI.success } : { color: PI.onAmber }]}>{applied ? 'Opener ready · nothing sent' : 'Use opener in chat'}</Text>
          </Pressable>
        ) : null}
        {c.kind === 'nyc_beta_empty_rescue' ? (
          <>
            <Pressable onPress={props.onWiden} style={[s.piBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" testID="pi-widen"><Text style={[s.btnText, { color: PI.onAmber }]}>Widen by 1 subway stop</Text></Pressable>
            <Pressable onPress={props.onAlertMe} disabled={busy || applied} style={[applied ? s.appliedBtn : s.secondaryBtn, { flex: props.stack ? undefined : 1 }]} accessibilityRole="button" accessibilityState={{ busy }}>
              {applied ? <CheckIcon size={20} color={PI.success} /> : <BellIcon size={20} color={PI.text} />}
              <Text style={[s.btnText, applied ? { color: PI.success } : null]}>{busy ? 'Saving…' : applied ? 'Alerts on' : (props.wholeOnly ? 'Alert me on new apartments' : 'Alert me on new rooms')}</Text>
            </Pressable>
          </>
        ) : null}
      </View>

      {c.kind === 'shared_habit_icebreaker' || (c.kind === 'rent_split_proposal' && c.groupId) ? <Text style={[s.meta, { marginTop: 8 }]} testID="pi-prefill-note">{PI_PREFILL_NOTE}</Text> : null}
      {c.kind === 'swipe_filter_nudge' ? <Text style={[s.meta, { marginTop: 8 }]} testID="pi-prefill-note">Pi only suggests. Nothing changes until you apply it.</Text> : null}
      {c.kind === 'swipe_filter_nudge' ? (
        <Pressable onPress={props.onPreferences} style={s.optIn} accessibilityRole="button" accessibilityLabel={props.learningOptIn ? 'Pi learning is on. Manage in Preferences' : 'Pi learning is off by default. Manage in Preferences'}>
          <SettingsIcon size={16} color={PI.muted} />
          <Text style={[s.chipText, { color: PI.muted, flexShrink: 1 }]}>{props.learningOptIn ? 'Pi learning is on · Manage in Preferences' : 'Pi learning is off by default · Manage in Preferences'}</Text>
        </Pressable>
      ) : null}
      {state === 'error' && props.error ? <Text style={[s.chipText, { color: PI.error, marginTop: 6 }]}>{props.error}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F2F3F5' },
  layout: { flex: 1, backgroundColor: '#F2F3F5' },
  column: { flex: 1, minWidth: 0, backgroundColor: '#F2F3F5' },
  top: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 8, gap: 10 },
  tabs: { flexDirection: 'row', gap: 4, padding: 4, borderRadius: 16, backgroundColor: '#FFFFFF', ...CARD_SHADOW },
  tab: { flex: 1, minWidth: 0, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  tabOn: { backgroundColor: '#FFE9E6', borderWidth: 1, borderColor: '#FF5A4A', borderRadius: 999 },
  tabText: { ...BODY, fontSize: 14, lineHeight: 17, fontWeight: '700', color: '#4A4F55', textAlign: 'center' },
  photo: { width: '100%', borderRadius: 16, backgroundColor: '#FFE9E6' },
  greeting: { ...DISPLAY, fontSize: 26, lineHeight: 32, fontWeight: '800', color: '#111111', textAlign: 'center' },
  heroComposer: { backgroundColor: '#FFFFFF', borderRadius: 20, padding: 12, borderWidth: 2, borderColor: '#FF5A4A', ...CARD_SHADOW },
  pillWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 10, marginLeft: 36, padding: 10, borderRadius: 16, backgroundColor: '#FFFFFF', ...CARD_SHADOW },
  draftCard: { flex: 1, minWidth: 0, gap: 10, padding: 12, borderRadius: 16, borderWidth: 2, borderColor: '#FF5A4A', backgroundColor: '#FFFFFF' },
  areaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 12, borderRadius: 12, backgroundColor: PI.bg },
  scrim: { flex: 1, backgroundColor: 'rgba(17,17,17,0.5)', alignItems: 'center' },
  sheet: { maxWidth: '100%', backgroundColor: '#FFFFFF', padding: 20, gap: 12, borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  whyBox: { marginHorizontal: 12, marginBottom: 6, padding: 10, borderRadius: 12, backgroundColor: '#FFE9E6' },
  columnDesktop: { width: '100%', maxWidth: 760, flexGrow: 0, flexBasis: '100%' },
  scroll: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  h1: { ...DISPLAY, fontSize: 24, lineHeight: 29, fontWeight: '800', color: '#111111' },
  meta: { ...MONO, fontSize: 14, lineHeight: 18, fontWeight: '500', color: PI.muted },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 8, gap: 8 },
  section: { ...DISPLAY, fontSize: 18, lineHeight: 22, fontWeight: '800', color: PI.text },
  center: { alignItems: 'center', padding: 24, gap: 8 },
  card: { backgroundColor: PI.surface, borderRadius: 16, ...CARD_SHADOW },
  pickHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  pickTop: { flexDirection: 'row', gap: 12, padding: 12, paddingBottom: 6 },
  thumb: { borderRadius: 14, overflow: 'hidden' },
  tagRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  tag: { backgroundColor: PI.surfaceMuted, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { ...MONO, fontSize: 14, lineHeight: 18, fontWeight: '700', color: PI.text },
  cardTitle: { ...DISPLAY, fontSize: 18, lineHeight: 22, fontWeight: '800', color: PI.text },
  figure: { ...MONO, fontSize: 18, lineHeight: 22, fontWeight: '700', color: PI.text },
  why: { ...BODY, fontSize: 15, lineHeight: 21, color: PI.text },
  secondary: { ...BODY, fontSize: 15, lineHeight: 21, color: PI.muted },
  body: { ...BODY, fontSize: 16, lineHeight: 24, color: PI.text },
  ctaRow: { flexDirection: 'row', gap: 8, padding: 12, paddingTop: 4 },
  cta: { minHeight: 44, borderRadius: 999, backgroundColor: PI.action, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 12 },
  iconBtn: { width: 44, height: 44, borderRadius: 999, alignItems: 'center', justifyContent: 'center', backgroundColor: PI.surfaceMuted },
  btnText: { ...BODY, fontSize: 16, lineHeight: 20, fontWeight: '600', color: PI.text, textAlign: 'center' },
  piBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 999, backgroundColor: PI.amber, borderWidth: 1, borderColor: PI.badgeBorder, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  secondaryBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 999, backgroundColor: PI.surfaceMuted, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  appliedBtn: { minHeight: 48, paddingHorizontal: 16, borderRadius: 999, backgroundColor: PI.surface, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  actionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  table: { marginTop: 10, borderRadius: 12, overflow: 'hidden', backgroundColor: PI.bg },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 10, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: PI.border },
  splitInput: { width: 90, height: 44, borderRadius: 12, paddingHorizontal: 8, fontSize: 16, color: PI.text, textAlign: 'right', backgroundColor: PI.surface },
  quote: { backgroundColor: PI.bg, marginTop: 10, paddingHorizontal: 10, paddingVertical: 6, flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 12 },
  quoteInput: { ...BODY, flex: 1, fontSize: 16, lineHeight: 23, color: PI.text, minHeight: 44 },
  quoteText: { ...BODY, flex: 1, fontSize: 16, lineHeight: 23, color: PI.text },
  editBtn: { minWidth: 44, minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  optIn: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, marginTop: 4 },
  undoRow: { minHeight: 44, backgroundColor: PI.surface, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 16, ...CARD_SHADOW },
  bubble: { padding: 10, maxWidth: '92%', borderRadius: 16 },
  bubbleUser: { alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: '#FFF1EF', paddingHorizontal: 14, paddingVertical: 10 },
  bubblePi: { flexShrink: 1, alignSelf: 'flex-start', backgroundColor: PI.surface, ...CARD_SHADOW },
  composer: { backgroundColor: PI.surface, paddingHorizontal: 16, paddingTop: 10, paddingBottom: 8, maxWidth: '100%', overflow: 'hidden', borderTopLeftRadius: 16, borderTopRightRadius: 16, ...CARD_SHADOW },
  chip: { minHeight: 44, maxWidth: '100%', paddingHorizontal: 12, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FF5A4A' },
  chipText: { ...BODY, fontSize: 14, lineHeight: 18, fontWeight: '600', color: PI.text },
  inputRow: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%', minWidth: 0 },
  input: { ...BODY, flex: 1, minWidth: 0, height: 48, paddingHorizontal: 12, borderRadius: 16, backgroundColor: PI.bg, fontSize: 16, color: PI.text },
  send: { width: 44, height: 44, borderRadius: 12, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  attrib: { ...MONO, fontSize: 14, lineHeight: 18, color: PI.muted, textAlign: 'right', marginTop: 6 },
  rail: { width: 320, alignSelf: 'flex-start', padding: 16, gap: 10, backgroundColor: PI.surface, borderRadius: 16, margin: 12, ...CARD_SHADOW },
  railPrompt: { minHeight: 44, borderRadius: 999, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#FF5A4A' },
  railPromptText: { ...BODY, flex: 1, fontSize: 15, lineHeight: 21, color: PI.text },
  note: { backgroundColor: PI.amberTint, padding: 10, borderRadius: 16 },
  legal: { ...BODY, fontSize: 14, lineHeight: 20, color: PI.muted },
  transitRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  bullet: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  bulletText: { ...MONO, fontSize: 14, lineHeight: 18, fontWeight: '700' },
});
