import React, { useEffect, useState, useCallback } from 'react';
import { View, Pressable } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small, Btn, Badge } from './_shell';
import { supabase } from '../../../lib/supabase';
import { useAuth } from '../../../contexts/AuthContext';

type Tab = 'open' | 'closed' | 'archived';

export default function WebAdminSupportScreen() {
  const { user } = useAuth();
  const [tab, setTab] = useState<Tab>('open');
  const [threads, setThreads] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('matches')
        .select('id, support_status, closed_at, created_at, user_id_1, user_id_2, last_message_at')
        .eq('is_support_thread', true)
        .eq('support_status', tab)
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .limit(100);
      if (error) throw error;
      setThreads(data || []);
    } catch { setThreads([]); }
    setLoading(false);
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const setStatus = async (id: string, status: 'open' | 'closed' | 'archived') => {
    try {
      const update: any = { support_status: status };
      if (status === 'closed' || status === 'archived') {
        update.closed_at = new Date().toISOString();
        update.closed_by = user?.id || null;
      } else {
        update.closed_at = null;
        update.closed_by = null;
      }
      const { error } = await supabase.from('matches').update(update).eq('id', id);
      if (error) throw error;
      await load();
    } catch (e: any) { alert(e?.message); }
  };

  return (
    <AdminShell activeKey="WebAdminSupport">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View>
          <H1>Support inbox</H1>
          <Sub style={{ marginTop: 6 }}>Open, closed, archived support threads</Sub>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['open','closed','archived'] as Tab[]).map(t => (
            <Pressable key={t} onPress={() => setTab(t)} style={{
              paddingHorizontal: 16, paddingVertical: 10, borderRadius: 10,
              borderWidth: 1, borderColor: tab === t ? A.purple : A.line,
              backgroundColor: tab === t ? A.purpleLight : A.bg,
            }}>
              <Sub style={{ color: tab === t ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{t}</Sub>
            </Pressable>
          ))}
        </View>

        {loading ? <Sub>Loading…</Sub> : threads.length === 0 ? (
          <Card><Sub>No {tab} threads.</Sub></Card>
        ) : (
          <View style={{ gap: 10 }}>
            {threads.map((t: any) => (
              <Card key={t.id} style={{ padding: 16 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <View style={{ flex: 1, minWidth: 260, gap: 6 }}>
                    <View style={{ flexDirection: 'row', gap: 6 }}>
                      <Badge variant={tab === 'open' ? 'warning' : tab === 'closed' ? 'success' : 'neutral'}>
                        {tab.toUpperCase()}
                      </Badge>
                    </View>
                    <H3>Thread #{String(t.id).slice(0, 8)}</H3>
                    <Small>Opened {new Date(t.created_at).toLocaleString()}</Small>
                    {t.last_message_at ? <Small>Last message {new Date(t.last_message_at).toLocaleString()}</Small> : null}
                    {t.closed_at ? <Small>Closed {new Date(t.closed_at).toLocaleString()}</Small> : null}
                  </View>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {tab !== 'open' && <Btn label="Reopen" variant="outline" size="sm" onPress={() => setStatus(t.id, 'open')} />}
                    {tab === 'open' && <Btn label="Close" variant="success" size="sm" onPress={() => setStatus(t.id, 'closed')} />}
                    {tab !== 'archived' && <Btn label="Archive" variant="ghost" size="sm" onPress={() => setStatus(t.id, 'archived')} />}
                  </View>
                </View>
              </Card>
            ))}
          </View>
        )}
      </View>
    </AdminShell>
  );
}
