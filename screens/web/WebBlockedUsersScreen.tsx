import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Avatar, Button, H2, Sub, WebPage } from './_shell';
import { notify, confirmAction } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getBlockedUsers, unblockUser } from '../../services/moderationService';
import { displayNameOf, safeInitials } from '../../utils/displayName';

import { palette } from '../../constants/tokens';
const GRADS: [string, string][] = [
  [palette.coral, '#FFA500'], [palette.amber, palette.coral],
  ['#4ECDC4', '#5B7FFF'], ['#3ECF8E', '#4ECDC4'],
];

function initialsOf(name?: string | null) {
  return safeInitials(name);
}

function fmtDate(v: any): string {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  return `Blocked ${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`;
}

export default function WebBlockedUsersScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try {
      const rows = await getBlockedUsers(user.id);
      setItems(rows || []);
    } catch (e: any) {
      notify(e?.message || 'Could not load blocked users');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  const onUnblock = async (row: any) => {
    if (!user) return;
    const blockedId = row.blocked_id || row.blocked?.id;
    const name = displayNameOf(row.blocked, 'this user');
    if (!blockedId) return;
    if (!(await confirmAction(`Unblock ${name}?`))) return;
    setBusyId(blockedId);
    try {
      await unblockUser(user.id, blockedId);
      setItems((cur) => cur.filter((x) => (x.blocked_id || x.blocked?.id) !== blockedId));
      notify(`${name} unblocked`);
    } catch (e: any) {
      notify(e?.message || 'Could not unblock');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <H2>Blocked users</H2>
        <Sub>People you've blocked won't see your profile or messages</Sub>

        {loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : items.length === 0 ? (
          <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="shield" size={28} color={C.ink3} />
            <Text style={{ fontSize: 14, color: C.ink2, marginTop: 12, fontWeight: '700' }}>No blocked users</Text>
            <Sub style={{ marginTop: 4 }}>Anyone you block will appear here.</Sub>
          </Card>
        ) : (
          <View style={{ marginTop: 20, gap: 10 }}>
            {items.map((b, i) => {
              const name = displayNameOf(b.blocked, 'Anonymous user');
              const id = b.blocked_id || b.blocked?.id || String(i);
              return (
                <Card key={id}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                    <Avatar initials={initialsOf(displayNameOf(b.blocked, ''))} size={44} gradient={GRADS[i % GRADS.length]} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{name}</Text>
                      <Text style={{ fontSize: 12, color: C.ink3 }}>{fmtDate(b.created_at)}</Text>
                    </View>
                    <Button
                      label={busyId === id ? 'Unblocking…' : 'Unblock'}
                      variant="outline"
                      onPress={() => onUnblock(b)}
                      disabled={busyId === id}
                    />
                  </View>
                </Card>
              );
            })}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}
