/**
 * QuickMatchQuestionModal + QuickMatchQuestionPrompt (Dec 28 2026).
 * Short post-signup pop-up that asks ONE matching / lifestyle question at a time while an onboarded renter browses
 * Rooms / Places (Explore) or Roommates. Bottom sheet on mobile web, iOS and Android; compact centered modal on desktop web.
 * Rules live in utils/quickMatchQuestions.ts.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, View, Text, Pressable, StyleSheet, Platform, ActivityIndicator, useWindowDimensions } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Feather } from './VectorIcons';
import { useAuth } from '../contexts/AuthContext';
import { getMyProfile, updateProfile } from '../services/profileService';
import { resetMyApartmentFitCache } from '../hooks/useMyApartmentFit';
import { getCachedPiSkipSignals } from '../utils/piMatchmaker';
import {
  QUICK_MATCH_MAX_PER_POPUP,
  QUICK_MATCH_TOTAL,
  getQuickMatchActivity,
  notifyQuickMatchAnswerSaved,
  quickMatchQuestionNumber,
  subscribeQuickMatchActivity,
  buildQuickMatchSnapshot,
  claimQuickMatchPrompt,
  evaluateQuickMatchTrigger,
  getNextQuickMatchQuestion,
  selectNextPiQuestion,
  quickMatchAnsweredAtKey,
  quickMatchDismissKey,
  quickMatchLocalAnswersKey,
  quickMatchLocalPreferencePatch,
  quickMatchProfileUpdate,
  quickMatchSessionKey,
  releaseQuickMatchPrompt,
  setQuickMatchPromptActive,
  type QuickMatchQuestion,
  type QuickMatchQuestionId,
  type QuickMatchSnapshot,
} from '../utils/quickMatchQuestions';

const CORAL = '#FF5A4A';
const INK = '#111111';
const INK2 = '#4A4F55';
const SURFACE = '#F2F3F5';
const LINE = '#E5E7EB';

// In-memory session marker (native has no sessionStorage); web also uses sessionStorage so a reload in the same tab counts.
const sessionShown = new Set<string>();

function readSessionShown(userId: string): boolean {
  if (sessionShown.has(userId)) return true;
  if (Platform.OS === 'web') {
    try { return (globalThis as any).sessionStorage?.getItem(quickMatchSessionKey(userId)) === '1'; } catch { return false; }
  }
  return false;
}
function markSessionShown(userId: string): void {
  sessionShown.add(userId);
  if (Platform.OS === 'web') {
    try { (globalThis as any).sessionStorage?.setItem(quickMatchSessionKey(userId), '1'); } catch { /* ignore */ }
  }
}

async function readLocalAnswers(userId: string): Promise<Partial<Record<QuickMatchQuestionId, string>>> {
  try {
    const raw = await AsyncStorage.getItem(quickMatchLocalAnswersKey(userId));
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch { return {}; }
}

export interface QuickMatchQuestionModalProps {
  visible: boolean;
  question: QuickMatchQuestion | null;
  /** How many answers were saved in this pop-up so far. */
  answeredInPopup: number;
  /** 1-based position in the 24-question library. */
  questionNumber?: number;
  /** Short warm personalized Pi intro line. */
  piIntro?: string;
  /** True when another unanswered question remains after the current one. */
  hasMore: boolean;
  saving: boolean;
  error?: string | null;
  saved: boolean;
  onAnswer: (value: string) => void;
  onAnswerOneMore: () => void;
  onClose: (reason: 'skip' | 'done') => void;
}

export function QuickMatchQuestionModal({
  visible, question, answeredInPopup, questionNumber, piIntro, hasMore, saving, error, saved, onAnswer, onAnswerOneMore, onClose,
}: QuickMatchQuestionModalProps) {
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 768;
  if (!visible || !question) return null;
  const canOfferMore = saved && hasMore && answeredInPopup < QUICK_MATCH_MAX_PER_POPUP;

  return (
    <Modal visible={visible} transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={() => onClose(saved ? 'done' : 'skip')}>
      <View style={[st.overlay, desktop ? st.overlayDesktop : st.overlaySheet]} testID="quick-match-overlay">
        <View
          style={[st.card, desktop ? st.cardDesktop : st.cardSheet]}
          testID={desktop ? 'quick-match-modal-desktop' : 'quick-match-modal-sheet'}
          accessibilityViewIsModal
        >
          {!desktop ? <View style={st.grabber} /> : null}
          <Pressable
            onPress={() => onClose(saved ? 'done' : 'skip')}
            style={st.closeBtn}
            accessibilityRole="button"
            accessibilityLabel="Close"
            hitSlop={8}
            testID="quick-match-close"
          >
            <Feather name="x" size={18} color={INK2} />
          </Pressable>

          <View style={st.kickerRow}>
            <View style={st.kickerIcon}>
              <Feather name="zap" size={14} color={CORAL} />
            </View>
            <Text style={st.kicker} testID="quick-match-progress">{`Tune your matches · ${questionNumber ?? quickMatchQuestionNumber(question.id)} of ${QUICK_MATCH_TOTAL}`}</Text>
          </View>

          {saved ? (
            <View style={st.savedWrap} testID="quick-match-saved">
              <View style={st.savedIcon}>
                <Feather name="check-circle" size={28} color={CORAL} />
              </View>
              <Text style={st.savedTitle}>Saved — refining your matches</Text>
              <Text style={st.savedSub}>
                {canOfferMore ? 'One more quick answer makes your matches even sharper.' : 'Thanks! You can update these anytime from your profile.'}
              </Text>
              {canOfferMore ? (
                <Pressable onPress={onAnswerOneMore} style={st.primaryBtn} accessibilityRole="button" testID="quick-match-one-more">
                  <Text style={st.primaryText}>Answer one more</Text>
                  <Feather name="arrow-right" size={16} color="#FFFFFF" />
                </Pressable>
              ) : null}
              <Pressable onPress={() => onClose('done')} accessibilityRole="button" testID="quick-match-done">
                <Text style={st.skipText}>{canOfferMore ? 'Done for now' : 'Done'}</Text>
              </Pressable>
            </View>
          ) : (
            <>
              {piIntro ? <Text style={st.piIntro} testID="quick-match-pi-intro">{piIntro}</Text> : null}
              <View style={st.questionRow}>
                <Feather name={question.icon} size={20} color={INK} />
                <Text style={st.question} testID="quick-match-question">{question.prompt}</Text>
              </View>
              <View style={st.chips}>
                {question.options.map((o) => (
                  <Pressable
                    key={o.value}
                    onPress={() => onAnswer(o.value)}
                    disabled={saving}
                    accessibilityRole="button"
                    accessibilityLabel={o.label}
                    testID={`quick-match-option-${question.id}-${o.value}`}
                    style={({ pressed }) => [st.chip, pressed ? st.chipPressed : null, saving ? { opacity: 0.6 } : null]}
                  >
                    <Feather name={o.icon} size={16} color={INK} />
                    <Text style={st.chipText}>{o.label}</Text>
                  </Pressable>
                ))}
              </View>
              {saving ? (
                <View style={st.savingRow}>
                  <ActivityIndicator size="small" color={CORAL} />
                  <Text style={st.savingText}>Saving…</Text>
                </View>
              ) : null}
              {error ? <Text style={st.error} testID="quick-match-error">{error}</Text> : null}
              <Pressable onPress={() => onClose('skip')} accessibilityRole="button" testID="quick-match-skip" style={st.skipBtn}>
                <Text style={st.skipText}>Skip for now</Text>
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}

/**
 * Drop-in controller: decides when to show the pop-up on a browsing screen and saves answers.
 * Safe to mount on several screens; only the focused, first-claiming instance shows it.
 */
export function QuickMatchQuestionPrompt({ surface, isLiveInHost }: { surface: 'roommates' | 'explore' | 'host_renters'; isLiveInHost?: boolean }) {
  const { user, applyLocalProfileData } = useAuth() as any;
  const focused = useIsFocused();
  const ownerId = useRef(`${surface}-${Math.random().toString(36).slice(2)}`).current;
  const [visible, setVisible] = useState(false);
  const [question, setQuestion] = useState<QuickMatchQuestion | null>(null);
  const [piIntro, setPiIntro] = useState<string>('');
  const [snapshot, setSnapshot] = useState<QuickMatchSnapshot | null>(null);
  const [dealbreakers, setDealbreakers] = useState<unknown>(null);
  const [handled, setHandled] = useState<QuickMatchQuestionId[]>([]);
  const [answeredInPopup, setAnsweredInPopup] = useState(0);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const checkedForUser = useRef<string | null>(null);
  const [activityTick, setActivityTick] = useState(0);
  useEffect(() => subscribeQuickMatchActivity(() => setActivityTick((t) => t + 1)), []);

  const userId: string | undefined = user?.id;

  useEffect(() => {
    if (!focused || !userId) return;
    if (checkedForUser.current === userId) return;
    // Earned trigger: never on first load. Wait for the 3rd Roommates swipe or 2 distinct Places listings viewed / saved.
    const act = getQuickMatchActivity();
    if (act.swipes < 3 && act.listings < 2) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || !claimQuickMatchPrompt(ownerId)) return;
      checkedForUser.current = userId;
      try {
        const [dismissedAt, answeredAt, localAnswers, profile] = await Promise.all([
          AsyncStorage.getItem(quickMatchDismissKey(userId)).catch(() => null),
          AsyncStorage.getItem(quickMatchAnsweredAtKey(userId)).catch(() => null),
          readLocalAnswers(userId),
          getMyProfile(userId).catch(() => null),
        ]);
        if (cancelled) { releaseQuickMatchPrompt(ownerId); return; }
        const row = (profile as any)?.profile ?? null;
        const snap = buildQuickMatchSnapshot(user, row, localAnswers);
        const a = getQuickMatchActivity();
        const decision = evaluateQuickMatchTrigger({
          user,
          snapshot: snap,
          dismissedAt,
          answeredAt,
          shownThisSession: readSessionShown(userId),
          swipes: a.swipes,
          listings: a.listings,
          isLiveInHost,
          skipSignals: getCachedPiSkipSignals(userId),
        });
        if (!decision.show || !decision.question) {
          releaseQuickMatchPrompt(ownerId);
          if (decision.reason === 'not_earned') checkedForUser.current = null;
          return;
        }
        setDealbreakers(row?.dealbreakers ?? user?.profileData?.dealbreakers ?? null);
        setSnapshot(snap);
        setQuestion(decision.question);
        setPiIntro(decision.piIntro || '');
        setHandled([]);
        setAnsweredInPopup(0);
        setSaved(false);
        setError(null);
        setVisible(true);
        setQuickMatchPromptActive(true);
        markSessionShown(userId);
      } catch {
        releaseQuickMatchPrompt(ownerId);
      }
    }, 600);
    return () => { cancelled = true; clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focused, userId, activityTick]);

  useEffect(() => () => {
    releaseQuickMatchPrompt(ownerId);
  }, [ownerId]);

  const close = useCallback(async (reason: 'skip' | 'done') => {
    setVisible(false);
    setQuickMatchPromptActive(false);
    releaseQuickMatchPrompt(ownerId);
    if (!userId) return;
    try {
      if (reason === 'skip') await AsyncStorage.setItem(quickMatchDismissKey(userId), new Date().toISOString());
      else await AsyncStorage.setItem(quickMatchAnsweredAtKey(userId), new Date().toISOString());
    } catch { /* ignore */ }
  }, [ownerId, userId]);

  const onAnswer = useCallback(async (value: string) => {
    if (!question || !userId || saving) return;
    setSaving(true);
    setError(null);
    try {
      const payload = quickMatchProfileUpdate(question.id, value, dealbreakers);
      if (payload) {
        await updateProfile(userId, payload as any);
        if (payload.dealbreakers) setDealbreakers(payload.dealbreakers);
      }
      const local = await readLocalAnswers(userId);
      const nextLocal = { ...local, [question.id]: value };
      await AsyncStorage.setItem(quickMatchLocalAnswersKey(userId), JSON.stringify(nextLocal)).catch(() => undefined);
      const patch = quickMatchLocalPreferencePatch(question.id, value);
      const nextDealbreakers = payload?.dealbreakers;
      if (typeof applyLocalProfileData === 'function') {
        try {
          await applyLocalProfileData({
            ...(nextDealbreakers ? { dealbreakers: nextDealbreakers } : {}),
            preferences: { ...(user?.profileData?.preferences ?? {}), ...patch },
          });
        } catch { /* local mirror only */ }
      }
      // Places fit cache re-reads the saved row; Roommates decks refetch and re-rank on the saved event.
      try { resetMyApartmentFitCache(); } catch { /* ignore */ }
      notifyQuickMatchAnswerSaved();
      setSnapshot((prev) => (prev ? { ...prev, localAnswers: nextLocal } : prev));
      setHandled((prev) => [...prev, question.id]);
      setAnsweredInPopup((n) => n + 1);
      setSaved(true);
    } catch (e: any) {
      setError(e?.message || 'Could not save that answer. Please try again.');
    } finally {
      setSaving(false);
    }
  }, [question, userId, saving, dealbreakers, applyLocalProfileData, user]);

  const onAnswerOneMore = useCallback(() => {
    if (!snapshot) return;
    const picked = selectNextPiQuestion({
      snapshot,
      skipIds: handled,
      skipSignals: getCachedPiSkipSignals(userId),
      piChatLearningOptIn: user?.piChatLearningOptIn === true || user?.pi_chat_learning_opt_in === true,
      isLiveInHost,
    });
    if (!picked.question) { void close('done'); return; }
    setQuestion(picked.question);
    setPiIntro(picked.piIntro);
    setSaved(false);
    setError(null);
  }, [snapshot, handled, close, userId, user, isLiveInHost]);

  if (!visible || !question) return null;
  const hasMore = !!snapshot && !!getNextQuickMatchQuestion(snapshot, handled);
  return (
    <QuickMatchQuestionModal
      visible={visible}
      question={question}
      answeredInPopup={answeredInPopup}
      questionNumber={quickMatchQuestionNumber(question.id)}
      piIntro={piIntro}
      hasMore={hasMore}
      saving={saving}
      error={error}
      saved={saved}
      onAnswer={(v) => { void onAnswer(v); }}
      onAnswerOneMore={onAnswerOneMore}
      onClose={(r) => { void close(r); }}
    />
  );
}

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)' },
  overlaySheet: { justifyContent: 'flex-end' },
  overlayDesktop: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  card: { backgroundColor: '#FFFFFF', padding: 24, paddingTop: 20 },
  cardSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 32, width: '100%' as any },
  cardDesktop: {
    borderRadius: 20, width: '100%' as any, maxWidth: 440,
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 20px 50px rgba(17,17,17,0.18)' } as any) : {}),
  },
  grabber: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#D1D5DB', marginBottom: 12 },
  closeBtn: {
    position: 'absolute', top: 12, right: 12, width: 36, height: 36, borderRadius: 18,
    alignItems: 'center', justifyContent: 'center', backgroundColor: SURFACE, zIndex: 2,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  kickerRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14, marginTop: 4 },
  kickerIcon: { backgroundColor: '#FFE9E6', borderRadius: 8, padding: 6 },
  kicker: { color: CORAL, fontWeight: '700', fontSize: 12, letterSpacing: 0.6 },
  piIntro: { color: INK2, fontSize: 13, lineHeight: 18, marginBottom: 8 },
  questionRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 16, paddingRight: 32 },
  question: { flex: 1, fontSize: 19, fontWeight: '700', color: INK, lineHeight: 26 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: {
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, paddingHorizontal: 14,
    borderRadius: 999, borderWidth: 1, borderColor: LINE, backgroundColor: SURFACE, minHeight: 44,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  chipPressed: { borderColor: CORAL, backgroundColor: '#FFE9E6' },
  chipText: { fontSize: 14, fontWeight: '600', color: INK },
  savingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 12 },
  savingText: { color: INK2, fontSize: 13 },
  error: { color: '#B42318', fontSize: 13, marginTop: 12 },
  skipBtn: { alignSelf: 'center', marginTop: 18, paddingVertical: 8, paddingHorizontal: 12 },
  skipText: { color: INK2, fontSize: 14, fontWeight: '600', marginTop: 12, textAlign: 'center' },
  savedWrap: { alignItems: 'center', paddingTop: 4 },
  savedIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  savedTitle: { fontSize: 18, fontWeight: '800', color: INK, textAlign: 'center' },
  savedSub: { fontSize: 14, color: INK2, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  primaryBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: CORAL,
    borderRadius: 14, paddingVertical: 14, width: '100%' as any, marginTop: 18,
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  primaryText: { color: '#FFFFFF', fontWeight: '700', fontSize: 15 },
});

export default QuickMatchQuestionPrompt;
