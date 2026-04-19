import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H1, H2, H3, Sub, WebPage } from './_shell';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { getSubscription } from '../../services/subscriptionService';

type Check = { name: string; ok: boolean | null; detail?: string };

export default function WebDiagnosticScreen() {
  const nav = useNavigation<any>();
  const { user } = useAuth();
  const [running, setRunning] = useState(false);
  const [checks, setChecks] = useState<Check[]>([]);

  const run = useCallback(async () => {
    setRunning(true);
    const next: Check[] = [];

    next.push({ name: 'Platform', ok: true, detail: Platform.OS });
    next.push({ name: 'Authenticated', ok: !!user, detail: user?.email || 'Not signed in' });
    next.push({ name: 'Role', ok: !!(user as any)?.role, detail: (user as any)?.role || 'unknown' });

    try {
      const { error } = await supabase.from('users').select('id').limit(1);
      next.push({ name: 'Supabase reachable', ok: !error, detail: error?.message || 'OK' });
    } catch (e: any) {
      next.push({ name: 'Supabase reachable', ok: false, detail: e?.message || 'Failed' });
    }

    if (user?.id) {
      try {
        const { data, error } = await supabase.from('users').select('id').eq('id', user.id).maybeSingle();
        next.push({ name: 'Profile row', ok: !error && !!data, detail: error?.message || (data ? 'Found' : 'Missing') });
      } catch (e: any) {
        next.push({ name: 'Profile row', ok: false, detail: e?.message || 'Failed' });
      }

      try {
        const sub = await getSubscription(user.id);
        next.push({ name: 'Subscription', ok: !!sub, detail: sub ? `${sub.plan} / ${sub.status}` : 'No active subscription' });
      } catch (e: any) {
        next.push({ name: 'Subscription', ok: false, detail: e?.message || 'Failed' });
      }
    }

    next.push({ name: 'Realtime channel', ok: typeof supabase.channel === 'function', detail: typeof supabase.channel === 'function' ? 'Available' : 'Missing' });
    next.push({ name: 'Local storage', ok: typeof window !== 'undefined' && !!window.localStorage, detail: typeof window !== 'undefined' ? 'Available' : 'N/A' });

    setChecks(next);
    setRunning(false);
  }, [user]);

  useEffect(() => { run(); }, [run]);

  const passed = checks.filter(c => c.ok === true).length;
  const failed = checks.filter(c => c.ok === false).length;

  return (
    <WebPage>
      <View style={{ maxWidth: 900, alignSelf: 'center', width: '100%', padding: 24, gap: 16 }}>
        <H1>System diagnostics</H1>
        <Sub>Run health checks against your account, Supabase backend, and runtime environment.</Sub>

        <Card>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
            <H3>Health summary</H3>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Badge variant="success">{passed} pass</Badge>
              {failed > 0 ? <Badge variant="error">{failed} fail</Badge> : null}
            </View>
          </View>
          {running ? (
            <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
          ) : (
            <View style={{ gap: 6 }}>
              {checks.map((c, idx) => (
                <View key={idx} style={{ flexDirection: 'row', alignItems: 'center', padding: 12, backgroundColor: C.bg2, borderRadius: 10, gap: 12 }}>
                  <Feather
                    name={c.ok === true ? 'check-circle' : c.ok === false ? 'x-circle' : 'help-circle'}
                    size={18}
                    color={c.ok === true ? C.success : c.ok === false ? C.error : C.ink4}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{c.name}</Text>
                    {c.detail ? <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>{c.detail}</Text> : null}
                  </View>
                </View>
              ))}
            </View>
          )}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 16, flexWrap: 'wrap' }}>
            <Button label={running ? 'Running…' : 'Re-run checks'} icon="refresh-ccw" onPress={run} disabled={running} />
            <Button label="Open settings" variant="outline" icon="settings" onPress={() => nav.navigate('WebSettings' as any)} />
          </View>
        </Card>

        <Card>
          <H3>Debug info</H3>
          <View style={{ marginTop: 8, gap: 4 }}>
            <KV k="User ID" v={user?.id || '—'} />
            <KV k="Email" v={user?.email || '—'} />
            <KV k="Role" v={(user as any)?.role || '—'} />
            <KV k="User agent" v={typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 80) : '—'} />
          </View>
        </Card>
      </View>
    </WebPage>
  );
}

function KV({ k, v }: { k: string; v: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
      <Text style={{ fontSize: 12, color: C.ink3 }}>{k}</Text>
      <Text style={{ fontSize: 12, color: C.ink, fontFamily: Platform.OS === 'web' ? 'monospace' : undefined, maxWidth: '70%' }} numberOfLines={1}>{v}</Text>
    </View>
  );
}
