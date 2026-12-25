import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Button, Sub } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { sendAIMessage, askAIAboutProfile, createSessionId, loadConversationHistory } from '../../utils/aiService';
import { parseInlineBold } from '../../utils/inlineMarkdown';
import { PiBadge } from '../../components/ui/PiBadge';
import { withRenterGate } from '../../components/renterPaywall/RenterGate';

type Msg = { id: string; me: boolean; body: string; time: string; suggestions?: string[]; pending?: boolean };
type RecentChat = { sessionId: string; snippet: string; updatedAt: string };

const STARTER_SUGGESTIONS = [
  'Walk me through my top matches',
  'Why this match?',
  'Find me cheaper options',
];

const SUGGESTIONS = [
  { e: '🏠', l: 'Find me a 2BR in Crown Heights under $2k' },
  { e: '🤝', l: 'Who are my top matches this week?' },
  { e: '💸', l: 'Is this listing fairly priced?' },
  { e: '📍', l: 'Tell me about Bed-Stuy at night' },
  { e: '🧠', l: 'Why was my top match a 98%?' },
  { e: '✨', l: 'Plan my apartment search this month' },
];

const fmtTime = (d: Date) => d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const relTime = (iso: string) => {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.floor(ms / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'yesterday' : `${d}d ago`;
};

function WebAIAssistantScreenInner() {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const userName = (user as any)?.full_name?.split(' ')[0] || (user as any)?.fullName?.split(' ')[0] || 'there';

  const [sessionId, setSessionId] = useState<string>('');
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [aboutUserId, setAboutUserId] = useState<string | null>(() => (typeof route?.params?.aboutUserId === 'string' && route.params.aboutUserId.trim() ? route.params.aboutUserId.trim() : null));
  const [draft, setDraft] = useState<string>(() => (typeof route?.params?.initialPrompt === 'string' ? route.params.initialPrompt : ''));
  useEffect(() => {
    if (typeof route?.params?.initialPrompt === 'string' && route.params.initialPrompt.trim()) {
      setDraft(route.params.initialPrompt);
    }
    if (typeof route?.params?.aboutUserId === 'string' && route.params.aboutUserId.trim()) {
      setAboutUserId(route.params.aboutUserId.trim());
    }
  }, [route?.params?.initialPrompt, route?.params?.aboutUserId]);
  const [sending, setSending] = useState(false);
  const [recents, setRecents] = useState<RecentChat[]>([]);
  const [remaining, setRemaining] = useState<number | null>(null);
  const [plan, setPlan] = useState<string>('free');
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const activeSessionRef = useRef<string>('');

  const greet = useCallback(() => ({
    id: 'greet',
    me: false,
    time: fmtTime(new Date()),
    body: `Hey ${userName}! I'm Pi, your AI matchmaker. I can walk you through your top matches, weigh in on listings, or talk neighborhoods. What's on your mind?`,
    suggestions: STARTER_SUGGESTIONS,
  }), [userName]);

  const loadRecents = useCallback(async () => {
    if (!user?.id) return;
    const { data } = await supabase
      .from('ai_conversations')
      .select('session_id, content, role, created_at')
      .eq('user_id', user.id)
      .eq('role', 'user')
      .order('created_at', { ascending: false })
      .limit(40);
    if (!data) return;
    const seen = new Set<string>();
    const out: RecentChat[] = [];
    for (const row of data as any[]) {
      if (seen.has(row.session_id)) continue;
      seen.add(row.session_id);
      out.push({
        sessionId: row.session_id,
        snippet: (row.content as string).slice(0, 60),
        updatedAt: row.created_at,
      });
      if (out.length >= 8) break;
    }
    setRecents(out);
  }, [user?.id]);

  const openSession = useCallback(async (sid: string) => {
    activeSessionRef.current = sid;
    setSessionId(sid);
    setAboutUserId(null);
    setError(null);
    const history = await loadConversationHistory(sid);
    if (activeSessionRef.current !== sid) return;
    if (history.length === 0) {
      setMsgs([greet()]);
    } else {
      setMsgs(history.map((h) => ({
        id: h.id,
        me: h.role === 'user',
        body: h.content,
        time: fmtTime(h.createdAt),
      })));
    }
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: false }), 50);
  }, [greet]);

  useEffect(() => {
    if (!user?.id) return;
    const sid = createSessionId();
    activeSessionRef.current = sid;
    setSessionId(sid);
    setMsgs([greet()]);
    loadRecents();
  }, [user?.id, greet, loadRecents]);

  const newChat = () => {
    const sid = createSessionId();
    activeSessionRef.current = sid;
    setSessionId(sid);
    setAboutUserId(null);
    setMsgs([greet()]);
    setError(null);
  };

  const send = async (text?: string) => {
    const body = (text ?? draft).trim();
    if (!body || sending || !user?.id || !sessionId) return;
    setError(null);
    setDraft('');

    const sidAtSend = sessionId;
    const userMsg: Msg = { id: `u-${Date.now()}`, me: true, body, time: fmtTime(new Date()) };
    const replyId = `a-${Date.now() + 1}`;
    const replyMsg: Msg = { id: replyId, me: false, body: '', time: fmtTime(new Date()), pending: true };
    setMsgs((prev) => [...prev, userMsg, replyMsg]);
    setSending(true);
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 30);

    try {
      if (aboutUserId) {
        const historyForApi = msgs
          .filter((m) => m.id !== 'greet' && !m.pending && m.body)
          .map((m) => ({ role: (m.me ? 'user' : 'assistant') as 'user' | 'assistant', content: m.body }));
        const profileRes = await askAIAboutProfile(aboutUserId, body, historyForApi, 'roommate_detail');
        if (activeSessionRef.current !== sidAtSend) return;
        setMsgs((prev) =>
          prev.map((m) => (m.id === replyId ? { ...m, body: profileRes.reply, pending: false } : m)),
        );
        scrollRef.current?.scrollToEnd({ animated: false });
        return;
      }
      await sendAIMessage(
        body,
        sidAtSend,
        (chunk) => {
          if (activeSessionRef.current !== sidAtSend) return;
          setMsgs((prev) =>
            prev.map((m) => (m.id === replyId ? { ...m, body: m.body + chunk, pending: false } : m)),
          );
          scrollRef.current?.scrollToEnd({ animated: false });
        },
        (rem, p) => {
          if (activeSessionRef.current !== sidAtSend) return;
          setRemaining(rem);
          setPlan(p);
          if (rem === 0 || p === 'limit') setError('limit');
        },
      );
      if (activeSessionRef.current === sidAtSend) loadRecents();
    } catch (e: any) {
      if (activeSessionRef.current !== sidAtSend) return;
      const errBody = e?.message || '';
      const isLimit = /limit|429/i.test(errBody);
      setMsgs((prev) =>
        prev.map((m) =>
          m.id === replyId
            ? {
                ...m,
                body:
                  errBody ||
                  (isLimit
                    ? "You've hit today's free question limit. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99. You can also come back tomorrow."
                    : "I'm having a bit of trouble connecting right now. Try sending your message again in a moment."),
                pending: false,
              }
            : m,
        ),
      );
      if (isLimit) setError('limit');
    } finally {
      setSending(false);
    }
  };

  const isFree = plan === 'free' || plan === 'basic';
  const limitNote =
    remaining === null
      ? null
      : isFree
        ? `${Math.max(remaining, 0)} of 5 free questions left today`
        : `${Math.max(remaining, 0)} questions left today`;

  return (
    <View style={s.layout}>
      <View style={s.sideRail}>
        <ScrollView contentContainerStyle={{ padding: 20 }}>
          <View style={s.piHeader}>
            <View style={s.piAvatar}><PiBadge size={32} mode="light" /></View>
            <View>
              <Text style={s.piName}>Pi</Text>
              <Text style={s.piSub}>Your AI matchmaker</Text>
            </View>
          </View>

          <Pressable onPress={newChat} style={s.newChatBtn}>
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>+ New chat</Text>
          </Pressable>

          <Text style={s.sectionLabel}>RECENT CHATS</Text>
          {recents.length === 0 ? (
            <Text style={{ fontSize: 12, color: C.ink4, paddingHorizontal: 12 }}>
              Your past Pi chats will show up here.
            </Text>
          ) : (
            recents.map((r) => (
              <Pressable
                key={r.sessionId}
                onPress={() => openSession(r.sessionId)}
                style={[s.recentRow, r.sessionId === sessionId && { backgroundColor: C.primaryLight }]}
              >
                <Text
                  style={{
                    fontSize: 13,
                    color: r.sessionId === sessionId ? C.primaryDark : C.ink2,
                    fontWeight: '600',
                  }}
                  numberOfLines={1}
                >
                  {r.snippet}
                </Text>
                <Text style={{ fontSize: 11, color: C.ink4, marginTop: 2 }}>{relTime(r.updatedAt)}</Text>
              </Pressable>
            ))
          )}

          {isFree ? (
            <View style={s.upgradeMini}>
              <Text style={{ fontWeight: '800', color: C.primaryDark, fontSize: 13, marginBottom: 4 }}>
                {limitNote ?? 'Upgrade to Premium'}
              </Text>
              <Sub style={{ fontSize: 12, marginBottom: 10 }}>Get 50 Pi questions a day on Plus</Sub>
              <Button label="Upgrade" size="sm" full onPress={() => { try { (navigation as any).navigate('WebPlans'); } catch { /* no-op */ } }} />
            </View>
          ) : limitNote ? (
            <View style={s.upgradeMini}>
              <Text style={{ fontWeight: '700', color: C.primaryDark, fontSize: 13 }}>{limitNote}</Text>
            </View>
          ) : null}
        </ScrollView>
      </View>

      <View style={s.chat}>
        <View style={s.chatHeader}>
          <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
            <View style={s.piHeaderDot}><PiBadge size={26} mode="light" /></View>
            <View>
              <Text style={{ fontWeight: '800', color: C.ink, fontSize: 15 }}>Pi · Smart match assistant</Text>
              <Text style={{ fontSize: 12, color: C.success, fontWeight: '600' }}>● Online · Average reply: instant</Text>
            </View>
          </View>
          <Pressable onPress={newChat} style={s.iconBtn}><Text>↻</Text></Pressable>
        </View>

        <ScrollView
          ref={scrollRef}
          style={{ flex: 1, backgroundColor: C.bg2 }}
          contentContainerStyle={{ padding: 24, gap: 16 }}
        >
          <View style={s.dayDivider}><Text style={{ fontSize: 12, color: C.ink4, fontWeight: '600' }}>Today</Text></View>

          {msgs.map((m) => (
            <View
              key={m.id}
              style={{ flexDirection: 'row', justifyContent: m.me ? 'flex-end' : 'flex-start', gap: 10, alignItems: 'flex-start' }}
            >
              {!m.me ? <View style={s.bubbleAvatar}><Text style={{ fontSize: 16 }}>✨</Text></View> : null}
              <View style={{ maxWidth: ('70%' as any), alignItems: m.me ? 'flex-end' : 'flex-start' }}>
                <View style={[s.bubble, m.me ? s.bubbleMe : s.bubbleThem]}>
                  {m.pending && !m.body ? (
                    <ActivityIndicator size="small" color={C.primary} />
                  ) : (
                    <Text style={{ color: m.me ? '#fff' : C.ink, fontSize: 14, lineHeight: 21 }}>
                      {m.me
                        ? m.body
                        : parseInlineBold(m.body).map((seg, idx) =>
                            seg.bold ? (
                              <Text key={idx} style={{ fontWeight: '700' }}>{seg.text}</Text>
                            ) : (
                              seg.text
                            ),
                          )}
                    </Text>
                  )}
                </View>
                <Text style={s.bubbleTime}>{m.time}</Text>
                {m.suggestions ? (
                  <View style={s.suggRow}>
                    {m.suggestions.map((sug) => (
                      <Pressable key={sug} onPress={() => send(sug)} style={s.suggChip} disabled={sending}>
                        <Text style={{ fontSize: 13, color: C.primaryDark, fontWeight: '600' }}>{sug}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          ))}

          {msgs.length === 1 ? (
            <View style={{ marginTop: 24 }}>
              <Text style={s.starterLabel}>Or try one of these</Text>
              <View style={s.starterGrid}>
                {SUGGESTIONS.map((sg) => (
                  <Pressable key={sg.l} onPress={() => send(sg.l)} style={s.starterCard} disabled={sending}>
                    <Text style={{ fontSize: 22, marginBottom: 8 }}>{sg.e}</Text>
                    <Text style={{ fontSize: 13, color: C.ink2, fontWeight: '600', lineHeight: 18 }}>{sg.l}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>

        {error === 'limit' ? (
          <View style={s.errorBar}>
            <Text style={{ color: C.primaryDark, fontWeight: '700', fontSize: 13 }}>
              Daily limit reached. Free includes 0 Super Interests a month. Plus ($14.99/mo) includes 2 Super Interests a month, and Elite ($29.99/mo) includes 5 Super Interests a month. Included Super Interests reset each month and do not roll over. Paid Super Interest packs never expire: 1 for $0.99, 3 for $1.99, or 10 for $4.99.
            </Text>
          </View>
        ) : null}

        <View style={s.composer}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={() => send()}
            placeholder={sending ? 'Pi is replying…' : 'Ask Pi anything about your search...'}
            placeholderTextColor={C.ink4}
            style={s.composerInput}
            editable={!sending}
          />
          <Pressable
            onPress={() => send()}
            style={[s.sendBtn, (!draft.trim() || sending) && { opacity: 0.5 }]}
            disabled={!draft.trim() || sending}
          >
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }}>{sending ? '…' : 'Send →'}</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  layout: { flex: 1, flexDirection: 'row', height: ('100vh' as any), backgroundColor: C.bg },
  sideRail: { width: 280, borderRightWidth: 1, borderRightColor: C.line, backgroundColor: C.bg },
  piHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 20 },
  piAvatar: { width: 48, height: 48, borderRadius: 12, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  piName: { fontSize: 18, fontWeight: '800', color: C.ink },
  piSub: { fontSize: 12, color: C.ink3 },
  newChatBtn: { backgroundColor: C.primary, paddingVertical: 11, borderRadius: 10, alignItems: 'center', marginBottom: 8 },
  sectionLabel: { fontSize: 11, color: C.ink3, fontWeight: '700', letterSpacing: 0.8, marginTop: 18, marginBottom: 8, paddingHorizontal: 12 },
  recentRow: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 8, marginBottom: 2 },
  upgradeMini: { padding: 14, backgroundColor: C.primaryLight, borderRadius: R.md, marginTop: 24, borderWidth: 1, borderColor: C.primary },
  chat: { flex: 1, flexDirection: 'column' },
  chatHeader: { padding: 16, paddingHorizontal: 24, borderBottomWidth: 1, borderBottomColor: C.line, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: C.bg },
  piHeaderDot: { width: 36, height: 36, borderRadius: 10, backgroundColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: C.line, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg },
  dayDivider: { alignItems: 'center', paddingVertical: 4 },
  bubbleAvatar: { width: 32, height: 32, borderRadius: 10, backgroundColor: C.primaryLight, alignItems: 'center', justifyContent: 'center' },
  bubble: { paddingHorizontal: 16, paddingVertical: 12, borderRadius: 18, minHeight: 40, justifyContent: 'center' },
  bubbleMe: { backgroundColor: C.primary, borderBottomRightRadius: 4 },
  bubbleThem: { backgroundColor: C.bg, borderWidth: 1, borderColor: C.line, borderBottomLeftRadius: 4 },
  bubbleTime: { fontSize: 11, color: C.ink4, marginTop: 4 },
  suggRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  suggChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: C.primaryLight, borderWidth: 1, borderColor: C.primary },
  starterLabel: { fontSize: 12, color: C.ink3, fontWeight: '700', letterSpacing: 0.8, marginBottom: 12, textAlign: ('center' as any) },
  starterGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, justifyContent: 'center' },
  starterCard: { width: ('calc(33.333% - 8px)' as any), padding: 16, borderRadius: R.md, backgroundColor: C.bg, borderWidth: 1, borderColor: C.line },
  errorBar: { padding: 10, paddingHorizontal: 24, backgroundColor: C.primaryLight, borderTopWidth: 1, borderTopColor: C.primary },
  composer: { padding: 16, paddingHorizontal: 24, borderTopWidth: 1, borderTopColor: C.line, flexDirection: 'row', gap: 12, alignItems: 'center', backgroundColor: C.bg },
  composerInput: { flex: 1, paddingHorizontal: 16, paddingVertical: 12, borderRadius: 999, borderWidth: 1, borderColor: C.line, backgroundColor: C.bg2, fontSize: 14, color: C.ink, ...(({ outlineStyle: 'none' } as any)) },
  sendBtn: { backgroundColor: C.primary, paddingHorizontal: 20, paddingVertical: 12, borderRadius: 10 },
});

/** Paid renter plans: 'pi' gate (lock); unchanged while RENTER_PAYWALL_ENABLED is OFF. */
export default withRenterGate(WebAIAssistantScreenInner, 'pi', 'lock');
