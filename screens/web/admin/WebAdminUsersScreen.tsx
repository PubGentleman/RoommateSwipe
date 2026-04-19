import React, { useEffect, useState, useCallback } from 'react';
import { View, Pressable } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small, Btn, Badge, Avatar, Input } from './_shell';
import { getUsers, updateUserStatus, grantPremium, revokePremium } from '../../../services/adminService';

type Status = 'all' | 'active' | 'suspended' | 'banned';

export default function WebAdminUsersScreen() {
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Status>('all');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const opts: any = { limit: 100 };
      if (filter !== 'all') opts.filter = filter;
      if (search.trim()) opts.search = search.trim();
      const data: any = await getUsers(opts);
      setUsers(data?.users || []);
    } catch { setUsers([]); }
    setLoading(false);
  }, [filter, search]);

  useEffect(() => { load(); }, [load]);

  const act = async (id: string, fn: () => Promise<any>) => {
    try { await fn(); await load(); } catch (e: any) { alert(e?.message || 'Action failed'); }
  };

  return (
    <AdminShell activeKey="WebAdminUsers">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 16 }}>
          <View>
            <H1>User management</H1>
            <Sub style={{ marginTop: 6 }}>Search, filter, suspend, ban, grant premium</Sub>
          </View>
        </View>

        <Card>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <View style={{ flex: 1, minWidth: 240 }}>
              <Input value={search} onChangeText={setSearch} placeholder="Search name or email…" />
            </View>
            {(['all','active','suspended','banned'] as Status[]).map(f => (
              <Pressable key={f} onPress={() => setFilter(f)} style={{
                paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1,
                borderColor: filter === f ? A.purple : A.line,
                backgroundColor: filter === f ? A.purpleLight : A.bg,
              }}>
                <Small style={{ color: filter === f ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{f}</Small>
              </Pressable>
            ))}
            <Btn label="Search" feather="search" onPress={load} />
          </View>
        </Card>

        <Card style={{ padding: 0, overflow: 'hidden' as any }}>
          <View style={{ flexDirection: 'row', backgroundColor: A.bg2, paddingHorizontal: 20, paddingVertical: 12 }}>
            <Small style={{ flex: 3, fontWeight: '700' }}>USER</Small>
            <Small style={{ flex: 2, fontWeight: '700' }}>EMAIL</Small>
            <Small style={{ flex: 1, fontWeight: '700' }}>STATUS</Small>
            <Small style={{ flex: 1, fontWeight: '700' }}>PREMIUM</Small>
            <Small style={{ flex: 3, fontWeight: '700', textAlign: 'right' }}>ACTIONS</Small>
          </View>
          {loading ? (
            <View style={{ padding: 24 }}><Sub>Loading…</Sub></View>
          ) : users.length === 0 ? (
            <View style={{ padding: 24 }}><Sub>No users found.</Sub></View>
          ) : users.map((u: any) => {
            const name = u.full_name || u.name || 'Unknown';
            const initials = name.split(' ').map((p: string) => p[0]).slice(0, 2).join('').toUpperCase();
            const isPremium = u.premium_until && new Date(u.premium_until) > new Date();
            return (
              <View key={u.id} style={{
                flexDirection: 'row', alignItems: 'center',
                paddingHorizontal: 20, paddingVertical: 14,
                borderTopWidth: 1, borderTopColor: A.lineLight,
              }}>
                <View style={{ flex: 3, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                  <Avatar initials={initials} size={36} color={A.info} />
                  <View>
                    <Sub style={{ color: A.ink, fontWeight: '600' }}>{name}</Sub>
                    <Small>ID: {String(u.id).slice(0, 8)}</Small>
                  </View>
                </View>
                <Small style={{ flex: 2 }} numberOfLines={1}>{u.email || '—'}</Small>
                <View style={{ flex: 1 }}>
                  <Badge variant={u.status === 'banned' ? 'danger' : u.status === 'suspended' ? 'warning' : 'success'}>
                    {(u.status || 'active').toUpperCase()}
                  </Badge>
                </View>
                <View style={{ flex: 1 }}>
                  {isPremium ? <Badge variant="purple">PREMIUM</Badge> : <Small>Free</Small>}
                </View>
                <View style={{ flex: 3, flexDirection: 'row', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                  {u.status !== 'active' && <Btn label="Activate" variant="outline" size="sm" onPress={() => act(u.id, () => updateUserStatus(u.id, 'active'))} />}
                  {u.status !== 'suspended' && <Btn label="Suspend" variant="outline" size="sm" onPress={() => act(u.id, () => updateUserStatus(u.id, 'suspended'))} />}
                  {u.status !== 'banned' && <Btn label="Ban" variant="danger" size="sm" onPress={() => act(u.id, () => updateUserStatus(u.id, 'banned'))} />}
                  {isPremium
                    ? <Btn label="Revoke prem" variant="ghost" size="sm" onPress={() => act(u.id, () => revokePremium(u.id))} />
                    : <Btn label="Grant 1mo" variant="success" size="sm" onPress={() => act(u.id, () => grantPremium(u.id, 1))} />
                  }
                </View>
              </View>
            );
          })}
        </Card>
      </View>
    </AdminShell>
  );
}
