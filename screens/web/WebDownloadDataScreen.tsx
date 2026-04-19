import React, { useCallback, useState } from 'react';
import { View, Text, ScrollView, ActivityIndicator, Platform, Pressable, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';

type ExportRow = {
  id: string;
  status: 'pending' | 'completed' | 'partial' | 'failed' | 'expired';
  archive_path: string | null;
  archive_size_bytes: number | null;
  created_at: string;
  expires_at: string | null;
  omissions: any;
};

function fmtSize(bytes?: number | null) {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtDate(iso: string) {
  try {
    return new Date(iso).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso;
  }
}

export default function WebDownloadDataScreen() {
  const { user } = useAuth();
  const [rows, setRows] = useState<ExportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [requesting, setRequesting] = useState(false);
  const [linkBusyId, setLinkBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user?.id) { setLoading(false); return; }
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('data_export_requests')
        .select('id, status, archive_path, archive_size_bytes, created_at, expires_at, omissions')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(10);
      if (error) throw error;
      const now = Date.now();
      const normalized: ExportRow[] = (data || []).map((r: any) => {
        const exp = r.expires_at ? Date.parse(r.expires_at) : 0;
        const stale = exp && exp < now;
        const status: ExportRow['status'] =
          (r.status === 'completed' || r.status === 'partial') && stale ? 'expired' : r.status;
        return { ...r, status };
      });
      setRows(normalized);
    } catch (e: any) {
      console.warn('[WebDownloadData] load failed', e?.message || e);
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openSignedUrl = (url: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener');
    } else {
      Linking.openURL(url).catch(() => notify('Could not open link'));
    }
  };

  const onRequest = async () => {
    if (!user?.id) { notify('Please log in first'); return; }
    if (requesting) return;
    setRequesting(true);
    try {
      const { data, error } = await supabase.functions.invoke('request-data-export', { body: {} });
      if (error) {
        const msg = (error as any)?.context?.error || (error as any)?.message || 'Could not request export';
        notify(msg);
        return;
      }
      const emailed: string | null | undefined = (data as any)?.emailedTo;
      const status: string = (data as any)?.status || 'completed';
      const requestId: string | undefined = (data as any)?.requestId;
      const partialNote = status === 'partial' ? ' Some data sets were truncated — see Recent requests for details.' : '';
      notify(emailed ? `Export ready. Link sent to ${emailed}.${partialNote}` : `Export ready.${partialNote}`);
      await load();
      if (requestId) {
        await onDownload(requestId);
      }
    } catch (e: any) {
      notify(e?.message || 'Could not request export');
    } finally {
      setRequesting(false);
    }
  };

  const onDownload = async (requestId: string) => {
    setLinkBusyId(requestId);
    try {
      const { data, error } = await supabase.functions.invoke('get-data-export-link', { body: { requestId } });
      if (error) {
        const msg = (error as any)?.context?.error || (error as any)?.message || 'Could not get download link';
        notify(msg);
        return;
      }
      const url: string | undefined = (data as any)?.url;
      if (!url) { notify('Could not get download link'); return; }
      openSignedUrl(url);
    } catch (e: any) {
      notify(e?.message || 'Could not get download link');
    } finally {
      setLinkBusyId(null);
    }
  };

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
        <H2>Download your data</H2>
        <Sub>We'll prepare a complete export of everything tied to your account</Sub>

        <Card style={{ marginTop: 20 }}>
          <H3>What's included</H3>
          <View style={{ marginTop: 10, gap: 6 }}>
            {['Profile information', 'Photos & uploads', 'Messages & matches', 'Group activity', 'Listing interactions', 'Subscription history'].map((it) => (
              <View key={it} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={{ color: C.success }}>✓</Text>
                <Text style={{ fontSize: 14, color: C.ink2 }}>{it}</Text>
              </View>
            ))}
          </View>
          <Text style={{ fontSize: 12, color: C.ink3, marginTop: 12 }}>
            Your archive is generated as a JSON file and emailed to you. Archives are kept for 7 days; download links are short-lived for security and re-issued from this page. Limit: one export per 24 hours.
          </Text>
          <Button label={requesting ? 'Preparing export…' : 'Request export'} onPress={onRequest} disabled={requesting} style={{ marginTop: 16 }} />
        </Card>

        <Card style={{ marginTop: 16 }}>
          <H3>Recent requests</H3>
          {loading ? (
            <View style={{ padding: 24, alignItems: 'center' }}><ActivityIndicator color={C.primary} /></View>
          ) : rows.length === 0 ? (
            <Text style={{ fontSize: 13, color: C.ink3, marginTop: 10 }}>No exports yet. Request one above to get started.</Text>
          ) : (
            <View style={{ marginTop: 10, gap: 4 }}>
              {rows.map((r) => {
                const sizeStr = fmtSize(r.archive_size_bytes);
                const omissionCount = Array.isArray(r.omissions) ? r.omissions.length : 0;
                let subline: string;
                if (r.status === 'completed' || r.status === 'partial') {
                  subline = `archive_${r.id.slice(0, 8)}.json${sizeStr ? ` · ${sizeStr}` : ''}${r.status === 'partial' && omissionCount > 0 ? ` · ${omissionCount} dataset${omissionCount === 1 ? '' : 's'} truncated` : ''}`;
                } else if (r.status === 'expired') {
                  subline = 'Link expired';
                } else if (r.status === 'failed') {
                  subline = 'Generation failed';
                } else {
                  subline = 'Preparing…';
                }
                const variant: 'success' | 'warning' | 'neutral' | 'info' =
                  r.status === 'completed' ? 'success'
                    : r.status === 'partial' ? 'warning'
                    : r.status === 'failed' ? 'warning'
                    : r.status === 'pending' ? 'info' : 'neutral';
                const label = r.status === 'completed' ? 'Ready' : r.status === 'partial' ? 'Partial' : r.status === 'failed' ? 'Failed' : r.status === 'pending' ? 'Pending' : 'Expired';
                const downloadable = (r.status === 'completed' || r.status === 'partial') && !!r.archive_path;
                const busy = linkBusyId === r.id;
                return (
                  <Pressable
                    key={r.id}
                    onPress={() => downloadable && !busy && onDownload(r.id)}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 10 }}
                  >
                    <View style={{ flex: 1, paddingRight: 12 }}>
                      <Text style={{ fontSize: 14, color: C.ink, fontWeight: '600' }}>{fmtDate(r.created_at)}</Text>
                      <Text style={{ fontSize: 11, color: C.ink3, marginTop: 2 }}>{subline}</Text>
                    </View>
                    {downloadable ? (
                      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                        <Text style={{ fontSize: 12, color: C.primary, fontWeight: '700' }}>{busy ? 'Loading…' : 'Download'}</Text>
                        <Badge variant={variant}>{label}</Badge>
                      </View>
                    ) : (
                      <Badge variant={variant}>{label}</Badge>
                    )}
                  </Pressable>
                );
              })}
            </View>
          )}
        </Card>
      </ScrollView>
    </WebPage>
  );
}
