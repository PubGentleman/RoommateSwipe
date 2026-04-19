import React, { useEffect, useState, useCallback } from 'react';
import { View, Pressable } from 'react-native';
import { AdminShell, A, Card, H1, H3, Sub, Small, Btn, Badge, Input } from './_shell';
import { getNotificationsLog, createNotification } from '../../../services/adminService';
import { useAuth } from '../../../contexts/AuthContext';

const TARGETS = ['all', 'free', 'premium', 'inactive'] as const;
type Target = typeof TARGETS[number];

export default function WebAdminNotificationsScreen() {
  const { user } = useAuth();
  const [history, setHistory] = useState<any[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [deepLink, setDeepLink] = useState('');
  const [target, setTarget] = useState<Target>('all');
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try { setHistory((await getNotificationsLog()) || []); } catch { setHistory([]); }
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);

  const onSend = async () => {
    if (!title.trim() || !body.trim()) { alert('Title and body required'); return; }
    setSending(true);
    try {
      await createNotification({
        title: title.trim(),
        body: body.trim(),
        target,
        deep_link: deepLink.trim() || undefined,
        created_by: user?.id || '',
      });
      setTitle(''); setBody(''); setDeepLink('');
      await load();
    } catch (e: any) { alert(e?.message); }
    setSending(false);
  };

  return (
    <AdminShell activeKey="WebAdminNotifications">
      <View style={{ maxWidth: 1240, gap: 24 }}>
        <View>
          <H1>Send notifications</H1>
          <Sub style={{ marginTop: 6 }}>Compose, choose audience, track delivery</Sub>
        </View>

        <View style={{ flexDirection: 'row', gap: 16, flexWrap: 'wrap' }}>
          <Card style={{ flex: 1, minWidth: 360, gap: 12 }}>
            <H3>Compose</H3>
            <View>
              <Small style={{ marginBottom: 4 }}>TITLE</Small>
              <Input value={title} onChangeText={setTitle} placeholder="What's new?" />
            </View>
            <View>
              <Small style={{ marginBottom: 4 }}>BODY</Small>
              <Input value={body} onChangeText={setBody} placeholder="Tell users about it…" multiline numberOfLines={4} />
            </View>
            <View>
              <Small style={{ marginBottom: 4 }}>DEEP LINK (optional)</Small>
              <Input value={deepLink} onChangeText={setDeepLink} placeholder="rhome://explore" />
            </View>
            <View>
              <Small style={{ marginBottom: 6 }}>TARGET AUDIENCE</Small>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {TARGETS.map(t => (
                  <Pressable key={t} onPress={() => setTarget(t)} style={{
                    paddingHorizontal: 12, paddingVertical: 8, borderRadius: 8, borderWidth: 1,
                    borderColor: target === t ? A.purple : A.line,
                    backgroundColor: target === t ? A.purpleLight : A.bg,
                  }}>
                    <Small style={{ color: target === t ? '#7C3AED' : A.ink2, fontWeight: '700', textTransform: 'capitalize' }}>{t}</Small>
                  </Pressable>
                ))}
              </View>
            </View>
            <Btn label={sending ? 'Sending…' : 'Send notification'} feather="send" onPress={onSend} disabled={sending} />
          </Card>

          <Card style={{ flex: 1, minWidth: 360, padding: 0 }}>
            <View style={{ padding: 20, borderBottomWidth: 1, borderBottomColor: A.lineLight }}>
              <H3>Delivery history</H3>
            </View>
            {loading ? <View style={{ padding: 20 }}><Sub>Loading…</Sub></View> :
              history.length === 0 ? <View style={{ padding: 20 }}><Sub>No notifications sent yet.</Sub></View> :
              history.slice(0, 30).map((n: any) => (
                <View key={n.id} style={{
                  padding: 16, borderTopWidth: 1, borderTopColor: A.lineLight, gap: 4,
                }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                    <Sub style={{ color: A.ink, fontWeight: '700', flex: 1 }} numberOfLines={1}>{n.title}</Sub>
                    <Badge variant="purple">{(n.target || 'all').toUpperCase()}</Badge>
                  </View>
                  <Small numberOfLines={2}>{n.body}</Small>
                  <Small style={{ marginTop: 2 }}>{n.sent_at ? `Sent ${new Date(n.sent_at).toLocaleString()}` : `Created ${new Date(n.created_at).toLocaleString()}`}</Small>
                </View>
              ))}
          </Card>
        </View>
      </View>
    </AdminShell>
  );
}
