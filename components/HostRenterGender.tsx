import { DeckCompactContext, DeckMetaGenderContext } from './deck/DeckCompactContext';
import React, { useEffect, useState } from 'react';
import { Platform, Text, useWindowDimensions, View, type StyleProp, type TextStyle } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { fetchMyLiveInHostGenderOptIn } from '../services/liveInHostGenderService';
import { liveInHostGenderActive, type ListingLike } from '../utils/liveInHostGenderAccess';
import { supabase } from '../lib/supabase';
import { useAuth } from '../contexts/AuthContext';

/** Display only an explicit value supplied by the renter. */
export function hostRenterGenderText(gender: unknown): string | null {
  if (typeof gender !== 'string') return null;
  const value = gender.trim();
  if (!value) return null;
  const key = value.toLowerCase().replace(/[\s-]+/g, '_');
  if (key === 'prefer_not_to_say' || key === 'not_shared' || key === 'unknown') return null;
  const label = key === 'woman' || key === 'female' ? 'Woman'
    : key === 'man' || key === 'male' ? 'Man'
    : key === 'nonbinary' || key === 'non_binary' ? 'Nonbinary'
    : key === 'self_describe' || key === 'self_described' ? null
    : value;
  return label ? `Gender: ${label} · self-reported` : null;
}

type Pending = { id: string; resolve: (gender: string | null) => void };
let pending: Pending[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  timer = null;
  const batch = pending;
  pending = [];
  for (let i = 0; i < batch.length; i += 400) {
    const chunk = batch.slice(i, i + 400);
    const ids = [...new Set(chunk.map((p) => p.id))];
    const values = new Map<string, string>();
    try {
      const { data, error } = await (supabase as any).rpc('get_visible_user_genders', { p_user_ids: ids });
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          if (row?.user_id && typeof row.gender === 'string') values.set(String(row.user_id), row.gender);
        }
      }
    } catch {
      // No gender is shown if the server cannot authorize or return it.
    }
    for (const p of chunk) p.resolve(values.get(p.id) ?? null);
  }
}

function requestGender(id: string): Promise<string | null> {
  return new Promise((resolve) => {
    pending.push({ id, resolve });
    if (!timer) timer = setTimeout(() => { void flush(); }, 10);
  });
}

const liveInStyle = {
  fontFamily: Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter',
  fontSize: 14, lineHeight: 20, fontWeight: '500' as const, color: '#4B5563',
};
const optInCache = new Map<string, { at: number; promise: Promise<boolean> }>();
function hostOptedIn(viewerId: string): Promise<boolean> {
  const cached = optInCache.get(viewerId);
  if (cached && Date.now() - cached.at < 5000) return cached.promise;
  const promise = fetchMyLiveInHostGenderOptIn().then((v) => v === true).catch(() => false);
  optInCache.set(viewerId, { at: Date.now(), promise });
  return promise;
}

function useLiveInGenderAllowed(gated: boolean, listing: ListingLike, user: any): boolean {
  const viewerId = user?.id ? String(user.id) : '';
  const [allowed, setAllowed] = useState<{ key: string; value: boolean } | null>(null);
  const key = viewerId + ':' + String(listing?.id ?? '') + ':' + String(listing?.hostLivesIn ?? listing?.host_lives_in ?? '');
  const qualifies = gated && liveInHostGenderActive({ viewer: user, settingsOptIn: true, selectedListing: listing });
  useEffect(() => {
    let cancelled = false;
    if (!qualifies || !viewerId) { setAllowed(null); return; }
    void hostOptedIn(viewerId).then((value) => { if (!cancelled) setAllowed({ key, value }); });
    return () => { cancelled = true; };
  }, [qualifies, viewerId, key]);
  return !gated || (qualifies && allowed?.key === key && allowed.value);
}

function plainGender(text: string | null): string | null {
  if (!text) return null;
  return text.replace(/^Gender: /, '').replace(/ · self-reported$/, '').replace(/^Nonbinary$/, 'Non-binary');
}

export function HostRenterGender({ renterId, style, prefix, testID = 'host-renter-gender', onText, liveInGate = false, listing, separator = false }: {
  liveInGate?: boolean;
  listing?: ListingLike;
  separator?: boolean;
  onText?: (text: string | null) => void;
  prefix?: string;
  renterId?: string | null;
  style?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const { user } = useAuth();
  const viewerId = user?.id ?? null;
  const liveInAllowed = useLiveInGenderAllowed(liveInGate, listing, user);
  const isHost = (user as any)?.role === 'host' && liveInAllowed;
  const key = `${viewerId ?? ''}:${renterId ?? ''}`;
  const [loaded, setLoaded] = useState<{ key: string; text: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    if (!viewerId || !renterId || !isHost || viewerId === renterId) return;
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(renterId))) return;
    void requestGender(String(renterId)).then((gender) => {
      if (!cancelled) setLoaded({ key, text: hostRenterGenderText(gender) });
    });
    return () => { cancelled = true; };
  }, [viewerId, renterId, isHost, key]);

  const inMeta = React.useContext(DeckMetaGenderContext);
  const { width } = useWindowDimensions();
  const shown = isHost && loaded && loaded.key === key ? loaded.text : null;
  const onTextRef = React.useRef(onText);
  onTextRef.current = onText;
  useEffect(() => { onTextRef.current?.(shown); }, [shown]);

  if (!shown) return null;
  if (liveInGate) {
    return (
      <View testID={testID} style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
        {inMeta !== null ? null : <Feather name="user" size={16} color="#4B5563" />}
        <Text style={[liveInStyle, inMeta !== null && { fontSize: width < 360 ? 12 : 13, lineHeight: 18 }, style]}>{plainGender(shown) + (inMeta ? ' ·' : '')}</Text>
        {separator && inMeta === null ? <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ width: 4, height: 4, borderRadius: 2, backgroundColor: '#4B5563', marginLeft: 2 }} /> : null}
      </View>
    );
  }
  return <Text testID={testID} style={[{ fontSize: 14, lineHeight: 20, color: '#5F6368' }, style]}>{(prefix ?? '') + shown}</Text>;
}

/** Display-only gender lines for the group deck. The server omits gender for other hosts. */
export function HostGroupGenderList({ members, liveInGate = false, listing }: {
  members: Array<{ id: string; firstName: string; anonymous?: boolean }>;
  liveInGate?: boolean;
  listing?: ListingLike;
}) {
  if (liveInGate) return <LiveInGroupGenderLine members={members} listing={listing} />;
  return <>{members.map((m) => <HostGroupGenderRow key={m.id} member={m} />)}</>;
}

function LiveInGroupGenderLine({ members, listing }: {
  members: Array<{ id: string; firstName: string; anonymous?: boolean }>;
  listing?: ListingLike;
}) {
  const { user } = useAuth();
  const allowed = useLiveInGenderAllowed(true, listing, user);
  const ids = members.filter((m) => !m.anonymous).map((m) => m.id).join(',');
  const viewerId = user?.id ? String(user.id) : '';
  const key = viewerId + ':' + ids + ':' + String(listing?.id ?? '');
  const [loaded, setLoaded] = useState<{ key: string; values: string[] } | null>(null);
  useEffect(() => {
    let cancelled = false;
    setLoaded(null);
    if (!allowed || !viewerId || !ids) return;
    const list = ids.split(',');
    void Promise.all(list.map((id) => (
      id !== viewerId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
        ? requestGender(id) : Promise.resolve(null)
    ))).then((rows) => {
      if (!cancelled) setLoaded({
        key,
        values: rows.map((v) => plainGender(hostRenterGenderText(v))).filter((v): v is string => !!v),
      });
    });
    return () => { cancelled = true; };
  }, [allowed, viewerId, ids, key]);
  const deckCompact = React.useContext(DeckCompactContext) ? 2 : 0;
  const inMeta = React.useContext(DeckMetaGenderContext);
  const { width } = useWindowDimensions();
  if (!allowed || !loaded || loaded.key !== key || loaded.values.length === 0) return null;
  if (inMeta !== null) {
    const counts = new Map<string, number>();
    loaded.values.forEach((v) => counts.set(v, (counts.get(v) || 0) + 1));
    const summary = Array.from(counts.entries()).map(([v, n]) => n === 1 ? v : n + ' ' + (v === 'Woman' ? 'women' : v === 'Man' ? 'men' : v.toLowerCase())).join(', ');
    return <Text testID="host-group-gender" accessibilityLabel={'Members: ' + loaded.values.join(', ')} numberOfLines={1}
      style={[liveInStyle, { fontSize: width < 360 ? 11 : 12, lineHeight: 18, flexShrink: 1 }]}>{summary + (inMeta ? ' ·' : '')}</Text>;
  }
  return <Text testID="host-group-gender" numberOfLines={deckCompact >= 2 ? 1 : undefined} style={[liveInStyle, inMeta !== null && { fontSize: width < 360 ? 12 : 13, lineHeight: 18, flexShrink: 1 }]}>{'Members: ' + loaded.values.join(', ') + (inMeta ? ' ·' : '')}</Text>;
}

function HostGroupGenderRow({ member }: { member: { id: string; firstName: string } }) {
  return <HostRenterGender renterId={member.id} prefix={member.firstName + ' · '} />;
}


