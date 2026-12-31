/**
 * CTO-246 step 2: admin Announcements (history, 5-step composer, detail).
 * Used by the web admin console tab and the native AdminAnnouncements screen.
 * Nothing is sent until the admin presses "Send now" (or "Send a test to me").
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import {
  listAnnouncements, createAnnouncement, updateAnnouncement, previewAudienceCount, sendAnnouncement,
  processAnnouncementDeliveries, setAnnouncementExtras, getAnnouncementDetail, retryAnnouncementChannel,
  isRhomeLink, getAnnouncementEmailReady,
  type Announcement, type AnnouncementAudience, type AnnouncementChannel, type ChannelStats,
} from '../../services/announcementService';
import EmailHtmlFrame from './EmailHtmlFrame';
import AnnouncementBody from '../announcements/AnnouncementBody';
import { announcementPlainText } from '../../supabase/functions/_shared/announcementMarkdown.ts';
import { buildEmail, type Announcement as SenderAnnouncement } from '../../supabase/functions/_shared/announcementSender';
import { ANNOUNCEMENT_STRINGS as S, ANNOUNCEMENT_LIMITS as L, tooLongText } from '../../constants/announcementStrings';

const C = {
  canvas: '#F2F3F5', card: '#FFFFFF', ink: '#111111', sub: '#55595E', coral: '#FF5A4A', link: '#C62F28',
  line: 'rgba(17,17,17,0.08)', tint: '#FFE9E6', warnBg: '#FFF4E5', warnInk: '#7A4A00', ok: '#1E7F4F', okBg: '#E6F4EC',
};
const CHANNELS: AnnouncementChannel[] = ['email', 'in_app', 'push'];
const channelName = (c: string) => (c === 'email' ? S.channelEmail : c === 'in_app' ? S.channelInApp : c === 'push' ? S.channelPush : S.channelText);
const audienceName = (a: AnnouncementAudience) => (a === 'all' ? S.audienceEveryone : a === 'renters' ? S.audienceRenters : a === 'hosts' ? S.audienceHosts : S.audienceTest);
const statusName = (s: string) => (s === 'draft' ? S.statusDraft : s === 'sending' ? S.statusSending : s === 'sent' ? S.statusSent : S.statusCancelled);
const fmtDate = (iso: string | null | undefined, withTime = false) => {
  if (!iso) return '';
  const d = new Date(iso);
  const date = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'America/New_York' });
  if (!withTime) return date;
  return date + ', ' + d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'America/New_York' }) + ' ET';
};
const joinNames = (xs: string[]) => (xs.length <= 1 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]);

type View_ = { kind: 'history' } | { kind: 'compose'; draft: Announcement | null } | { kind: 'detail'; id: string };

export default function AdminAnnouncements({ role }: { role?: string | null }) {
  const [view, setView] = useState<View_>({ kind: 'history' });
  const [refreshKey, setRefreshKey] = useState(0);
  const canSend = !role || role === 'super_admin' || role === 'admin';
  if (!canSend) return <Card><Body>{S.onlySuperAdmin}</Body></Card>;
  if (view.kind === 'compose') {
    return <Composer draft={view.draft} onExit={() => { setRefreshKey((k) => k + 1); setView({ kind: 'history' }); }} onDetail={(id) => setView({ kind: 'detail', id })} />;
  }
  if (view.kind === 'detail') {
    return <Detail id={view.id} onBack={() => { setRefreshKey((k) => k + 1); setView({ kind: 'history' }); }} onEdit={(d) => setView({ kind: 'compose', draft: d })} />;
  }
  return <History key={refreshKey} onNew={() => setView({ kind: 'compose', draft: null })} onOpen={(a) => (a.status === 'draft' ? setView({ kind: 'compose', draft: a }) : setView({ kind: 'detail', id: a.id }))} />;
}

// ---------- primitives ----------
function Card({ children, style, testID }: { children: React.ReactNode; style?: any; testID?: string }) {
  return <View testID={testID} style={[st.card, style]}>{children}</View>;
}
function H({ children }: { children: React.ReactNode }) { return <Text accessibilityRole="header" style={st.h}>{children}</Text>; }
function Body({ children, style }: { children: React.ReactNode; style?: any }) { return <Text style={[st.body, style]}>{children}</Text>; }
function Sub({ children, style }: { children: React.ReactNode; style?: any }) { return <Text style={[st.sub, style]}>{children}</Text>; }
function Btn({ label, onPress, kind = 'primary', disabled, testID, style }: { label: string; onPress: () => void; kind?: 'primary' | 'outline' | 'ghost'; disabled?: boolean; testID?: string; style?: any }) {
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [st.btn, kind === 'primary' ? st.btnPrimary : kind === 'outline' ? st.btnOutline : st.btnGhost, disabled && { opacity: 0.45 }, pressed && { opacity: 0.8 }, style]}>
      <Text style={[st.btnText, kind !== 'primary' && { color: C.ink }]}>{label}</Text>
    </Pressable>
  );
}
function Pill({ text, tone = 'neutral' }: { text: string; tone?: 'neutral' | 'ok' | 'warn' | 'coral' }) {
  const bg = tone === 'ok' ? C.okBg : tone === 'warn' ? C.warnBg : tone === 'coral' ? C.tint : C.canvas;
  const fg = tone === 'ok' ? C.ok : tone === 'warn' ? C.warnInk : tone === 'coral' ? C.link : C.sub;
  return <View style={[st.pill, { backgroundColor: bg }]}><Text style={[st.pillText, { color: fg }]}>{text}</Text></View>;
}

// ---------- history ----------
function History({ onNew, onOpen }: { onNew: () => void; onOpen: (a: Announcement) => void }) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const [items, setItems] = useState<Announcement[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    listAnnouncements(100, 0).then((r) => {
      if (!alive) return;
      if (!r.ok) { setError(r.error || S.errorGeneric); setItems([]); return; }
      setItems(r.items ?? []);
    });
    return () => { alive = false; };
  }, []);
  return (
    <View style={{ gap: 14 }} testID="announcements-history">
      <View style={width <= 430 ? { flexDirection: 'column', alignItems: 'stretch', gap: 12 } : st.rowBetween} testID="announcements-history-header">
        <View style={width <= 430 ? { width: '100%', gap: 4 } : { flex: 1, gap: 4 }}>
          <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} testID="announcements-history-title"
            style={[st.h, Platform.OS === 'web' ? ({ whiteSpace: 'nowrap', wordBreak: 'normal', overflowWrap: 'normal', hyphens: 'manual' } as any) : null]}>{S.historyTitle}</Text>
          <Sub>{S.historyIntro}</Sub>
        </View>
        <Btn label={S.adminNew} onPress={onNew} testID="announcements-new" style={width <= 430 ? { width: '100%', alignSelf: 'stretch' } : undefined} />
      </View>
      {items === null ? (
        <Card testID="announcements-loading">
          <Sub>{S.historyLoading}</Sub>
          {[0, 1, 2].map((i) => <View key={i} style={st.skeleton} />)}
        </Card>
      ) : error ? (
        <Card><Body style={{ color: C.link }}>{error}</Body></Card>
      ) : items.length === 0 ? (
        <Card style={{ alignItems: 'center', paddingVertical: 36, gap: 10 }} testID="announcements-empty">
          <Feather name="volume-2" size={28} color={C.sub} />
          <Text style={st.h2}>{S.historyEmpty}</Text>
          <Sub style={{ textAlign: 'center' }}>{S.historyEmptyHelp}</Sub>
          <Btn label={S.adminNew} onPress={onNew} />
        </Card>
      ) : desktop ? (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
          <View style={[st.tr, st.thead]}>
            {[S.colTitle, S.colDate, S.colAudience, S.colChannels, S.colSent, S.colSeenInApp, S.colDetails].map((h, i) => (
              <Text key={h} style={[st.th, { flex: i === 0 ? 2.2 : i === 3 ? 1.6 : 1 }]}>{h}</Text>
            ))}
          </View>
          {items.map((a) => (
            <Pressable key={a.id} onPress={() => onOpen(a)} style={st.tr} accessibilityRole="button" testID={'announcement-row-' + a.id}>
              <Text style={[st.td, st.tdStrong, { flex: 2.2 }]} numberOfLines={2}>{a.title}{a.is_test ? '  · ' + S.statusTest : ''}</Text>
              <Text style={[st.td, { flex: 1 }]}>{fmtDate(a.sent_at ?? a.created_at)}</Text>
              <Text style={[st.td, { flex: 1 }]}>{audienceName(a.audience)}</Text>
              <Text style={[st.td, { flex: 1.6 }]}>{a.channels.map(channelName).join(', ')}</Text>
              <Text style={[st.td, { flex: 1 }]}>{a.status === 'draft' ? statusName(a.status) : a.sent_count}</Text>
              <Text style={[st.td, { flex: 1 }]}>{a.status === 'draft' || !a.channels.includes('in_app') ? S.notTracked : String((a as any).in_app_seen ?? 0)}</Text>
              <Text style={[st.td, { flex: 1, color: C.link, fontWeight: '700' }]}>{a.status === 'draft' ? S.continueDraft : S.historyView}</Text>
            </Pressable>
          ))}
        </Card>
      ) : (
        <View style={{ gap: 10 }}>
          {items.map((a) => (
            <Pressable key={a.id} onPress={() => onOpen(a)} accessibilityRole="button" testID={'announcement-row-' + a.id}>
              <Card style={{ gap: 8 }}>
                <View style={st.rowBetween}>
                  <Text style={[st.tdStrong, { flex: 1, fontSize: 16 }]}>{a.title}</Text>
                  <Pill text={a.is_test ? S.statusTest : statusName(a.status)} tone={a.status === 'sent' ? 'ok' : 'neutral'} />
                </View>
                <Sub>{fmtDate(a.sent_at ?? a.created_at)} · {audienceName(a.audience)} · {a.channels.map(channelName).join(', ')}</Sub>
                {a.status !== 'draft' ? (
                  <View style={{ flexDirection: 'row', gap: 18 }}>
                    {([[S.colSent, String(a.sent_count)], [S.colSeenInApp, a.channels.includes('in_app') ? String((a as any).in_app_seen ?? 0) : S.notTracked]] as string[][]).map(([k, v]) => (
                      <View key={k}><Text style={st.statNum}>{v}</Text><Sub>{k}</Sub></View>
                    ))}
                  </View>
                ) : null}
                <Text style={{ color: C.link, fontWeight: '700', fontSize: 14 }}>{a.status === 'draft' ? S.continueDraft : S.historyView}</Text>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

// ---------- composer ----------
interface Draft { title: string; body: string; ctaLabel: string; ctaUrl: string; imageUrl: string; audience: AnnouncementAudience; channels: AnnouncementChannel[] }

function Composer({ draft, onExit, onDetail }: { draft: Announcement | null; onExit: () => void; onDetail: (id: string) => void }) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const [step, setStep] = useState(0);
  const [id, setId] = useState<string | null>(draft?.id ?? null);
  const [d, setD] = useState<Draft>({
    title: draft?.title ?? '', body: draft?.body_markdown ?? '', ctaLabel: (draft as any)?.cta_label ?? '', ctaUrl: (draft as any)?.cta_url ?? '',
    imageUrl: (draft as any)?.image_url ?? '', audience: draft?.audience ?? 'all', channels: (draft?.channels ?? ['email', 'in_app', 'push']).filter((c) => c !== 'sms'),
  });
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [emailReady, setEmailReady] = useState(false);
  const [emailReadyLoaded, setEmailReadyLoaded] = useState(false);
  useEffect(() => {
    let alive = true;
    void getAnnouncementEmailReady().then((ready) => {
      if (!alive) return;
      setEmailReady(ready);
      setEmailReadyLoaded(true);
      if (!ready) setD((x) => x.channels.includes('email') ? { ...x, channels: x.channels.filter((c) => c !== 'email') } : x);
    });
    return () => { alive = false; };
  }, []);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));

  const saveDraft = useCallback(async (override?: Partial<Draft>): Promise<string | null> => {
    const cur = { ...d, ...(override ?? {}) };
    const ready = emailReadyLoaded ? emailReady : await getAnnouncementEmailReady();
    if (!ready) cur.channels = cur.channels.filter((c) => c !== 'email');
    if (!cur.title.trim() || !cur.body.trim()) return id;
    if (!isRhomeLink(cur.ctaUrl)) { setErr(S.buttonLinkInvalid); return null; }
    setSaving(true);
    try {
      let annId = id;
      const channels = cur.channels.length ? cur.channels : ['in_app' as AnnouncementChannel];
      if (!annId) {
        const r = await createAnnouncement({ title: cur.title.trim(), bodyMarkdown: cur.body, audience: cur.audience, channels });
        if (!r.ok || !r.announcement) { setErr(r.error || S.errorGeneric); return null; }
        annId = r.announcement.id;
        setId(annId);
      } else {
        const r = await updateAnnouncement(annId, { title: cur.title.trim(), bodyMarkdown: cur.body, audience: cur.audience, channels });
        if (!r.ok) { setErr(r.status === 'not_draft' ? S.errorGeneric : r.error || S.errorGeneric); return null; }
      }
      const ex = await setAnnouncementExtras(annId, { ctaLabel: cur.ctaLabel, ctaUrl: cur.ctaUrl, imageUrl: cur.imageUrl });
      if (!ex.ok && ex.status === 'invalid_link') { setErr(S.buttonLinkInvalid); return null; }
      setErr(null);
      return annId;
    } finally {
      setSaving(false);
    }
  }, [d, id, emailReady, emailReadyLoaded]);

  // Drafts save automatically (debounced) once there is a title and a message.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const t = setTimeout(() => { void saveDraft(); }, 900);
    return () => clearTimeout(t);
  }, [d.title, d.body, d.ctaLabel, d.ctaUrl, d.imageUrl, d.audience, d.channels.join(',')]);

  const next = async () => {
    if (step === 0 && (!d.title.trim() || !d.body.trim())) { setErr(S.needTitleMessage); return; }
    if (step === 0 && !isRhomeLink(d.ctaUrl)) { setErr(S.buttonLinkInvalid); return; }
    const effectiveChannels = emailReady ? d.channels : d.channels.filter((c) => c !== 'email');
    if (step === 2 && effectiveChannels.length === 0) { setErr(S.needChannel); return; }
    setErr(null);
    await saveDraft();
    setStep((s) => Math.min(4, s + 1));
  };

  return (
    <View style={{ gap: 14 }} testID={'announcements-step-' + step}>
      <Stepper step={step} onJump={(i) => { if (i < step) setStep(i); }} />
      {step === 0 ? <ComposeStep d={d} set={set} desktop={desktop} narrow={width < 430} /> : null}
      {step === 1 ? <AudienceStep d={d} set={set} id={id} emailReady={emailReady} /> : null}
      {step === 2 ? <ChannelsStep d={d} set={set} emailReady={emailReady} /> : null}
      {step === 3 ? <PreviewStep d={d} /> : null}
      {step === 4 ? <SendStep d={emailReady ? d : { ...d, channels: d.channels.filter((c) => c !== 'email') }} id={id} saveDraft={saveDraft} onDetail={onDetail} onExit={onExit} /> : null}
      {err ? <Text accessibilityRole="alert" style={st.err}>{err}</Text> : null}
      {step < 4 ? (
        <View style={[st.actions, !desktop && { flexDirection: 'column-reverse' }]}>
          <Btn label={step === 0 ? S.cancel : S.back} kind="outline" onPress={() => (step === 0 ? onExit() : setStep(step - 1))} testID="announcements-back" />
          <Btn label={S.continue} onPress={next} disabled={saving} testID="announcements-continue" />
        </View>
      ) : null}
    </View>
  );
}

function Stepper({ step, onJump }: { step: number; onJump: (i: number) => void }) {
  return (
    <View style={st.stepper} accessibilityRole="tablist">
      {S.steps.map((label, i) => (
        <Pressable key={label} onPress={() => onJump(i)} style={[st.stepItem, i === step && st.stepItemActive]} accessibilityRole="tab" accessibilityState={{ selected: i === step }}>
          <View style={[st.stepNum, i <= step && { backgroundColor: C.coral }]}><Text style={st.stepNumText}>{i + 1}</Text></View>
          <Text style={[st.stepLabel, i === step && { color: C.ink, fontWeight: '700' }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Field({ label, value, onChange, multiline, placeholder, help, counter, testID }: { label: string; value: string; onChange: (v: string) => void; multiline?: boolean; placeholder?: string; help?: string; counter?: { text: string; warn: boolean }; testID?: string }) {
  return (
    <View style={{ gap: 6 }}>
      <View style={st.rowBetween}>
        <Text style={st.label}>{label}</Text>
        {counter ? <Text style={[st.counter, counter.warn && { color: C.warnInk, fontWeight: '700' }]} testID={testID ? testID + '-counter' : undefined}>{counter.text}</Text> : null}
      </View>
      <TextInput testID={testID} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#8A8F98" multiline={multiline}
        accessibilityLabel={label} style={[st.input, multiline && { minHeight: 140, textAlignVertical: 'top' }]} />
      {help ? <Sub>{help}</Sub> : null}
    </View>
  );
}

function ComposeStep({ d, set, desktop, narrow }: { d: Draft; set: (p: Partial<Draft>) => void; desktop: boolean; narrow: boolean }) {
  const tLen = d.title.length;
  const bLen = d.body.length;
  return (
    <View style={[desktop && { flexDirection: 'row', gap: 16, alignItems: 'flex-start' }]}>
      <Card style={[{ gap: 16 }, desktop && { flex: 2 }]}>
        <View style={{ gap: 4 }}><H>{S.composeTitle}</H><Sub>{S.composeHelp}</Sub></View>
        <Field label={S.fieldTitle} value={d.title} onChange={(v) => set({ title: v })} testID="announcement-title"
          counter={{ text: tLen + '/' + L.pushTitle + ' ' + S.forPush + (tLen > L.pushTitle ? ' · ' + S.tooLongForPush : ''), warn: tLen > L.pushTitle }} />
        <Field label={S.fieldMessage} value={d.body} onChange={(v) => set({ body: v })} multiline testID="announcement-body"
          counter={{ text: bLen + '/' + L.pushBody + ' ' + S.forPush + (bLen > L.pushBody ? ' · ' + S.tooLongForPush : ''), warn: bLen > L.pushBody }} />
        <View style={[!narrow && { flexDirection: 'row', gap: 12 }]}>
          <View style={{ flex: 1 }}><Field label={S.fieldButtonLabel} value={d.ctaLabel} onChange={(v) => set({ ctaLabel: v })} placeholder="See places" testID="announcement-cta-label" /></View>
          <View style={{ flex: 1, marginTop: narrow ? 12 : 0 }}><Field label={S.fieldButtonLink} value={d.ctaUrl} onChange={(v) => set({ ctaUrl: v })} placeholder="rhomeapp.io/places" help={S.buttonLinkHelp} testID="announcement-cta-url" /></View>
        </View>
        <View style={{ gap: 6 }}>
          <Text style={st.label}>{S.fieldImage}</Text>
          <View style={[st.imageRow, narrow && { flexDirection: 'column', alignItems: 'flex-start' }]}>
            <View style={st.thumb}>{d.imageUrl ? <Feather name="image" size={22} color={C.link} /> : <Feather name="image" size={22} color={C.sub} />}</View>
            <View style={{ flex: 1, width: narrow ? '100%' : undefined }}>
              <TextInput value={d.imageUrl} onChangeText={(v) => set({ imageUrl: v })} placeholder="https://" placeholderTextColor="#8A8F98" accessibilityLabel={S.fieldImage} style={st.input} autoCapitalize="none" testID="announcement-image" />
              <Sub>{S.imageHelp}</Sub>
            </View>
            {d.imageUrl ? <Btn label={S.imageRemove} kind="outline" onPress={() => set({ imageUrl: '' })} /> : null}
          </View>
        </View>
      </Card>
      {desktop ? (
        <Card style={{ flex: 1, gap: 8 }}>
          <Text style={st.h2}>{S.draftSummary}</Text>
          <Sub>{S.fieldTitle}: {tLen}</Sub>
          <Sub>{S.fieldMessage}: {bLen}</Sub>
          <Sub>{S.fieldButtonLabel.replace(' (optional)', '')}: {d.ctaLabel || S.notTracked}</Sub>
          <Sub>{S.fieldImage.replace(' (optional)', '')}: {d.imageUrl ? '✓' : S.notTracked}</Sub>
          <Sub style={{ marginTop: 8 }}>{S.draftNote}</Sub>
        </Card>
      ) : <Sub>{S.draftNote}</Sub>}
    </View>
  );
}

function Choice({ selected, title, desc, onPress, disabled, right, testID }: { selected: boolean; title: string; desc: string; onPress: () => void; disabled?: boolean; right?: React.ReactNode; testID?: string }) {
  return (
    <Pressable testID={testID} onPress={onPress} disabled={disabled} accessibilityRole="radio" accessibilityState={{ selected, disabled: !!disabled }}
      style={[st.choice, selected && st.choiceSelected, disabled && { opacity: 0.6 }]}>
      <View style={[st.radio, selected && { borderColor: C.coral, backgroundColor: C.coral }]}>{selected ? <Feather name="check" size={14} color={C.ink} /> : null}</View>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={st.choiceTitle}>{title}</Text>
        <Sub>{desc}</Sub>
      </View>
      {right}
    </Pressable>
  );
}

function AudienceStep({ d, set, id, emailReady }: { d: Draft; set: (p: Partial<Draft>) => void; id: string | null; emailReady: boolean }) {
  const [byChannel, setByChannel] = useState<Partial<Record<AnnouncementChannel, number>>>({});
  const [est, setEst] = useState<number | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'error'>('loading');
  useEffect(() => {
    let alive = true;
    setState('loading');
    previewAudienceCount({ audience: d.audience, channels: ['email', 'in_app', 'push'], id: undefined }).then((r) => {
      if (!alive) return;
      if (r.ok && typeof r.recipients === 'number') { setEst(d.audience === 'self' ? 1 : r.recipients); setByChannel(r.by_channel ?? {}); setState('ok'); } else setState('error');
    });
    return () => { alive = false; };
  }, [d.audience, d.channels.join(','), id]);
  const opts: [AnnouncementAudience, string, string][] = [
    ['all', S.audienceEveryone, S.audienceEveryoneDesc],
    ['renters', S.audienceRenters, S.audienceRentersDesc],
    ['hosts', S.audienceHosts, S.audienceHostsDesc],
    ['self', S.audienceTest, S.audienceTestDesc],
  ];
  return (
    <Card style={{ gap: 12 }}>
      <H>{S.audienceTitle}</H>
      {opts.map(([k, t, desc]) => <Choice key={k} selected={d.audience === k} title={t} desc={desc} onPress={() => set({ audience: k })} testID={'audience-' + k} />)}
      <View style={st.estimate} testID="audience-estimate">
        <Sub>{S.estimated}</Sub>
        <Text style={st.estimateNum}>{state === 'ok' && est !== null ? est.toLocaleString('en-US') : S.notTracked}</Text>
        <Sub>{d.audience === 'self' ? S.estimateTest : state === 'loading' ? S.estimateLoading : state === 'error' ? S.estimateUnavailable : ''}</Sub>
        {state === 'ok' ? (['email', 'in_app', 'push'] as AnnouncementChannel[]).map((c) => (
          <View key={c} style={[st.rowBetween, { marginTop: 6 }]} testID={'audience-count-' + c}>
            <Text style={st.td}>{channelName(c)}</Text>
            <Text style={[st.td, { flexShrink: 1, textAlign: 'right' }]}>
              {c === 'email' && !emailReady ? '0 · ' + S.emailWaitingAddress : String((byChannel[c] ?? 0).toLocaleString('en-US'))}
            </Text>
          </View>
        )) : null}
      </View>
    </Card>
  );
}

function ChannelsStep({ d, set, emailReady }: { d: Draft; set: (p: Partial<Draft>) => void; emailReady: boolean }) {
  const toggle = (c: AnnouncementChannel) => set({ channels: d.channels.includes(c) ? d.channels.filter((x) => x !== c) : [...d.channels, c] });
  const tLen = d.title.length;
  const bLen = d.body.length;
  const rows: [string, number, number, number, number][] = [
    [S.channelEmail, tLen, L.emailSubject, -1, -1],
    [S.channelInApp, tLen, L.inAppTitle, bLen, L.inAppBody],
    [S.channelPush, tLen, L.pushTitle, bLen, L.pushBody],
  ];
  const warnings: string[] = [];
  if (d.channels.includes('push') && tLen > L.pushTitle) warnings.push(tooLongText('title', tLen, S.channelPush, L.pushTitle));
  if (d.channels.includes('push') && bLen > L.pushBody) warnings.push(tooLongText('message', bLen, S.channelPush, L.pushBody));
  if (d.channels.includes('in_app') && tLen > L.inAppTitle) warnings.push(tooLongText('title', tLen, S.channelInApp, L.inAppTitle));
  if (d.channels.includes('in_app') && bLen > L.inAppBody) warnings.push(tooLongText('message', bLen, S.channelInApp, L.inAppBody));
  if (d.channels.includes('email') && tLen > L.emailSubject) warnings.push(tooLongText('title', tLen, S.channelEmail, L.emailSubject));
  const cell = (n: number, lim: number, ch: string) => (lim < 0 ? S.notTracked : n + '/' + lim + (n > lim && ch === S.channelPush ? ' · ' + S.tooLongForPush : ''));
  return (
    <View style={{ gap: 14 }}>
      <Card style={{ gap: 12 }}>
        <H>{S.channelsTitle}</H>
        <Choice selected={emailReady && d.channels.includes('email')} disabled={!emailReady} title={S.channelEmail} desc={emailReady ? S.channelEmailDesc : S.emailWaitingAddress} onPress={() => { if (emailReady) toggle('email'); }} testID="channel-email" />
        <Choice selected={d.channels.includes('in_app')} title={S.channelInApp} desc={S.channelInAppDesc} onPress={() => toggle('in_app')} testID="channel-inapp" />
        <Choice selected={d.channels.includes('push')} title={S.channelPush} desc={S.channelPushDesc} onPress={() => toggle('push')} testID="channel-push" />
        <Choice selected={false} disabled title={S.channelText} desc={S.channelTextDesc} onPress={() => {}} right={<Pill text={S.comingLater} />} testID="channel-text" />
        <Sub>{S.updatesOff}</Sub>
      </Card>
      <Card style={{ gap: 10 }} testID="channels-limits">
        <Text style={st.h2}>{S.limitsTitle}</Text>
        <Sub>{S.limitHelp}</Sub>
        <View style={[st.tr, st.thead]}><Text style={[st.th, { flex: 1.2 }]} /><Text style={[st.th, { flex: 1 }]}>{S.fieldTitle}</Text><Text style={[st.th, { flex: 1 }]}>{S.fieldMessage}</Text></View>
        {rows.map(([ch, tn, tl, bn, bl]) => (
          <View key={ch} style={st.tr}>
            <Text style={[st.td, st.tdStrong, { flex: 1.2 }]}>{ch}</Text>
            <Text style={[st.td, { flex: 1 }, tn > tl && { color: C.warnInk, fontWeight: '700' }]}>{cell(tn, tl, ch)}</Text>
            <Text style={[st.td, { flex: 1 }, bl > 0 && bn > bl && { color: C.warnInk, fontWeight: '700' }]}>{cell(bn, bl, ch)}</Text>
          </View>
        ))}
        {warnings.map((w) => <View key={w} style={st.warn}><Text style={st.warnText}>{w}</Text></View>)}
      </Card>
    </View>
  );
}

// ---------- previews ----------
export function InAppPreview({ d }: { d: { title: string; body: string; ctaLabel?: string | null; imageUrl?: string | null } }) {
  return (
    <View style={st.announceCard}>
      <View style={st.rowBetween}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={st.dot} />
          <Text style={st.cardLabel}>{S.cardLabel}</Text>
        </View>
        <View style={st.xBtn}><Feather name="x" size={18} color={C.sub} /></View>
      </View>
      {d.imageUrl ? <View style={st.cardImage}><Feather name="image" size={24} color={C.sub} /></View> : null}
      <Text style={st.cardTitle}>{d.title}</Text>
      <AnnouncementBody body={d.body} style={st.cardBody} interactive={false} />
      {d.ctaLabel ? <View style={st.cardCta}><Text style={st.cardCtaText}>{d.ctaLabel}</Text></View> : null}
    </View>
  );
}

function PushPreview({ d, os }: { d: Draft; os: 'ios' | 'android' }) {
  return (
    <View style={[st.lock, os === 'android' && { borderRadius: 12 }]}>
      <Text style={st.lockTime}>9:41</Text>
      <View style={[st.pushCard, os === 'android' && { borderRadius: 12 }]}>
        <View style={st.appIcon}><Feather name="map-pin" size={16} color="#FFFFFF" /></View>
        <View style={{ flex: 1 }}>
          <View style={st.rowBetween}><Text style={st.pushApp}>RHOME</Text><Text style={st.pushTime}>now</Text></View>
          <Text style={st.pushTitle} numberOfLines={2}>{d.title}</Text>
          <Text style={st.pushBody} numberOfLines={4}>{announcementPlainText(d.body)}</Text>
        </View>
      </View>
    </View>
  );
}

function emailHtmlFor(d: Draft): string {
  const a: SenderAnnouncement = {
    id: 'preview', title: d.title, body_markdown: d.body,
    audience: d.audience,
    channels: d.channels.filter((c): c is SenderAnnouncement['channels'][number] => c === 'email' || c === 'in_app' || c === 'push'),
    status: 'draft', is_test: false, created_by: null,
    cta_label: d.ctaLabel, cta_url: d.ctaUrl, image_url: d.imageUrl,
  };
  return buildEmail(a, 'preview', '').html;
}

function EmailPreview({ d, mode }: { d: Draft; mode: 'mobile' | 'desktop' }) {
  const html = useMemo(() => emailHtmlFor(d), [d.title, d.body, d.ctaLabel, d.ctaUrl, d.imageUrl]);
  return (
    <View style={{ alignItems: 'center' }} testID="announcement-email-preview">
      <EmailHtmlFrame html={html} mobile={mode === 'mobile'} />
    </View>
  );
}

function Seg({ options, value, onChange }: { options: [string, string][]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={st.seg}>
      {options.map(([k, label]) => (
        <Pressable key={k} onPress={() => onChange(k)} style={[st.segBtn, value === k && st.segBtnActive]} accessibilityRole="tab" accessibilityState={{ selected: value === k }}>
          <Text style={[st.segText, value === k && { color: C.ink, fontWeight: '700' }]}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function PreviewStep({ d }: { d: Draft }) {
  const [tab, setTab] = useState<'inapp' | 'push' | 'email'>('inapp');
  const [os, setOs] = useState<'ios' | 'android'>('ios');
  const [mode, setMode] = useState<'mobile' | 'desktop'>('mobile');
  return (
    <Card style={{ gap: 12 }} testID="announcements-preview">
      <Seg options={[['inapp', S.previewInApp], ['push', S.previewPush], ['email', S.previewEmail]]} value={tab} onChange={(v) => setTab(v as any)} />
      {tab === 'inapp' ? (<><InAppPreview d={d} /><Sub>{S.previewInAppCaption}</Sub></>) : null}
      {tab === 'push' ? (<><Seg options={[['ios', S.ios], ['android', S.android]]} value={os} onChange={(v) => setOs(v as any)} /><PushPreview d={d} os={os} /><Sub>{S.previewPushCaption}</Sub></>) : null}
      {tab === 'email' ? (<><Seg options={[['mobile', S.mobile], ['desktop', S.desktop]]} value={mode} onChange={(v) => setMode(v as any)} /><EmailPreview d={d} mode={mode} /><Sub>{S.previewEmailCaption}</Sub></>) : null}
    </Card>
  );
}

// ---------- send ----------
type SendPhase = 'confirm' | 'sending' | 'done';
function SendStep({ d, id, saveDraft, onDetail, onExit }: { d: Draft; id: string | null; saveDraft: (o?: Partial<Draft>) => Promise<string | null>; onDetail: (id: string) => void; onExit: () => void }) {
  const [phase, setPhase] = useState<SendPhase>('confirm');
  const [tested, setTesting] = useState(false);
  const [testBusy, setTestBusy] = useState(false);
  const [result, setResult] = useState<{ id: string; channels: ChannelStats[]; held: boolean; audience: AnnouncementAudience } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [estimate, setEstimate] = useState<number | null>(null);
  useEffect(() => {
    previewAudienceCount({ audience: d.audience, channels: d.channels }).then((r) => { if (r.ok && typeof r.recipients === 'number') setEstimate(d.audience === 'self' ? 1 : r.recipients); });
  }, [d.audience, d.channels.join(',')]);

  const runSend = async (annId: string) => {
    const s = await sendAnnouncement(annId);
    if (!s.ok) throw new Error(s.error || s.status);
    const p: any = await processAnnouncementDeliveries(annId);
    return p;
  };

  const sendTest = async () => {
    setTestBusy(true); setErr(null);
    try {
      const r = await createAnnouncement({ title: d.title.trim(), bodyMarkdown: d.body, audience: 'self', channels: d.channels });
      if (!r.ok || !r.announcement) throw new Error(r.error || S.errorGeneric);
      await setAnnouncementExtras(r.announcement.id, { ctaLabel: d.ctaLabel, ctaUrl: d.ctaUrl, imageUrl: d.imageUrl });
      await runSend(r.announcement.id);
      setTesting(true);
    } catch (e: any) { setErr(e?.message || S.errorGeneric); } finally { setTestBusy(false); }
  };

  const sendReal = async () => {
    setPhase('sending'); setErr(null);
    try {
      const annId = (await saveDraft()) ?? id;
      if (!annId) throw new Error(S.errorGeneric);
      const p = await runSend(annId);
      const det = await getAnnouncementDetail(annId);
      setResult({ id: annId, channels: det.by_channel ?? [], held: Array.isArray(p?.notes) && p.notes.includes('ADDRESS_PENDING'), audience: d.audience });
      setPhase('done');
    } catch (e: any) { setErr(e?.message || S.errorGeneric); setPhase('confirm'); }
  };

  const retry = async (channel: AnnouncementChannel) => {
    if (!result) return;
    setPhase('sending');
    const r = await retryAnnouncementChannel(result.id, channel);
    if (r.ok) await processAnnouncementDeliveries(result.id);
    const det = await getAnnouncementDetail(result.id);
    setResult({ ...result, channels: det.by_channel ?? [] });
    setPhase('done');
  };

  if (phase === 'sending') {
    return (
      <Card style={{ gap: 12, alignItems: 'center', paddingVertical: 32 }} testID="announcements-sending">
        <ActivityIndicator color={C.coral} />
        <Text style={st.h2}>{S.sending}</Text>
        <Sub>{S.keepOpen}</Sub>
      </Card>
    );
  }

  if (phase === 'done' && result) {
    const failed = result.channels.filter((c) => c.failed > 0);
    const okOnes = result.channels.filter((c) => c.failed === 0);
    return (
      <Card style={{ gap: 12 }} testID="announcements-result">
        <Text style={st.h}>{failed.length ? S.partialTitle : S.sentTitle}</Text>
        {failed.length ? (
          <>
            <Body>{joinNames(okOnes.map((c) => channelName(c.channel)))} {okOnes.length ? 'were sent. ' : ''}{joinNames(failed.map((c) => channelName(c.channel)))} couldn't be sent.</Body>
            {failed.map((c) => <Btn key={c.channel} label={'Retry ' + channelName(c.channel)} onPress={() => retry(c.channel)} testID={'retry-' + c.channel} />)}
            <Sub>{S.retryNote}</Sub>
          </>
        ) : (
          <Body>"{d.title}" was sent to {audienceName(result.audience)} by {joinNames(result.channels.map((c) => channelName(c.channel)))}.</Body>
        )}
        {result.held ? <View style={st.warn}><Text style={st.warnText}>{S.emailHeld}</Text></View> : null}
        <View style={st.actions}>
          <Btn label={S.backToList} kind="outline" onPress={onExit} />
          <Btn label={S.viewResults} onPress={() => onDetail(result.id)} />
        </View>
      </Card>
    );
  }

  return (
    <View style={{ gap: 14 }} testID="announcements-confirm">
      <Card style={{ gap: 10 }}>
        <H>{S.sendTitle}</H>
        <Row k={S.fieldTitle} v={d.title} />
        <Row k={S.colAudience} v={audienceName(d.audience)} />
        <Row k={S.estimated} v={estimate === null ? S.notTracked : estimate.toLocaleString('en-US')} />
        <Row k={S.colChannels} v={d.channels.map(channelName).join(', ')} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 4 }}>
          <Feather name="check-circle" size={18} color={C.ok} /><Body>{S.sendNowLabel}</Body>
        </View>
      </Card>
      {d.audience !== 'self' ? (
        <Card style={{ gap: 8 }} testID="announcements-test-nudge">
          <Text style={st.h2}>{tested ? S.tested : S.testNudge}</Text>
          <Sub>{tested ? S.testedHelp : S.testHelp}</Sub>
          <Btn label={tested ? S.sendAnotherTest : S.audienceTest} kind="outline" onPress={sendTest} disabled={testBusy} testID="announcements-send-test" style={{ alignSelf: 'flex-start' }} />
        </Card>
      ) : null}
      <Sub>{S.exclusion}</Sub>
      {err ? <Text accessibilityRole="alert" style={st.err}>{err}</Text> : null}
      <View style={st.actions}>
        <Btn label={S.cancel} kind="outline" onPress={onExit} />
        <Btn label={d.audience === 'self' ? S.audienceTest : S.sendNowLabel} onPress={sendReal} testID="announcements-send-now" />
      </View>
    </View>
  );
}
function Row({ k, v }: { k: string; v: string }) {
  return <View style={st.rowBetween}><Sub>{k}</Sub><Text style={[st.tdStrong, { flexShrink: 1, textAlign: 'right', fontSize: 15 }]}>{v}</Text></View>;
}

// ---------- detail ----------
function Detail({ id, onBack, onEdit }: { id: string; onBack: () => void; onEdit: (a: Announcement) => void }) {
  const { width } = useWindowDimensions();
  const narrow = width < 430;
  const [a, setA] = useState<(Announcement & { cta_label?: string | null; cta_url?: string | null }) | null>(null);
  const [chs, setChs] = useState<ChannelStats[]>([]);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const r = await getAnnouncementDetail(id);
    if (r.ok && r.announcement) { setA({ ...r.announcement, in_app_seen: (r as any).in_app_seen ?? 0, in_app_clicks: (r as any).in_app_clicks ?? 0 } as any); setChs(r.by_channel ?? []); }
  }, [id]);
  useEffect(() => { void load(); }, [load]);
  if (!a) return <Card><ActivityIndicator color={C.coral} /></Card>;
  const failed = chs.filter((c) => c.failed > 0);
  const retry = async (ch: AnnouncementChannel) => {
    setBusy(true);
    const r = await retryAnnouncementChannel(id, ch);
    if (r.ok) await processAnnouncementDeliveries(id);
    await load();
    setBusy(false);
  };
  const resume = async () => { setBusy(true); await processAnnouncementDeliveries(id); await load(); setBusy(false); };
  return (
    <View style={{ gap: 14 }} testID="announcements-detail">
      <Pressable onPress={onBack} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44 }}>
        <Feather name="chevron-left" size={20} color={C.link} /><Text style={{ color: C.link, fontWeight: '700', fontSize: 15 }}>{S.detailBack}</Text>
      </Pressable>
      <Card style={{ gap: 10 }}>
        <View style={st.rowBetween}>
          <Text style={[st.h, { flex: 1 }]}>{a.title}</Text>
          <Pill text={a.is_test ? S.statusTest : statusName(a.status)} tone={a.status === 'sent' ? 'ok' : 'neutral'} />
        </View>
        <Sub>{fmtDate(a.sent_at ?? a.send_requested_at ?? a.created_at, true)} · {audienceName(a.audience)}</Sub>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 18 }}>
          {([[S.colSent, String(a.sent_count)], ...(a.channels.includes('in_app') ? [[S.colSeenInApp, String((a as any).in_app_seen ?? 0)], [S.colClicks, String((a as any).in_app_clicks ?? 0)]] : [])] as string[][]).map(([k, v]) => (
            <View key={k}><Text style={st.statNum}>{v}</Text><Sub>{k}</Sub></View>
          ))}
        </View>
        <Sub>{S.statsNote}</Sub>
        {a.status === 'draft' ? <Btn label={S.continueDraft} kind="outline" onPress={() => onEdit(a)} style={{ alignSelf: 'flex-start' }} /> : null}
        {a.status === 'sending' && a.queued_count > 0 ? <Btn label="Continue sending" kind="outline" onPress={resume} disabled={busy} style={{ alignSelf: 'flex-start' }} /> : null}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={st.h2}>{S.byChannel}</Text>
        {chs.map((c) => (
          <View key={c.channel} style={[st.tr, narrow && { flexWrap: 'wrap' }]}>
            <Text style={[st.tdStrong, { flex: 1.2, fontSize: 15 }]}>{channelName(c.channel)}</Text>
            {([[S.colSent, String(c.sent)], ...(c.channel === 'in_app' ? [[S.colSeenInApp, String(c.opened ?? 0)], [S.colClicks, String(c.clicks ?? 0)]] : [])] as string[][]).map(([k, v]) => (
              <View key={String(k)} style={{ flex: 1 }}><Text style={st.tdStrong}>{String(v)}</Text>{narrow ? <Sub>{k}</Sub> : null}</View>
            ))}
            <View style={{ flex: 1 }}><Pill text={c.failed > 0 ? c.failed + ' failed' : c.queued > 0 ? S.statusSending : S.done} tone={c.failed > 0 ? 'warn' : 'ok'} /></View>
          </View>
        ))}
        {failed.map((c) => <Btn key={c.channel} label={'Retry ' + channelName(c.channel)} onPress={() => retry(c.channel)} disabled={busy} style={{ alignSelf: 'flex-start' }} />)}
        {failed.length ? <Sub>{S.retryNote}</Sub> : null}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={st.h2}>{S.messageLabel}</Text>
        <AnnouncementBody body={a.body_markdown} style={st.body} interactive={false} />
        {a.cta_label ? <Sub>{S.buttonPrefix} {a.cta_label}{a.cta_url ? ' · ' + a.cta_url : ''}</Sub> : null}
      </Card>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.card, borderRadius: 16, padding: 18, borderWidth: 1, borderColor: C.line, gap: 4 },
  h: { fontSize: 24, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  h2: { fontSize: 17, fontWeight: '700', color: C.ink },
  body: { fontSize: 15, lineHeight: 22, color: C.ink },
  sub: { fontSize: 14, lineHeight: 20, color: C.sub },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  btn: { minHeight: 44, paddingHorizontal: 18, borderRadius: 999, alignItems: 'center', justifyContent: 'center', ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  btnPrimary: { backgroundColor: C.coral },
  btnOutline: { borderWidth: 1, borderColor: 'rgba(17,17,17,0.18)', backgroundColor: C.card },
  btnGhost: { backgroundColor: 'transparent' },
  btnText: { fontSize: 15, fontWeight: '700', color: C.ink },
  pill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, alignSelf: 'flex-start' },
  pillText: { fontSize: 14, fontWeight: '600' },
  skeleton: { height: 44, borderRadius: 10, backgroundColor: C.canvas, marginTop: 8 },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.line },
  thead: { backgroundColor: C.canvas },
  th: { fontSize: 14, fontWeight: '700', color: C.sub },
  td: { fontSize: 14, color: C.ink },
  tdStrong: { fontWeight: '700', color: C.ink },
  statNum: { fontSize: 22, fontWeight: '800', color: C.ink },
  stepper: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  stepItem: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, paddingHorizontal: 10, borderRadius: 999 },
  stepItemActive: { backgroundColor: C.card, borderWidth: 1, borderColor: C.line },
  stepNum: { width: 24, height: 24, borderRadius: 12, backgroundColor: '#C9CDD3', alignItems: 'center', justifyContent: 'center' },
  stepNumText: { fontSize: 13, fontWeight: '800', color: C.ink },
  stepLabel: { fontSize: 14, color: C.sub, fontWeight: '600' },
  label: { fontSize: 14, fontWeight: '700', color: C.ink },
  counter: { fontSize: 14, color: C.sub },
  input: { minHeight: 48, borderWidth: 1, borderColor: 'rgba(17,17,17,0.16)', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, fontSize: 16, color: C.ink, backgroundColor: C.card },
  imageRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  thumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: C.line, minHeight: 64, ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}) },
  choiceSelected: { borderColor: C.coral, backgroundColor: '#FFF6F5' },
  choiceTitle: { fontSize: 16, fontWeight: '700', color: C.ink },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#C9CDD3', alignItems: 'center', justifyContent: 'center' },
  estimate: { backgroundColor: C.canvas, borderRadius: 12, padding: 14, gap: 2 },
  estimateNum: { fontSize: 28, fontWeight: '800', color: C.ink },
  warn: { backgroundColor: C.warnBg, borderRadius: 12, padding: 12 },
  warnText: { fontSize: 14, lineHeight: 20, color: C.warnInk },
  err: { fontSize: 14, color: C.link, fontWeight: '600' },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 10, flexWrap: 'wrap' },
  seg: { flexDirection: 'row', backgroundColor: C.canvas, borderRadius: 999, padding: 4, alignSelf: 'flex-start', gap: 4 },
  segBtn: { minHeight: 40, paddingHorizontal: 16, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
  segBtnActive: { backgroundColor: C.card },
  segText: { fontSize: 14, fontWeight: '600', color: C.sub },
  announceCard: { backgroundColor: C.card, borderRadius: 16, padding: 16, gap: 8, borderWidth: 1, borderColor: 'rgba(255,90,74,0.35)', ...(Platform.OS === 'web' ? ({ boxShadow: '0 6px 18px rgba(17,17,17,0.06)' } as any) : {}) },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.coral },
  cardLabel: { fontSize: 14, fontWeight: '700', color: C.link },
  xBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -10, marginTop: -10 },
  cardImage: { height: 140, borderRadius: 12, backgroundColor: C.canvas, alignItems: 'center', justifyContent: 'center' },
  cardTitle: { fontSize: 18, fontWeight: '800', color: C.ink },
  cardBody: { fontSize: 15, lineHeight: 22, color: '#3C4043' },
  cardCta: { alignSelf: 'flex-start', backgroundColor: C.coral, borderRadius: 999, paddingHorizontal: 18, minHeight: 44, justifyContent: 'center' },
  cardCtaText: { color: C.ink, fontWeight: '700', fontSize: 15 },
  lock: { backgroundColor: '#2C2C2E', borderRadius: 28, padding: 18, gap: 14, maxWidth: 420, width: '100%', alignSelf: 'center' },
  lockTime: { color: '#FFFFFF', fontSize: 44, fontWeight: '300', textAlign: 'center' },
  pushCard: { flexDirection: 'row', gap: 10, backgroundColor: 'rgba(255,255,255,0.92)', borderRadius: 18, padding: 12 },
  appIcon: { width: 32, height: 32, borderRadius: 8, backgroundColor: C.coral, alignItems: 'center', justifyContent: 'center' },
  pushApp: { fontSize: 12, color: C.sub, fontWeight: '600' },
  pushTime: { fontSize: 12, color: C.sub },
  pushTitle: { fontSize: 15, fontWeight: '700', color: C.ink },
  pushBody: { fontSize: 14, color: '#3C4043' },
  emailNative: { backgroundColor: C.card, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 18, gap: 10 },
});


