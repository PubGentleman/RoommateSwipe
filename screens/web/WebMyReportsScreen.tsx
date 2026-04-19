import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { getMyReports } from '../../services/moderationService';

type Report = {
  id: string;
  reportedType: string;
  reason: string;
  status: string;
  createdAt: string;
  resolvedAt?: string;
  resolution?: string;
};

function fmtDate(iso?: string) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function statusVariant(s: string): 'warning' | 'success' | 'neutral' | 'info' {
  const k = (s || '').toLowerCase();
  if (k === 'actioned' || k === 'resolved') return 'success';
  if (k === 'pending') return 'warning';
  if (k === 'reviewed' || k === 'reviewing' || k === 'in_review') return 'info';
  return 'neutral';
}

function statusLabel(s: string): string {
  const k = (s || '').toLowerCase();
  if (k === 'in_review' || k === 'reviewing') return 'Reviewing';
  if (k === 'reviewed') return 'Reviewed';
  if (k === 'actioned') return 'Resolved';
  if (!k) return 'Submitted';
  return k.charAt(0).toUpperCase() + k.slice(1);
}

function typeLabel(t: string): string {
  const k = (t || '').toLowerCase();
  if (k === 'user') return 'User report';
  if (k === 'listing') return 'Listing report';
  if (k === 'group') return 'Group report';
  if (k === 'message') return 'Message report';
  return 'Report';
}

export default function WebMyReportsScreen() {
  const { user } = useAuth();
  const [items, setItems] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setItems([]); setLoading(false); return; }
    setLoading(true); setErr(null);
    try {
      const rows = await getMyReports(user.id);
      setItems(rows || []);
    } catch (e: any) {
      setErr(e?.message || 'Could not load your reports');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => { load(); }, [load]);

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <View>
            <H2>My reports</H2>
            <Sub>Reports you've submitted to Trust & Safety</Sub>
          </View>
          <Button
            label="+ New report"
            variant="outline"
            onPress={() => notify('Use the report button on a profile, listing, or message to file a new report.')}
          />
        </View>

        {!user ? (
          <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="lock" size={28} color={C.ink3} />
            <Text style={{ fontSize: 14, color: C.ink2, marginTop: 12, fontWeight: '700' }}>Sign in to view your reports</Text>
            <Sub style={{ marginTop: 4 }}>You need to be signed in to see reports you've submitted.</Sub>
          </Card>
        ) : loading ? (
          <View style={{ padding: 48, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
        ) : err ? (
          <Card style={{ marginTop: 20, borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' }}>
            <Text style={{ color: '#B91C1C', fontWeight: '600' }}>{err}</Text>
            <View style={{ flexDirection: 'row', marginTop: 12 }}>
              <Button label="Try again" variant="outline" size="sm" onPress={load} />
            </View>
          </Card>
        ) : items.length === 0 ? (
          <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 32 }}>
            <Feather name="shield" size={28} color={C.ink3} />
            <Text style={{ fontSize: 14, color: C.ink2, marginTop: 12, fontWeight: '700' }}>No reports yet</Text>
            <Sub style={{ marginTop: 4 }}>Anything you report will appear here so you can track status.</Sub>
          </Card>
        ) : (
          <View style={{ marginTop: 20, gap: 10 }}>
            {items.map((r) => (
              <Card key={r.id}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{r.reason || typeLabel(r.reportedType)}</Text>
                    <Text style={{ fontSize: 12, color: C.ink3, marginTop: 2 }}>
                      {typeLabel(r.reportedType)} · Submitted {fmtDate(r.createdAt)}
                    </Text>
                    {r.resolution ? (
                      <Text style={{ fontSize: 12, color: C.ink2, marginTop: 8, fontStyle: 'italic' }}>
                        Resolution: {r.resolution}
                      </Text>
                    ) : null}
                    {r.resolvedAt ? (
                      <Text style={{ fontSize: 11, color: C.ink3, marginTop: 4 }}>Resolved {fmtDate(r.resolvedAt)}</Text>
                    ) : null}
                  </View>
                  <Badge variant={statusVariant(r.status)}>{statusLabel(r.status)}</Badge>
                </View>
              </Card>
            ))}
          </View>
        )}
      </ScrollView>
    </WebPage>
  );
}
