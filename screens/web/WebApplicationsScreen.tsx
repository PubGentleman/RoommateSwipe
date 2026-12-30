import { HostRenterGender } from '../../components/HostRenterGender';
import { WAVE2_D3 } from '../../theme/wave2D3';
import { fetchHostListingContacts, contactsWithoutCard } from '../../services/hostListingContacts';
import React, { useCallback, useMemo, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Avatar, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getInterestCardsForHost } from '../../services/discoverService';
import { displayNameOf, safeInitials } from '../../utils/displayName';

import { palette } from '../../constants/tokens';
type Tab = 'all' | 'new' | 'reviewing' | 'accepted' | 'declined';
const TABS: Tab[] = ['all', 'new', 'reviewing', 'accepted', 'declined'];

const PALETTE: [string, string][] = [['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6'], ['#FFE9E6', '#FFE9E6']];
function gradFor(seed: string) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return PALETTE[h % PALETTE.length];
}
function initialsOf(name: string) {
  return safeInitials(name);
}
function timeAgo(iso?: string) {
  if (!iso) return '';
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 60) return `${Math.max(1, m)}m`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h`;
  const d = Math.round(h / 24);
  return `${d}d`;
}

type Row = {
  id: string;
  name: string;
  initials: string;
  listing: string;
  room?: string;
  listingId?: string;
  match: number;
  status: Tab;
  when: string;
  grad: [string, string];
  senderId?: string;
};

export function roomFromNote(note?: string | null): string | undefined {
  const m = String(note || '').match(/(?:Interested in|For my group):\s*([^.]*)/i);
  return m && m[1].trim() ? m[1].trim() : undefined;
}

function statusFromCard(status?: string | null, action?: string | null, replied?: boolean): Tab {
  const st = status && status !== 'pending' ? status : action;
  if (st === 'accepted' || st === 'matched') return 'accepted';
  if (st === 'declined' || st === 'passed' || st === 'rejected') return 'declined';
  if (replied) return 'accepted';
  return 'new';
}

export default function WebApplicationsScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<Tab>('all');

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const data = await getInterestCardsForHost(user.id);
      const mapped: Row[] = (data || []).map((c: any) => {
        const name = displayNameOf(c.sender, 'Renter');
        return {
          id: c.id,
          name,
          initials: initialsOf(name),
          listing: c.listing_title || c.sender?.city || 'Direct interest',
          listingId: c.listing_id || undefined,
          room: roomFromNote(c.personal_note),
          match: Math.round(c.compatibility_score || 0),
          status: statusFromCard(c.status, c.action, !!c.responded_at),
          when: timeAgo(c.created_at),
          grad: gradFor(c.id),
          senderId: c.sender_id,
        };
      });
      // "Contact host" threads (matches with listing_id) count as inquiries on /WebMyListings; list them here too.
      const contacts = await fetchHostListingContacts(user.id).catch(() => []);
      const extra: Row[] = contactsWithoutCard(contacts, mapped.map((m) => ({ listingId: m.listingId, senderId: m.senderId }))).map((c) => {
        const name = displayNameOf(c.renter, 'Renter');
        return { id: 'contact-' + c.matchId, name, initials: initialsOf(name), listing: c.listingTitle, listingId: c.listingId, match: 0, status: 'accepted' as Tab, when: timeAgo(c.createdAt || ''), grad: gradFor(c.matchId), senderId: c.renterId };
      });
      setRows([...mapped, ...extra]);
    } catch (e: any) {
      notify(e?.message || 'Could not load applications');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const filtered = useMemo(() => tab === 'all' ? rows : rows.filter((r) => r.status === tab), [rows, tab]);

  return (
    <WebPage bg={WAVE2_D3.canvas}>
      <ScrollView style={{ flex: 1, backgroundColor: WAVE2_D3.canvas }} contentContainerStyle={{ padding: 24, maxWidth: 980, width: '100%', alignSelf: 'center' }}>
        <H2>Applications</H2>
        <Sub>Manage incoming inquiries across all listings</Sub>

        <View style={{ flexDirection: 'row', gap: 6, marginTop: 16, flexWrap: 'wrap' }}>
          {TABS.map((t) => {
            const count = t === 'all' ? rows.length : rows.filter((r) => r.status === t).length;
            return (
              <Pressable key={t} style={[s.tab, tab === t && s.tabActive]} onPress={() => setTab(t)}>
                <Text style={[s.tabText, tab === t && s.tabTextActive]}>
                  {t.charAt(0).toUpperCase() + t.slice(1)}{count > 0 ? ` · ${count}` : ''}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {loading ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <ActivityIndicator color={C.primary} />
          </View>
        ) : filtered.length === 0 ? (
          <View style={{ paddingVertical: 48, alignItems: 'center' }}>
            <Feather name="inbox" size={28} color={C.ink4} />
            <Text style={{ marginTop: 12, fontSize: 15, fontWeight: '700', color: C.ink2 }}>
              {rows.length === 0 ? 'No applications yet' : `No ${tab} applications`}
            </Text>
            <Sub style={{ marginTop: 4, textAlign: 'center', maxWidth: 360 }}>
              {rows.length === 0 ? 'When renters express interest, they\'ll show up here.' : 'Try a different filter above.'}
            </Sub>
          </View>
        ) : (
          <View style={{ marginTop: 16, gap: 10 }}>
            {filtered.map((a) => (
              <View key={a.id} style={s.row}>
                <Avatar initials={a.initials} size={48} gradient={a.grad} />
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>{a.name}</Text>
                  <HostRenterGender renterId={a.senderId} />
                  <Text style={{ fontSize: 14, color: C.ink3 }}>{a.listing}{a.room ? ` · ${a.room}` : ''} · {a.when} ago</Text>
                </View>
                {a.match > 0 ? <Badge variant="success">{a.match}%</Badge> : null}
                <Badge variant={a.status === 'new' ? 'primary' : a.status === 'accepted' ? 'success' : a.status === 'declined' ? 'error' : 'warning'}>
                  {a.status}
                </Badge>
                <Button
                  label="Open"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    try { nav.navigate('WebHostInquiries' as any, a.senderId ? { renterId: a.senderId } : undefined); } catch { /* no-op */ }
                  }}
                />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  tab: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  tabActive: { backgroundColor: C.primaryLight },
  tabText: { fontSize: 14, fontWeight: '600', color: C.ink3 },
  tabTextActive: { color: C.primaryDark },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.bg, borderWidth: 1, borderColor: C.lineLight },
});
