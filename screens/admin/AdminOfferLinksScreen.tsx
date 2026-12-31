/**
 * CTO-245: admin "Offer links" (replaces Promotions). One screen for mobile web, desktop web,
 * native iOS and native Android, built to Designer's 12-offer-links spec.
 * Views: list -> create -> created -> detail. Desktop (>= 1024) uses the table layout.
 * Embedded in the desktop admin console as a tab; pushed from the Admin Dashboard Quick Actions elsewhere.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View, TextInput, Pressable, ScrollView, StyleSheet, ActivityIndicator, Image, Modal,
  Platform, Share, useWindowDimensions, Switch, Animated,
} from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { Feather } from '../../components/VectorIcons';
import * as Clipboard from 'expo-clipboard';
import { OfferText as Text, OFFER_HEAD, OfferFade, OfferSheetIn, useOfferReducedMotion } from '../../components/offerLinks/OfferMotion';
import { OfferLaunchAction } from '../../components/offerLinks/OfferBillingLaunch';
import { OfferRevokeDialog } from '../../components/offerLinks/OfferRevokeDialog';
import OfferNativeDatePicker from '../../components/offerLinks/OfferNativeDatePicker';
import {
  adminListOfferLinks, adminCreateOfferLink, adminSetOfferLinkActive, adminOfferLinkRedemptions,
  adminGetOfferLinkSettings, adminSetOfferNewAccountDays,
  OfferPlan, OfferDurationUnit,
} from '../../services/offerLinkService';
import { offerUrl } from '../../utils/offerLink';
import { OFFER_COPY as T, OFFER_PLAN_LABELS, OFFER_SETTINGS } from '../../constants/offerLinksCopy';
import {
  linkStatus, OfferStatus, givesText, durationText, freeDurationText, planLabel, formatDate, whoText,
  usesText, shortCode, ALIAS_INPUT_RE, displayUrl,
} from '../../utils/offerLinksFormat';

const PHOTO = require('../../assets/offer/nyc-brownstone-street.jpg');
const HEAD = OFFER_HEAD;
const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' }) as string;
const C = { canvas: '#F2F3F5', ink: '#111111', coral: '#FF5A4A', tint: '#FFE9E6', link: '#C62F28', muted: '#5F6368', err: '#B3261E', line: 'rgba(17,17,17,.08)', input: 'rgba(17,17,17,.24)' };

type Link = {
  id: string; token: string; alias: string | null; label: string | null; plan: OfferPlan; audience: 'renter' | 'host';
  duration_value: number; duration_unit: OfferDurationUnit; max_uses: number | null; current_uses: number;
  expires_at: string | null; is_active: boolean; new_accounts_only: boolean; created_at: string; state?: string;
  path: string; clicks: number; signups: number; redemptions: number;
};
type ViewName = 'list' | 'create' | 'created' | 'detail';
type Filter = 'all' | 'active' | 'expired' | 'off';

const STATUS_LABEL: Record<OfferStatus, string> = { active: T.statusActive, used_up: T.statusUsedUp, expired: T.statusExpired, off: T.statusOff };

function Pill({ status }: { status: OfferStatus }) {
  const active = status === 'active';
  return (
    <View style={[s.pill, active ? { backgroundColor: C.ink } : { backgroundColor: '#fff', borderWidth: 1, borderColor: C.line }]}>
      <View style={[s.dot, status === 'active' || status === 'used_up' ? { backgroundColor: C.coral } : { borderWidth: 1.5, borderColor: active ? '#fff' : C.muted }]} />
      <Text style={[s.pillText, { color: active ? '#fff' : C.ink }]}>{STATUS_LABEL[status]}</Text>
    </View>
  );
}

function Bar({ used, max }: { used: number; max: number | null }) {
  if (max == null) return null;
  const pct = Math.max(0, Math.min(100, (used / Math.max(1, max)) * 100));
  return <View style={s.track}><View style={[s.fill, { width: `${pct}%` as any }]} /></View>;
}

function expiryText(l: Link): string {
  if (!l.expires_at) return T.noExpiry;
  const past = new Date(l.expires_at).getTime() <= Date.now();
  return `${past ? T.expiredPrefix : T.expiresPrefix} ${formatDate(l.expires_at)}`;
}

function codeText(l: Link, narrow: boolean): string {
  if (l.alias) return `${T.aliasPrefix} ${l.alias}`;
  return `${T.randomPrefix} ${narrow ? shortCode(l.token) : l.token}`;
}

async function copyText(text: string): Promise<boolean> {
  try { return await Clipboard.setStringAsync(text); } catch { return false; }
}

function Btn({ label, kind = 'primary', onPress, disabled, icon, style, testID, height = 48, textColor }: any) {
  const bg = kind === 'primary' ? C.coral : kind === 'danger' ? C.err : kind === 'ink' ? C.ink : kind === 'text' ? 'transparent' : '#fff';
  const fg = textColor || (kind === 'danger' || kind === 'ink' ? '#fff' : kind === 'text' ? C.link : C.ink);
  return (
    <Pressable testID={testID} accessibilityRole="button" accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={onPress}
      style={({ pressed }: any) => [s.btn, { backgroundColor: bg, minHeight: height }, kind === 'outline' && s.btnOutline, kind === 'dangerOutline' && [s.btnOutline, { borderColor: C.err }], disabled && { opacity: 0.6 }, pressed && { opacity: 0.85 }, style]}>
      {icon ? <Feather name={icon} size={18} color={kind === 'dangerOutline' ? C.err : fg} /> : null}
      <Text style={[s.btnText, { color: kind === 'dangerOutline' ? C.err : fg }]}>{label}</Text>
    </Pressable>
  );
}

function Header({ title, onBack, showBack }: { title: string; onBack: () => void; showBack: boolean }) {
  return (
    <View style={s.header}>
      {showBack ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={onBack} style={s.iconBtn}>
          <Feather name="arrow-left" size={22} color={C.ink} />
        </Pressable>
      ) : null}
      <Text accessibilityRole="header" style={s.headerTitle}>{title}</Text>
    </View>
  );
}

export default function AdminOfferLinksScreen({ embedded, route: routeProp, onExit }: { embedded?: boolean; route?: any; onExit?: () => void }) {
  const nav = useNavigation<any>();
  const routeNav = useRoute<any>();
  const route = routeProp || routeNav;
  const { width } = useWindowDimensions();
  const desktop = width >= OFFER_SETTINGS.desktopBreakpoint;
  const narrow = width < 360;

  const [view, setView] = useState<ViewName>('list');
  const [links, setLinks] = useState<Link[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Link | null>(null);
  const [created, setCreated] = useState<(Link & { name: string }) | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [settings, setSettings] = useState<{ billing_launched_at: string | null; new_account_days: number; gift_start_mode: string } | null>(null);
  const toastTimer = useRef<any>(null);

  const showToast = (t: string) => {
    setToast(t);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2500);
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      const res = await adminListOfferLinks(500, 0);
      const rows: Link[] = Array.isArray(res?.links) ? res.links : [];
      setLinks(rows);
      setSelected((cur) => (cur ? rows.find((r) => r.id === cur.id) || cur : cur));
      setSettings({ billing_launched_at: res?.billing_launched_at ?? null, gift_start_mode: res?.gift_start_mode ?? 'billing_launch', new_account_days: OFFER_SETTINGS.newAccountDays });
      try {
        const st = await adminGetOfferLinkSettings();
        if (st?.status === 'ok') setSettings({ billing_launched_at: st.billing_launched_at, gift_start_mode: st.gift_start_mode, new_account_days: st.new_account_days });
      } catch { /* settings RPC arrives with migration 252000 */ }
    } catch (e: any) {
      setError(T.loadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const id = route?.params?.linkId;
    if (id && links.length) {
      const l = links.find((x) => x.id === id);
      if (l) { setSelected(l); setView('detail'); }
    }
  }, [route?.params?.linkId, links]);

  const statusOf = (l: Link) => linkStatus(l);
  const counts = useMemo(() => ({
    all: links.length,
    active: links.filter((l) => ['active', 'used_up'].includes(statusOf(l))).length,
    expired: links.filter((l) => statusOf(l) === 'expired').length,
    off: links.filter((l) => statusOf(l) === 'off').length,
  }), [links]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return links.filter((l) => {
      const st = statusOf(l);
      if (filter === 'active' && !(st === 'active' || st === 'used_up')) return false;
      if (filter === 'expired' && st !== 'expired') return false;
      if (filter === 'off' && st !== 'off') return false;
      if (!q) return true;
      return (l.label || '').toLowerCase().includes(q) || (l.alias || '').toLowerCase().includes(q) || l.token.toLowerCase().includes(q);
    });
  }, [links, filter, query]);

  const goBack = () => {
    if (view === 'list') { if (onExit) { onExit(); return; } if (!embedded) { try { nav.goBack(); } catch { /* no-op */ } } return; }
    if (view === 'created') { setView('list'); load(); return; }
    setView('list');
  };

  const openDetail = (l: Link) => { setSelected(l); setView('detail'); };

  const copyLink = async (l: { path: string }) => {
    const ok = await copyText('https://' + displayUrl(l.path));
    if (ok) showToast(T.linkCopiedToast);
  };

  const shareLink = async (l: { path: string; duration_value: number; duration_unit: string; plan: string }, onFallback: () => void) => {
    const url = 'https://' + displayUrl(l.path);
    const message = T.shareText(`${freeDurationText(l.duration_value, l.duration_unit)} of ${planLabel(l.plan, 'public')}`);
    if (Platform.OS !== 'web') {
      try { await Share.share({ message: `${message} ${url}`, url }); } catch { /* dismissed */ }
      return;
    }
    const ns = typeof navigator !== 'undefined' ? (navigator as any).share : null;
    if (ns) { try { await ns.call(navigator, { title: 'Rhome', text: message, url }); return; } catch { /* fall through */ } }
    onFallback();
  };

  const title = view === 'list' ? T.listTitle : view === 'create' ? T.createTitle : view === 'detail' ? T.detailTitle : T.createdTitle;

  return (
    <View style={{ flex: 1, backgroundColor: C.canvas }} testID="admin-offer-links">
      {!(embedded && desktop && view === 'list') ? (
        <Header title={title} onBack={goBack} showBack={!!onExit || !(embedded && view === 'list') || view !== 'list'} />
      ) : null}
      {view === 'list' ? (
        <ListView {...{ links, visible, loading, error, filter, setFilter, counts, query, setQuery, desktop, narrow, embedded }}
          onNew={() => setView('create')} onOpen={openDetail} onCopy={copyLink} onRetry={load}
          settings={settings} onSettingsChanged={load} />
      ) : null}
      {view === 'create' ? (
        <CreateView desktop={desktop} narrow={narrow} links={links} newDays={settings?.new_account_days ?? OFFER_SETTINGS.newAccountDays}
          beta={!settings?.billing_launched_at}
          onCreated={(c: any) => { setCreated(c); setView('created'); load(); }} />
      ) : null}
      {view === 'created' && created ? (
        <CreatedView link={created} desktop={desktop} narrow={narrow} beta={!settings?.billing_launched_at}
          onShare={(fb: any) => shareLink(created, fb)}
          onView={() => { const l = links.find((x) => x.id === created.id); openDetail(l || created); }}
          onDone={() => { setView('list'); load(); }} />
      ) : null}
      {view === 'detail' && selected ? (
        <DetailView link={selected} desktop={desktop} narrow={narrow}
          onCopy={() => copyLink(selected)} onShare={(fb: any) => shareLink(selected, fb)} onChanged={load} />
      ) : null}
      {toast ? <View style={s.toast} accessibilityLiveRegion="polite"><Text style={s.toastText}>{toast}</Text></View> : null}
    </View>
  );
}

// ---------------- List ----------------
function ListView(p: any) {
  const { links, visible, loading, error, filter, setFilter, counts, query, setQuery, desktop, narrow } = p;
  const chips: [Filter, string, number][] = [['all', T.filterAll, counts.all], ['active', T.filterActive, counts.active], ['expired', T.filterExpired, counts.expired], ['off', T.filterOff, counts.off]];
  const chipRow = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 4 }}>
      {chips.map(([k, label, n]) => (
        <Pressable key={k} accessibilityRole="button" accessibilityState={{ selected: filter === k }} onPress={() => setFilter(k)}
          style={[s.chip, filter === k && { backgroundColor: C.ink, borderColor: C.ink }]} testID={`offer-filter-${k}`}>
          <Text style={[s.chipText, filter === k && { color: '#fff' }]}>{label} {n}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
  const search = (
    <View style={[s.search, desktop && { width: 320 }]}>
      <Feather name="search" size={18} color={C.muted} />
      <TextInput value={query} onChangeText={setQuery} placeholder={T.searchPlaceholder} placeholderTextColor={C.muted}
        accessibilityLabel={T.searchPlaceholder} style={s.searchInput} />
    </View>
  );

  if (loading) return <ActivityIndicator style={{ marginTop: 40 }} color={C.ink} />;

  return (
    <ScrollView contentContainerStyle={{ padding: desktop ? 0 : 16, paddingBottom: 120, gap: 12 }} testID="offer-list">
      {desktop ? (
        <View style={s.pageHead}>
          <View>
            <Text accessibilityRole="header" style={s.pageTitle}>{T.listTitle}</Text>
            <Text style={s.sub}>{T.listSubtitle}</Text>
          </View>
          <Btn label={T.newLink} onPress={p.onNew} testID="offer-new" />
        </View>
      ) : (
        <Btn label={T.newLink} onPress={p.onNew} testID="offer-new" />
      )}
      {error ? (
        <View style={s.card}><Text style={{ color: C.err, fontSize: 15 }} accessibilityRole="alert">{error}</Text><Btn label={T.retry} kind="outline" onPress={p.onRetry} /></View>
      ) : null}
      {!error && links.length === 0 ? (
        <View style={[s.card, { alignItems: 'center', paddingVertical: 36, gap: 12 }]} testID="offer-empty">
          <View style={s.emptyIcon}><Feather name="gift" size={28} color={C.muted} /></View>
          <Text style={s.cardTitle}>{T.emptyTitle}</Text>
          <Text style={[s.sub, { textAlign: 'center', maxWidth: 420 }]}>{T.emptyBody}</Text>
          <Btn label={T.createLink} onPress={p.onNew} />
        </View>
      ) : null}
      {links.length > 0 ? (
        desktop ? <View style={s.toolbar}><View style={{ flex: 1 }}>{chipRow}</View>{search}</View> : <>{chipRow}{search}</>
      ) : null}
      {links.length > 0 && visible.length === 0 ? <Text style={[s.sub, { padding: 12 }]}>{T.noMatches}</Text> : null}

      {visible.length > 0 && desktop ? (
        <View style={[s.card, { padding: 0, overflow: 'hidden' }]} testID="offer-table">
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ flex: 1, width: '100%', minWidth: 1060 }}>
          <View style={[s.tr, s.thead]}>
            {[T.colNameGift, T.colLink, T.colStatus, T.colUses, T.colExpiry, T.clicks, T.signups, T.redeemed, '', ''].map((h, i) => (
              <Text key={i} style={[s.th, colStyle(i)]}>{h}</Text>
            ))}
          </View>
          {visible.map((l: Link) => {
            const st = linkStatus(l);
            return (
              <Pressable key={l.id} onPress={() => p.onOpen(l)} accessibilityRole="button" style={[s.tr, s.trow]} testID="offer-row">
                <View style={colStyle(0)}>
                  <Text style={s.name} numberOfLines={1}>{l.label || T.untitled}</Text>
                  <Text style={s.sub}>{givesText(l.duration_value, l.duration_unit, l.plan)}</Text>
                </View>
                <Text style={[s.mono, colStyle(1)]} numberOfLines={1}>{l.alias || shortCode(l.token)}</Text>
                <View style={[colStyle(2), { alignItems: 'flex-start' }]}><Pill status={st} /></View>
                <View style={[colStyle(3), { gap: 6, paddingRight: 12 }]}>
                  <Text style={s.cell}>{usesText(l.current_uses, l.max_uses)}</Text>
                  <Bar used={l.current_uses} max={l.max_uses} />
                </View>
                <Text style={[s.cell, colStyle(4)]}>{l.expires_at && new Date(l.expires_at).getTime() > Date.now() ? formatDate(l.expires_at) : expiryText(l)}</Text>
                <Text style={[s.cell, colStyle(5)]}>{l.clicks}</Text>
                <Text style={[s.cell, colStyle(6)]}>{l.signups}</Text>
                <Text style={[s.cell, colStyle(7)]}>{l.redemptions}</Text>
                <Pressable accessibilityRole="button" accessibilityLabel={T.copyLink} onPress={(e: any) => { e?.stopPropagation?.(); p.onCopy(l); }} style={[s.iconBtn, colStyle(8)]}>
                  <Feather name="copy" size={18} color={C.ink} />
                </Pressable>
                <View style={[s.iconBtn, colStyle(9)]}><Feather name="chevron-right" size={20} color={C.muted} /></View>
              </Pressable>
            );
          })}
          </View>
        </ScrollView>
        </View>
      ) : null}

      {visible.length > 0 && !desktop ? visible.map((l: Link) => {
        const st = linkStatus(l);
        const label = `${l.label || T.untitled}, ${l.alias ? 'alias ' + l.alias : 'random code ' + l.token}, ${givesText(l.duration_value, l.duration_unit, l.plan)}, ${STATUS_LABEL[st].toLowerCase()}, ${usesText(l.current_uses, l.max_uses)}, ${expiryText(l)}, ${l.clicks} clicks, ${l.signups} sign-ups, ${l.redemptions} redeemed`;
        return (
          <Pressable key={l.id} onPress={() => p.onOpen(l)} accessibilityRole="button" accessibilityLabel={label} style={[s.card, { gap: 10 }]} testID="offer-card">
            <View style={s.rowBetween}><Text style={[s.name, { flex: 1 }]}>{l.label || T.untitled}</Text><Pill status={st} /></View>
            <Text style={s.mono}>{codeText(l, narrow)}</Text>
            <Text style={s.cell}>{givesText(l.duration_value, l.duration_unit, l.plan)}</Text>
            <View style={s.rowBetween}><Text style={s.cell}>{usesText(l.current_uses, l.max_uses)}</Text><Text style={s.sub}>{expiryText(l)}</Text></View>
            <Bar used={l.current_uses} max={l.max_uses} />
            <View style={[s.rowBetween, { marginTop: 4 }]}>
              {[[l.clicks, T.clicks], [l.signups, T.signups], [l.redemptions, T.redeemed]].map(([v, lab], i) => (
                <View key={i} style={{ flex: 1 }}><Text style={s.statVal}>{v}</Text><Text style={s.sub}>{lab}</Text></View>
              ))}
            </View>
          </Pressable>
        );
      }) : null}

      <SettingsCard settings={p.settings} onChanged={p.onSettingsChanged} />
    </ScrollView>
  );
}

function colStyle(i: number) {
  if (i >= 8) return { width: 44, flexGrow: 0, flexShrink: 0, flexBasis: 44 } as any;
  const flex = [1.5, 1.1, 1.05, 1.2, 1.25, 0.55, 0.7, 0.8][i];
  return { flex, flexBasis: 0, minWidth: 0 } as any;
}

function SettingsCard({ settings, onChanged }: any) {
  const [days, setDays] = useState(String(settings?.new_account_days ?? OFFER_SETTINGS.newAccountDays));
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => { if (settings?.new_account_days) setDays(String(settings.new_account_days)); }, [settings?.new_account_days]);
  const launched = settings?.billing_launched_at;
  const run = async (fn: () => Promise<any>) => {
    setMsg(null);
    try { const r = await fn(); setMsg(r?.status === 'invalid' ? T.errorBody : T.saved); onChanged?.(); }
    catch { setMsg('Gift settings need the latest database update.'); }
  };
  return (
    <View style={[s.card, { gap: 10, marginTop: 12 }]} testID="offer-settings">
      <Text style={s.cardTitle}>{T.settingsTitle}</Text>
      <Text style={s.cell}>{launched ? T.billingSet(formatDate(launched)) : T.billingNotYet}</Text>
      {Platform.OS !== 'web' && !launched ? <OfferLaunchAction onLaunched={() => onChanged?.()} /> : null}
      <Text style={s.label}>{T.newDaysLabel}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput value={days} onChangeText={setDays} keyboardType="number-pad" accessibilityLabel={T.newDaysLabel} style={[s.input, { width: 104 }]} />
        <Btn label={T.save} kind="outline" onPress={() => run(() => adminSetOfferNewAccountDays(parseInt(days, 10)))} />
      </View>
      {msg ? <Text style={s.sub} accessibilityLiveRegion="polite">{msg}</Text> : null}
    </View>
  );
}

// ---------------- Create ----------------
type FormErr = { field: string; message: string };

function CreateView({ desktop, narrow, links, newDays, beta, onCreated }: any) {
  const [name, setName] = useState('');
  const [plan, setPlan] = useState<OfferPlan>('plus');
  const [amount, setAmount] = useState('3');
  const [unit, setUnit] = useState<OfferDurationUnit>('month');
  const [who, setWho] = useState<'one' | 'limit' | 'unlimited'>('one');
  const [limit, setLimit] = useState(50);
  const [expiry, setExpiry] = useState('');
  const [newOnly, setNewOnly] = useState(false);
  const [alias, setAlias] = useState('');
  const [errors, setErrors] = useState<FormErr[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const summaryRef = useRef<any>(null);
  const sectionRefs = useRef<Record<number, any>>({});
  const createScroll = useRef<any>(null);
  const jumpToField = (field: string) => {
    const n = field === 'name' || field === 'plan' ? 1 : field === 'duration' || field === 'duration_unit' ? 2 : field === 'alias' ? 4 : 3;
    const el = sectionRefs.current[n];
    if (!el) return;
    if (Platform.OS === 'web' && el.scrollIntoView) {
      el.scrollIntoView({ block: 'center', behavior: 'auto' });
      const input = el.querySelector?.('[aria-label]') && Array.from(el.querySelectorAll('input') as NodeListOf<HTMLInputElement>).find((i) => {
        const labels: Record<string, string> = { name: T.nameLabel, duration: T.freeTimeLabel, limit: 'Limit', expiry: T.expiryLabel, alias: T.aliasLabel };
        return i.getAttribute('aria-label') === labels[field];
      });
      (input as any)?.focus?.({ preventScroll: true });
    } else {
      // Native: scroll relative to the scroll view's content.
      const inner = createScroll.current?.getInnerViewNode?.() ?? createScroll.current?.getInnerViewRef?.();
      if (inner && el.measureLayout) {
        el.measureLayout(inner, (_x: number, y: number) => createScroll.current?.scrollTo?.({ y: Math.max(0, y - 12), animated: false }), () => {});
      }
    }
  };

  const maxUses = who === 'one' ? 1 : who === 'limit' ? limit : null;
  const aliasAllowed = maxUses == null || maxUses > 1;
  const aliasTrim = alias.trim().toUpperCase();
  const taken = aliasTrim && links.some((l: Link) => (l.alias || '').toUpperCase() === aliasTrim);
  const errFor = (f: string) => errors.find((e) => e.field === f)?.message;

  const expiryIso = (): string | null | 'invalid' => {
    if (!expiry.trim()) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiry.trim())) return 'invalid';
    // End of the chosen day, New York time (approximated with the -05:00/-04:00 offset of that date).
    const probe = new Date(`${expiry.trim()}T12:00:00Z`);
    const off = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', timeZoneName: 'shortOffset' }).formatToParts(probe).find((x) => x.type === 'timeZoneName')?.value || 'GMT-5';
    const m = off.match(/GMT([+-]\d+)/);
    const h = m ? parseInt(m[1], 10) : -5;
    const d = new Date(`${expiry.trim()}T23:59:59${h <= -5 ? '-05:00' : '-04:00'}`);
    if (isNaN(d.getTime()) || d.getTime() <= Date.now()) return 'invalid';
    return d.toISOString();
  };

  const validate = (): FormErr[] => {
    const e: FormErr[] = [];
    if (!name.trim()) e.push({ field: 'name', message: T.errName });
    if (!plan) e.push({ field: 'plan', message: T.errPlan });
    const n = Number(amount);
    if (!/^\d+$/.test(amount.trim()) || n < 1) e.push({ field: 'duration', message: T.errDuration });
    if (who === 'limit' && (!Number.isInteger(limit) || limit < 1)) e.push({ field: 'limit', message: T.errLimit });
    if (expiryIso() === 'invalid') e.push({ field: 'expiry', message: T.errExpiry });
    if (aliasTrim) {
      if (!aliasAllowed) e.push({ field: 'alias', message: T.errAliasOnePerson });
      else if (!ALIAS_INPUT_RE.test(aliasTrim)) e.push({ field: 'alias', message: T.errAliasChars });
      else if (taken) e.push({ field: 'alias', message: T.errAliasTaken(`${aliasTrim}-NYC`) });
    }
    return e;
  };

  const submit = async () => {
    setServerError(null);
    const e = validate();
    setErrors(e);
    if (e.length) { setTimeout(() => summaryRef.current?.focus?.(), 50); return; }
    setSubmitting(true);
    try {
      const exp = expiryIso();
      const res = await adminCreateOfferLink({
        plan, durationValue: Number(amount), durationUnit: unit, maxUses, expiresAt: typeof exp === 'string' ? exp : null,
        newAccountsOnly: newOnly, alias: aliasTrim && aliasAllowed ? aliasTrim : null, label: name.trim(),
      });
      if (res?.status === 'created') {
        onCreated({ ...res, label: name.trim(), name: name.trim(), current_uses: 0, clicks: 0, signups: 0, redemptions: 0, created_at: new Date().toISOString(), path: res.path });
        return;
      }
      if (res?.status === 'alias_taken') setErrors([{ field: 'alias', message: T.errAliasTaken(`${aliasTrim}-NYC`) }]);
      else if (res?.status === 'alias_not_allowed') setErrors([{ field: 'alias', message: T.errAliasOnePerson }]);
      else if (res?.status === 'invalid') setErrors([{ field: res.field === 'duration_value' ? 'duration' : res.field, message: res.field === 'alias' ? T.errAliasChars : res.field === 'expires_at' ? T.errExpiry : T.errDuration }]);
      else setServerError(T.createFailed);
    } catch { setServerError(T.createFailed); }
    finally { setSubmitting(false); }
  };

  const n = Math.max(1, Number(amount) || 1);
  const Err = ({ field }: { field: string }) => {
    const m = errFor(field);
    return m ? <View style={s.errRow} accessibilityRole="alert"><Feather name="alert-circle" size={16} color={C.err} /><Text style={s.errText}>{m}</Text></View> : null;
  };

  const planCard = (key: OfferPlan) => {
    const pl = OFFER_PLAN_LABELS[key];
    const sel = plan === key;
    return (
      <Pressable key={key} accessibilityRole="radio" accessibilityState={{ checked: sel }} onPress={() => setPlan(key)}
        style={[s.planCard, narrow && { width: '100%' }, sel && s.planCardSel]} testID={`offer-plan-${key}`}>
        <View style={[s.radio, sel && s.radioSel]}>{sel ? <View style={s.radioDot} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={s.planName}>{pl.admin}</Text>
          <Text style={s.sub}>{pl.price}/mo {T.afterBeta}</Text>
        </View>
      </Pressable>
    );
  };

  const whoRow = (key: 'one' | 'limit' | 'unlimited', label: string, hint: string) => {
    const sel = who === key;
    return (
      <Pressable accessibilityRole="radio" accessibilityState={{ checked: sel }} onPress={() => setWho(key)} style={[s.whoRow, sel && s.whoRowSel]}>
        <View style={[s.radio, sel && s.radioSel]}>{sel ? <View style={s.radioDot} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text style={s.planName}>{label}</Text>
          <Text style={s.sub}>{hint}</Text>
          {key === 'limit' && sel ? (
            <View style={s.stepper}>
              <Pressable accessibilityRole="button" accessibilityLabel="Decrease limit" onPress={() => setLimit((v) => Math.max(1, v - 1))} style={s.stepBtn}><Feather name="minus" size={18} color={C.ink} /></Pressable>
              <TextInput value={String(limit)} onChangeText={(t) => setLimit(parseInt(t.replace(/\D/g, ''), 10) || 0)} keyboardType="number-pad" accessibilityLabel="Limit" style={[s.input, { width: 80, textAlign: 'center' }, errFor('limit') && s.inputErr]} />
              <Pressable accessibilityRole="button" accessibilityLabel="Increase limit" onPress={() => setLimit((v) => v + 1)} style={s.stepBtn}><Feather name="plus" size={18} color={C.ink} /></Pressable>
            </View>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const summaryRows: [string, string][] = [
    [T.sumGives, givesText(n, unit, plan)],
    [T.sumWho, whoText(maxUses)],
    [T.sumExpiry, expiry.trim() && expiryIso() !== 'invalid' ? formatDate(expiryIso() as string) : T.noExpiry],
    [T.sumNewOnly, newOnly ? T.yes : T.no],
  ];

  const preview = (
    <View style={s.previewWrap} testID="offer-preview">
      <Text style={s.previewEyebrow}>{T.previewEyebrow}</Text>
      <View style={s.previewCard}>
        <Image source={PHOTO} style={{ width: '100%', height: 120 }} resizeMode="cover" accessibilityLabel={T.photoAlt} />
        <View style={{ padding: 16, alignItems: 'center', gap: 8 }}>
          <View style={s.previewBadge}><Feather name="gift" size={20} color={C.ink} /></View>
          <Text style={s.sub}>{T.giftFrom}</Text>
          <OfferFade ms={120} changeKey={[n, unit, plan, beta, newOnly].join('|')}>
            <Text style={s.previewH}>{T.headlinePre}<Text style={s.hl}>{freeDurationText(n, unit)}</Text>{T.headlinePost(planLabel(plan, 'public'))}</Text>
          </OfferFade>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap', justifyContent: 'center' }}>
            {beta ? <View style={s.miniChip}><Text style={s.miniChipText}>{T.betaNoteTitle}</Text></View> : null}
            {newOnly ? <View style={s.miniChip}><Text style={s.miniChipText}>{T.chipNewOnly}</Text></View> : null}
          </View>
          <View style={[s.btn, { backgroundColor: C.coral, alignSelf: 'stretch' }]}><Text style={s.btnText}>{T.signUpToClaim}</Text></View>
        </View>
      </View>
    </View>
  );

  const form = (
    <View style={{ gap: 12, flex: 1 }}>
      {errors.length ? (
        <View ref={summaryRef} style={s.summary} accessibilityRole="alert" testID="offer-error-summary" {...({ tabIndex: -1 } as any)}>
          <Text style={s.summaryTitle}>{T.fixSummary(errors.length)}</Text>
          {errors.map((e, i) => (
            <Pressable key={i} accessibilityRole="link" onPress={() => jumpToField(e.field)} style={{ minHeight: 44, justifyContent: 'center' }}>
              <Text style={s.summaryItem}>• {e.message}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {serverError ? <Text style={s.errText} accessibilityRole="alert">{serverError}</Text> : null}

      <View ref={(el: any) => { sectionRefs.current[1] = el; }} style={[s.card, { gap: 10 }]}>
        <Text style={s.sectionTitle}>1 · {T.secBasics}</Text>
        <Text style={s.label}>{T.nameLabel}</Text>
        <TextInput value={name} onChangeText={setName} placeholder={T.namePlaceholder} placeholderTextColor={C.muted} accessibilityLabel={T.nameLabel}
          style={[s.input, errFor('name') && s.inputErr]} maxLength={120} testID="offer-name" />
        <Err field="name" />
        <Text style={s.sub}>{T.nameHint}</Text>
        <Text style={[s.label, { marginTop: 6 }]}>{T.planLabel}</Text>
        <Text style={s.groupLabel}>{T.renterPlans}</Text>
        <View style={s.planGrid}>{(['plus', 'elite'] as OfferPlan[]).map(planCard)}</View>
        <Text style={s.groupLabel}>{T.hostPlans}</Text>
        <View style={s.planGrid}>{(['starter', 'pro', 'business'] as OfferPlan[]).map(planCard)}</View>
        <Err field="plan" />
      </View>

      <View ref={(el: any) => { sectionRefs.current[2] = el; }} style={[s.card, { gap: 10 }]}>
        <Text style={s.sectionTitle}>2 · {T.secGift}</Text>
        <Text style={s.label}>{T.freeTimeLabel}</Text>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <TextInput value={amount} onChangeText={setAmount} keyboardType="number-pad" accessibilityLabel={T.freeTimeLabel}
            style={[s.input, { width: narrow ? 76 : 104, textAlign: 'center' }, errFor('duration') && s.inputErr]} testID="offer-amount" />
          <View style={s.segment} accessibilityRole="radiogroup">
            {(['day', 'week', 'month'] as OfferDurationUnit[]).map((u) => (
              <Pressable key={u} accessibilityRole="radio" accessibilityState={{ checked: unit === u }} onPress={() => setUnit(u)} style={[s.segItem, unit === u && { backgroundColor: C.ink }]}>
                <Text style={[s.segText, unit === u && { color: '#fff' }]}>{u === 'day' ? T.unitDay : u === 'week' ? T.unitWeek : T.unitMonth}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Err field="duration" />
      </View>

      <View ref={(el: any) => { sectionRefs.current[3] = el; }} style={[s.card, { gap: 10 }]}>
        <Text style={s.sectionTitle}>3 · {T.secWho}</Text>
        <Text style={s.label}>{T.whoLabel}</Text>
        <View accessibilityRole="radiogroup" style={{ gap: 8 }}>
          {whoRow('one', T.onePerson, T.onePersonHint)}
          {whoRow('limit', T.limitPeople, T.limitPeopleHint)}
          {whoRow('unlimited', T.unlimited, T.unlimitedHint)}
        </View>
        <Err field="limit" />
        <View style={[s.rowBetween, { marginTop: 6 }]}>
          <Text style={s.label}>{T.expiryLabel}</Text>
          <View style={s.tag}><Text style={s.tagText}>{T.optional}</Text></View>
        </View>
        {Platform.OS === 'web' ? (
          React.createElement('input', {
            type: 'date', value: expiry, 'aria-label': T.expiryLabel, 'data-testid': 'offer-expiry',
            onChange: (e: any) => setExpiry(e.target.value),
            style: { height: 48, borderRadius: 12, border: `1px solid ${errFor('expiry') ? C.err : C.input}`, padding: '0 12px', fontSize: 16, fontFamily: 'Inter, sans-serif', color: C.ink, background: '#fff' },
          })
        ) : (
          <OfferNativeDatePicker value={expiry} onChange={setExpiry} error={!!errFor('expiry')} />
        )}
        <Err field="expiry" />
        <Text style={s.sub}>{T.expiryHint}</Text>
        <View style={[s.rowBetween, { marginTop: 6 }]}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{T.newOnlyLabel}</Text>
            <Text style={s.sub}>{T.newOnlyHelper(newDays)}</Text>
          </View>
          <Switch value={newOnly} onValueChange={setNewOnly} accessibilityRole="switch" accessibilityLabel={T.newOnlyLabel} trackColor={{ true: C.coral, false: '#D1D5DB' }} {...({ 'aria-checked': newOnly } as any)} />
        </View>
      </View>

      <View ref={(el: any) => { sectionRefs.current[4] = el; }} style={[s.card, { gap: 10 }]}>
        <Text style={s.sectionTitle}>4 · {T.secLink}</Text>
        <View style={s.rowBetween}>
          <Text style={s.label}>{T.aliasLabel}</Text>
          <View style={s.tag}><Text style={s.tagText}>{T.optional}</Text></View>
        </View>
        <View style={[s.aliasBox, errFor('alias') && s.inputErr, !aliasAllowed && { opacity: 0.6 }]}>
          {!narrow ? <Text style={[s.mono, { color: C.muted }]}>{T.aliasPrefixUrl}</Text> : null}
          <TextInput value={alias} onChangeText={setAlias} autoCapitalize="characters" editable={aliasAllowed} accessibilityLabel={T.aliasLabel}
            placeholder={narrow ? T.aliasLabel : ''} placeholderTextColor={C.muted} style={[s.aliasInput, { fontFamily: MONO }]} maxLength={24} testID="offer-alias" />
        </View>
        <Err field="alias" />
        {!errFor('alias') && aliasTrim && aliasAllowed && ALIAS_INPUT_RE.test(aliasTrim) && !taken ? <Text style={[s.sub, { color: '#1B7F4B' }]}>{T.aliasAvailable(aliasTrim)}</Text> : null}
        <Text style={s.sub}>{T.aliasHint}</Text>
      </View>

      {!desktop ? preview : null}
      <Btn label={submitting ? T.creating : T.submit} onPress={submit} disabled={submitting} testID="offer-submit" />
    </View>
  );

  return (
    <ScrollView ref={createScroll} contentContainerStyle={{ padding: desktop ? 0 : 16, paddingBottom: 120 }} keyboardShouldPersistTaps="handled" testID="offer-create">
      {desktop ? (
        <View style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
          {form}
          <View style={{ width: 360, ...(Platform.OS === 'web' ? ({ position: 'sticky', top: 16 } as any) : {}) }}>
            {preview}
            <View style={[s.card, { gap: 8, marginTop: 12 }]}>
              <Text style={s.cardTitle}>{T.summaryTitle}</Text>
              {summaryRows.map(([k, v]) => <View key={k} style={s.rowBetween}><Text style={[s.sub, { flexShrink: 1 }]}>{k}</Text><Text style={[s.cell, { flex: 1, textAlign: 'right' }]}>{v}</Text></View>)}
            </View>
          </View>
        </View>
      ) : form}
    </ScrollView>
  );
}

// ---------------- Share fallback ----------------
function ShareFallback({ url, visible, onClose, onCopied }: { url: string; visible: boolean; onClose: () => void; onCopied: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onClose}>
      <Pressable style={[s.scrim, { backgroundColor: 'transparent' }]} onPress={onClose} accessibilityLabel="Close">
        <OfferFade ms={200} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(17,17,17,.45)' }]} />
        <OfferSheetIn desktop style={{ width: '100%', maxWidth: 440 }}><Pressable style={s.dialog} onPress={() => {}} accessibilityViewIsModal>
          <Text style={s.cardTitle}>{T.shareTitle}</Text>
          <Text style={[s.mono, { fontSize: 15 }]} selectable>{url}</Text>
          <Text style={s.sub}>{T.shareFallbackNote}</Text>
          <Btn label={T.shareCopy} icon="copy" kind="outline" onPress={async () => { await copyText(url); onCopied(); onClose(); }} />
          {Platform.OS === 'web' ? (
            <>
              <Btn label={T.shareEmail} icon="mail" kind="outline" onPress={() => { window.location.href = `mailto:?subject=${encodeURIComponent('A gift from Rhome')}&body=${encodeURIComponent(url)}`; }} />
              <Btn label={T.shareSms} icon="message-square" kind="outline" onPress={() => { window.location.href = `sms:?&body=${encodeURIComponent(url)}`; }} />
            </>
          ) : null}
        </Pressable></OfferSheetIn>
      </Pressable>
    </Modal>
  );
}

// Copy button: crossfades between "Copy link" and "Copied" in 150ms (100ms or less with reduced motion).
function CopyCrossfade({ copied, onPress }: { copied: boolean; onPress: () => void }) {
  return (
    <View style={{ alignSelf: 'stretch' }} testID="offer-copy-wrap">
      <Btn label={copied ? T.copied : T.copyLink} icon={copied ? 'check' : 'copy'} kind={copied ? 'ink' : 'primary'} onPress={onPress} height={56} style={{ alignSelf: 'stretch' }} testID="offer-copy" />
      <CopyOverlay copied={copied} />
    </View>
  );
}

function CopyOverlay({ copied }: { copied: boolean }) {
  const reduced = useOfferReducedMotion();
  const v = React.useRef(new Animated.Value(0)).current;
  const prev = React.useRef(copied);
  const [from, setFrom] = useState<boolean | null>(null);
  useEffect(() => {
    if (prev.current === copied) return;
    setFrom(prev.current);
    prev.current = copied;
    v.setValue(1);
    const a = Animated.timing(v, { toValue: 0, duration: reduced === false ? 150 : 100, useNativeDriver: Platform.OS !== 'web' });
    a.start(({ finished }) => { if (finished) setFrom(null); });
    return () => a.stop();
  }, [copied, reduced, v]);
  if (from === null) return null;
  return (
    <Animated.View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" {...({ 'aria-hidden': true } as any)}
      style={[StyleSheet.absoluteFill, s.btn, { backgroundColor: from ? C.ink : C.coral, opacity: v }]}>
      <Feather name={from ? 'check' : 'copy'} size={18} color={from ? '#fff' : C.ink} />
      <Text style={[s.btnText, { color: from ? '#fff' : C.ink }]}>{from ? T.copied : T.copyLink}</Text>
    </Animated.View>
  );
}

// ---------------- Created ----------------
function CreatedView({ link, desktop, narrow, beta, onShare, onView, onDone }: any) {
  const [copied, setCopied] = useState(false);
  const [manual, setManual] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const url = 'https://' + displayUrl(link.path);
  const shown = displayUrl(link.path);
  const copy = async () => {
    const ok = await copyText(url);
    if (!ok) { setManual(true); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };
  const rows: [string, string][] = [
    [T.sumGives, givesText(link.duration_value, link.duration_unit, link.plan)],
    [T.sumWho, whoText(link.max_uses)],
    [T.sumExpiry, link.expires_at ? formatDate(link.expires_at) : T.noExpiry],
    [T.sumNewOnly, link.new_accounts_only ? T.yes : T.no],
    [T.sumStart, beta ? T.startAtLaunch : T.startImmediately],
  ];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 120, alignItems: 'center' }} testID="offer-created">
      <View style={{ width: '100%', maxWidth: 560, gap: 14, alignItems: 'center' }}>
        <View style={s.successCircle}><Feather name="check" size={36} color={C.ink} /></View>
        <Text accessibilityRole="header" style={s.createdTitle}>{T.createdTitle}</Text>
        <Text style={s.sub}>{T.createdReady(link.name || link.label || T.untitled)}</Text>
        <View style={s.linkBox}>
          <Text style={s.previewEyebrow}>{T.yourLink}</Text>
          {narrow ? (
            <Text style={s.linkUrl} selectable>{'rhomeapp.io/offer/\n'}<Text style={{ fontWeight: '700' }}>{link.alias || link.token}</Text></Text>
          ) : (
            <Text style={s.linkUrl} selectable>{'rhomeapp.io/offer/'}<Text style={{ fontWeight: '700' }}>{link.alias || link.token}</Text></Text>
          )}
        </View>
        <CopyCrossfade copied={copied} onPress={copy} />
        {copied ? <OfferFade ms={150}><Text style={s.sub} accessibilityLiveRegion="polite" {...({ role: 'status' } as any)}>{T.copiedNote}</Text></OfferFade> : null}
        {manual ? <Text style={s.sub} selectable>{shown} · {desktop ? T.copyManualDesktop : T.copyManualMobile}</Text> : null}
        <Btn label={T.share} icon="share-2" kind="outline" onPress={() => onShare(() => setShareOpen(true))} style={{ alignSelf: 'stretch' }} testID="offer-share" />
        <View style={[s.card, { alignSelf: 'stretch', gap: 8 }]}>
          {rows.map(([k, v]) => <View key={k} style={s.rowBetween}><Text style={[s.sub, { flexShrink: 1 }]}>{k}</Text><Text style={[s.cell, { flex: 1, textAlign: 'right' }]}>{v}</Text></View>)}
        </View>
        <Btn label={T.viewLink} kind="outline" onPress={onView} style={{ alignSelf: 'stretch' }} />
        <Btn label={T.done} kind="text" onPress={onDone} />
      </View>
      <ShareFallback url={url} visible={shareOpen} onClose={() => setShareOpen(false)} onCopied={() => setCopied(true)} />
    </ScrollView>
  );
}

// ---------------- Detail ----------------
function DetailView({ link, desktop, narrow, onCopy, onShare, onChanged }: any) {
  const l: Link = link;
  const [reds, setReds] = useState<any[]>([]);
  const [showAll, setShowAll] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const st = linkStatus(l);
  const url = 'https://' + displayUrl(l.path);

  const loadReds = useCallback(async () => {
    try { const r = await adminOfferLinkRedemptions(l.id); setReds(Array.isArray(r?.redemptions) ? r.redemptions : []); } catch { setReds([]); }
  }, [l.id]);
  useEffect(() => { loadReds(); }, [loadReds]);

  const setActive = async (active: boolean) => {
    setBusy(true);
    try { await adminSetOfferLinkActive(l.id, active); await onChanged?.(); } catch { /* surfaced by reload */ }
    setBusy(false);
    setConfirm(false);
  };

  const [revokeId, setRevokeId] = useState<string | null>(null);
  const revoke = (grantId: string) => setRevokeId(grantId);

  const exportCsv = () => {
    const head = 'name,email,redeemed_at,new_account,platform,starts_at,ends_at,status';
    const lines = reds.map((r) => [r.display_name || '', r.email || '', r.redeemed_at, r.is_new_user ? 'new' : 'existing', r.platform || '', r.starts_at || '', r.ends_at || '', r.grant_revoked_at ? 'revoked' : r.status]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','));
    const csv = [head, ...lines].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `offer-${l.alias || l.token}.csv`;
      a.click();
    } else {
      Share.share({ message: csv }).catch(() => {});
    }
  };

  const left = l.max_uses == null ? null : Math.max(0, l.max_uses - l.current_uses);
  const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0);
  const shown = showAll ? reds : reds.slice(0, 5);
  const info: [string, string][] = [
    [T.sumGives, givesText(l.duration_value, l.duration_unit, l.plan)],
    [T.sumWho, whoText(l.max_uses)],
    [T.sumExpiry, l.expires_at ? formatDate(l.expires_at) : T.noExpiry],
    [T.sumNewOnly, l.new_accounts_only ? T.yes : T.no],
    [T.rowCreated, formatDate(l.created_at)],
  ];

  const confirmUi = (
    <Modal visible={confirm} transparent animationType="none" onRequestClose={() => setConfirm(false)}>
      <Pressable style={[s.scrim, { backgroundColor: 'transparent' }, !desktop && { justifyContent: 'flex-end', padding: 0 }]} onPress={() => setConfirm(false)}>
        <OfferFade ms={200} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(17,17,17,.45)' }]} />
        <OfferSheetIn desktop={desktop} style={[{ width: desktop ? '100%' : '100%' }, desktop ? { maxWidth: 440 } : null]}>
        <Pressable style={[desktop ? s.dialog : s.sheet]} onPress={() => {}} accessibilityViewIsModal testID="offer-confirm-off">
          <Text style={s.cardTitle}>{T.confirmTitle}</Text>
          <Text style={s.cell}>{T.confirmBody(displayUrl(l.path), reds.length)}</Text>
          <View style={{ flexDirection: desktop ? 'row' : 'column-reverse', gap: 10, justifyContent: 'flex-end' }}>
            <Btn label={T.keepOn} kind="outline" onPress={() => setConfirm(false)} style={desktop ? { flexShrink: 0, minWidth: 120 } : undefined} {...({ autoFocus: true } as any)} />
            <Btn label={T.turnOff} kind="danger" onPress={() => setActive(false)} disabled={busy} style={{ backgroundColor: '#C62F28' }} textColor="#FFFFFF" testID="offer-turn-off-confirm" />
          </View>
        </Pressable>
        </OfferSheetIn>
      </Pressable>
    </Modal>
  );

  return (
    <ScrollView contentContainerStyle={{ padding: desktop ? 0 : 16, paddingBottom: 120, gap: 12 }} testID="offer-detail">
      {!l.is_active ? (
        <View style={s.offBanner} accessibilityRole="alert"><Feather name="pause-circle" size={18} color={C.ink} /><Text style={[s.cell, { flex: 1 }]}>{T.offBanner}</Text></View>
      ) : null}
      <View style={[s.card, { gap: 8 }]}>
        <View style={s.rowBetween}><Text accessibilityRole="header" style={[s.pageTitle, { fontSize: 22, flex: 1 }]}>{l.label || T.untitled}</Text><Pill status={st} /></View>
        <Text style={s.mono}>{codeText(l, false)}</Text>
        {info.map(([k, v]) => <View key={k} style={s.rowBetween}><Text style={[s.sub, { flexShrink: 1 }]}>{k}</Text><Text style={[s.cell, { flex: 1, textAlign: 'right' }]}>{v}</Text></View>)}
      </View>
      <View style={[s.card, s.rowBetween]}>
        <Text style={[s.mono, { flex: 1, fontSize: 15 }]} selectable>{narrow ? displayUrl(l.path).replace(/\/(?=[^/]*$)/, '/\n') : displayUrl(l.path)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={T.copyLink} onPress={onCopy} style={s.iconBtn48}><Feather name="copy" size={20} color={C.ink} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Share link" onPress={() => onShare(() => setShareOpen(true))} style={s.iconBtn48}><Feather name="share-2" size={20} color={C.ink} /></Pressable>
      </View>
      <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
        {[[l.clicks, T.clicks, ''], [l.signups, T.signups, desktop ? T.ofClicks(pct(l.signups, l.clicks)) : ''], [l.redemptions, T.redeemed, desktop ? T.ofSignups(pct(l.redemptions, l.signups)) : ''],
          ...(desktop && left != null ? [[left, T.usesLeft, '']] : [])].map(([v, lab, note], i) => (
          <View key={i} style={[s.card, { flex: 1, minWidth: 0, gap: 2 }, narrow && !desktop ? { paddingHorizontal: 8 } : null]}>
            <Text style={[s.statVal, { fontSize: 24 }]}>{v as any}</Text>
            <Text style={s.sub}>{lab as any}</Text>
            {note ? <Text style={s.sub}>{note as any}</Text> : null}
          </View>
        ))}
      </View>
      <View style={[s.card, { gap: 8 }]}>
        <View style={s.rowBetween}>
          <Text style={s.cell}>{usesText(l.current_uses, l.max_uses)}</Text>
          {left != null ? <Text style={s.sub}>{left} {T.leftSuffix}</Text> : null}
        </View>
        <Bar used={l.current_uses} max={l.max_uses} />
      </View>
      <View style={[s.card, { gap: 10 }]}>
        <View style={s.rowBetween}>
          <Text style={s.cardTitle}>{T.whoRedeemed}</Text>
          {reds.length ? <Pressable accessibilityRole="button" onPress={exportCsv} style={s.linkBtn}><Text style={s.linkText}>{T.exportCsv}</Text></Pressable> : null}
        </View>
        {reds.length === 0 ? <Text style={s.sub}>{T.noRedemptions}</Text> : null}
        {shown.map((r, i) => {
          const nm = r.display_name || r.email || T.deletedUser;
          const initials = String(nm).split(/\s+/).map((x: string) => x[0]).join('').slice(0, 2).toUpperCase();
          const meta = [r.is_new_user ? T.newAccount : T.existingAccount, r.platform === 'ios' ? 'iOS' : r.platform === 'android' ? 'Android' : r.platform === 'web' ? 'Web' : null].filter(Boolean).join(' · ');
          return (
            <View key={r.redemption_id || i} style={[s.rowBetween, { gap: 10 }, narrow && { flexWrap: 'wrap', rowGap: 0 }]}>
              <View style={s.avatar}><Text style={{ fontWeight: '700', color: C.ink }}>{initials}</Text></View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.name}>{nm}</Text>
                <Text style={s.sub}>{meta}</Text>
              </View>
              <View style={narrow ? { width: '100%', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 8, paddingLeft: 50 } : { alignItems: 'flex-end', flexShrink: 1 }}>
                <Text style={s.cell}>{formatDate(r.redeemed_at)}</Text>
                <Text style={s.sub}>{r.grant_revoked_at ? T.giftRevoked : r.pending_start ? T.startsAtLaunch : r.ends_at ? `${formatDate(r.starts_at)} – ${formatDate(r.ends_at)}` : ''}</Text>
                {r.grant_id && !r.grant_revoked_at ? <Pressable accessibilityRole="button" onPress={() => revoke(r.grant_id)} style={s.linkBtn}><Text style={[s.linkText, { color: C.err }]}>{T.revokeGift}</Text></Pressable> : null}
              </View>
            </View>
          );
        })}
        {!showAll && reds.length > 5 ? <Btn label={T.showAll(reds.length)} kind="outline" onPress={() => setShowAll(true)} /> : null}
      </View>
      <View style={[s.card, { gap: 8 }]}>
        {l.is_active ? (
          <>
            <Btn label={T.turnOff} kind="dangerOutline" onPress={() => setConfirm(true)} testID="offer-turn-off" />
            <Text style={s.sub}>{T.turnOffHelper}</Text>
          </>
        ) : (
          <Btn label={T.turnBackOn} onPress={() => setActive(true)} disabled={busy} testID="offer-turn-on" />
        )}
      </View>
      {confirmUi}
      <OfferRevokeDialog key={revokeId || 'none'} grantId={revokeId} desktop={desktop} onClose={() => setRevokeId(null)}
        onDone={() => { setRevokeId(null); void loadReds(); }} />
      <ShareFallback url={url} visible={shareOpen} onClose={() => setShareOpen(false)} onCopied={() => {}} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  header: { height: 56, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: C.line, gap: 4 },
  headerTitle: { fontFamily: HEAD, fontSize: 20, color: C.ink },
  iconBtn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  iconBtn48: { width: 48, height: 48, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,.22)', alignItems: 'center', justifyContent: 'center' },
  pageHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8 },
  pageTitle: { fontFamily: HEAD, fontSize: 24, color: C.ink },
  sub: { fontSize: 14, color: C.muted },
  cell: { fontSize: 15, color: C.ink },
  label: { fontSize: 15, fontWeight: '600', color: C.ink },
  groupLabel: { fontSize: 14, fontWeight: '600', color: C.muted },
  card: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 16 },
  cardTitle: { fontFamily: HEAD, fontSize: 17, color: C.ink },
  sectionTitle: { fontFamily: HEAD, fontSize: 18, color: C.ink },
  name: { fontSize: 17, fontWeight: '700', color: C.ink },
  mono: { fontFamily: MONO, fontSize: 14, color: C.ink },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  pillText: { fontSize: 14, fontWeight: '600' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  track: { height: 6, borderRadius: 3, backgroundColor: '#E6E7EA', overflow: 'hidden' },
  fill: { height: 6, backgroundColor: C.ink },
  statVal: { fontSize: 18, fontWeight: '700', color: C.ink },
  btn: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnOutline: { borderWidth: 1, borderColor: 'rgba(17,17,17,.22)' },
  btnText: { fontSize: 16, fontWeight: '700' },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: 'rgba(17,17,17,.16)', backgroundColor: '#fff', justifyContent: 'center' },
  chipText: { fontSize: 14, fontWeight: '600', color: C.ink },
  search: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.input, backgroundColor: '#fff', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8 },
  searchInput: { flex: 1, fontSize: 16, color: C.ink, ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : {}) },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  tr: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 8, minWidth: 1060 },
  thead: { minHeight: 44, backgroundColor: '#F7F8FA', borderBottomWidth: 1, borderBottomColor: C.line },
  th: { fontSize: 14, fontWeight: '600', color: C.muted },
  trow: { minHeight: 64, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,.06)' },
  emptyIcon: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#ECEDEF', alignItems: 'center', justifyContent: 'center' },
  input: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.input, paddingHorizontal: 12, fontSize: 16, color: C.ink, backgroundColor: '#fff' },
  inputErr: { borderColor: C.err, borderWidth: 1.5 },
  errRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  errText: { fontSize: 14, color: C.err, flexShrink: 1 },
  summary: { backgroundColor: '#FDECEA', borderWidth: 1, borderColor: C.err, borderRadius: 12, padding: 14, gap: 4 },
  summaryTitle: { fontSize: 15, fontWeight: '700', color: C.err },
  summaryItem: { fontSize: 14, color: C.link },
  planGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  planCard: { width: '48.5%', flexGrow: 1, flexDirection: 'row', gap: 10, alignItems: 'center', borderWidth: 1, borderColor: C.input, borderRadius: 12, padding: 12, minHeight: 60 },
  planCardSel: { borderWidth: 2, borderColor: C.ink, backgroundColor: C.tint },
  planName: { fontSize: 15, fontWeight: '700', color: C.ink },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: C.muted, alignItems: 'center', justifyContent: 'center' },
  radioSel: { borderColor: C.ink },
  radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: C.ink },
  whoRow: { flexDirection: 'row', gap: 10, borderWidth: 1, borderColor: C.input, borderRadius: 12, padding: 12 },
  whoRowSel: { borderWidth: 2, borderColor: C.ink },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 8 },
  stepBtn: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,.22)', alignItems: 'center', justifyContent: 'center' },
  segment: { flexDirection: 'row', borderRadius: 12, borderWidth: 1, borderColor: C.input, overflow: 'hidden', backgroundColor: '#fff' },
  segItem: { minHeight: 44, paddingHorizontal: 14, justifyContent: 'center' },
  segText: { fontSize: 15, fontWeight: '600', color: C.ink },
  tag: { backgroundColor: '#ECEDEF', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 14, color: C.muted },
  aliasBox: { height: 48, borderRadius: 12, borderWidth: 1, borderColor: C.input, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, backgroundColor: '#fff' },
  aliasInput: { flex: 1, fontSize: 16, color: C.ink, height: 46 },
  previewWrap: { gap: 8 },
  previewEyebrow: { fontSize: 14, fontWeight: '700', color: C.muted, letterSpacing: 0.4 },
  previewCard: { backgroundColor: '#fff', borderRadius: 16, borderWidth: 1, borderColor: C.line, overflow: 'hidden' },
  previewBadge: { width: 40, height: 40, borderRadius: 12, backgroundColor: C.coral, alignItems: 'center', justifyContent: 'center', marginTop: -36 },
  previewH: { fontFamily: HEAD, fontSize: 20, lineHeight: 26, color: C.ink, textAlign: 'center' },
  hl: { backgroundColor: C.coral, color: C.ink },
  miniChip: { backgroundColor: C.tint, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
  miniChipText: { fontSize: 14, color: C.ink },
  successCircle: { width: 72, height: 72, borderRadius: 36, backgroundColor: C.coral, alignItems: 'center', justifyContent: 'center', marginTop: 12 },
  createdTitle: { fontFamily: HEAD, fontSize: 26, color: C.ink },
  linkBox: { alignSelf: 'stretch', borderWidth: 2, borderColor: C.ink, borderRadius: 16, padding: 16, backgroundColor: '#fff', gap: 6 },
  linkUrl: { fontFamily: MONO, fontSize: 18, color: C.ink },
  offBanner: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: '#FFF4E0', borderRadius: 12, padding: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,.08)' },
  avatar: { width: 40, height: 40, borderRadius: 20, backgroundColor: C.tint, alignItems: 'center', justifyContent: 'center' },
  linkBtn: { minHeight: 44, justifyContent: 'center' },
  linkText: { color: C.link, fontSize: 15, fontWeight: '600' },
  scrim: { flex: 1, backgroundColor: 'rgba(17,17,17,.45)', alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 440, backgroundColor: '#fff', borderRadius: 16, padding: 20, gap: 12 },
  sheet: { width: '100%', backgroundColor: '#fff', borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, paddingBottom: 36, gap: 12 },
  toast: { position: 'absolute', bottom: 32, alignSelf: 'center', backgroundColor: C.ink, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10 },
  toastText: { color: '#fff', fontSize: 15, fontWeight: '600' },
});
