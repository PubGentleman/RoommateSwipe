import React, { useEffect, useState } from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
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

export function HostRenterGender({ renterId, style, prefix, testID = 'host-renter-gender', onText }: {
  onText?: (text: string | null) => void;
  prefix?: string;
  renterId?: string | null;
  style?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const { user } = useAuth();
  const viewerId = user?.id ?? null;
  const isHost = (user as any)?.role === 'host';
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

  const shown = isHost && loaded && loaded.key === key ? loaded.text : null;
  const onTextRef = React.useRef(onText);
  onTextRef.current = onText;
  useEffect(() => { onTextRef.current?.(shown); }, [shown]);

  if (!shown) return null;
  return <Text testID={testID} style={[{ fontSize: 14, lineHeight: 20, color: '#5F6368' }, style]}>{(prefix ?? '') + shown}</Text>;
}

/** Display-only gender lines for the group deck. The server omits gender for other hosts. */
export function HostGroupGenderList({ members }: { members: Array<{ id: string; firstName: string }> }) {
  return <>{members.map((m) => <HostGroupGenderRow key={m.id} member={m} />)}</>;
}

function HostGroupGenderRow({ member }: { member: { id: string; firstName: string } }) {
  return <HostRenterGender renterId={member.id} prefix={member.firstName + ' · '} />;
}
