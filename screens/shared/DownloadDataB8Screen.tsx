import React, { useCallback, useState } from 'react';
import { View, Text, ActivityIndicator, Platform, Linking } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { notify } from '../../components/batch8/b8notify';
import { useAuth } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { invokeEdge } from '../../lib/invokeEdge';
import { B8, B8Page, B8Card, B8Button, B8Pill, B8Text, B8Divider, BODY } from '../../components/batch8/b8ui';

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
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}
function fmtDate(iso: string) {
  try { return new Date(iso).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' }); } catch { return iso; }
}

/** S07 Download data. Shared by web and native, renter and host. */
export default function DownloadDataB8Screen() {
  const { user } = useAuth() as any;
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
      setRows((data || []).map((r: any) => {
        const exp = r.expires_at ? Date.parse(r.expires_at) : 0;
        const stale = exp && exp < now;
        const status: ExportRow['status'] = (r.status === 'completed' || r.status === 'partial') && stale ? 'expired' : r.status;
        return { ...r, status };
      }));
    } catch (e: any) {
      console.warn('[DownloadData] load failed', e?.message || e);
    } finally { setLoading(false); }
  }, [user?.id]);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openSignedUrl = (url: string) => {
    if (Platform.OS === 'web' && typeof window !== 'undefined') window.open(url, '_blank', 'noopener');
    else Linking.openURL(url).catch(() => notify('Could not open link'));
  };
  const onDownload = async (requestId: string) => {
    setLinkBusyId(requestId);
    try {
      const data = await invokeEdge<any>('get-data-export-link', { requestId });
      const url: string | undefined = data?.url;
      if (!url) { notify('Could not get download link'); return; }
      openSignedUrl(url);
    } catch (e: any) { notify(e?.message || 'Could not get download link'); }
    finally { setLinkBusyId(null); }
  };
  const onRequest = async () => {
    if (!user?.id) { notify('Please log in first'); return; }
    if (requesting) return;
    setRequesting(true);
    try {
      const data = await invokeEdge<any>('request-data-export', {});
      const status: string = data?.status || 'completed';
      const requestId: string | undefined = data?.requestId;
      notify('Export ready.' + (status === 'partial' ? ' Some data sets were truncated; see Recent requests for details.' : ''));
      await load();
      if (requestId) await onDownload(requestId);
    } catch (e: any) { notify(e?.message || 'Could not request export'); }
    finally { setRequesting(false); }
  };

  return (
    <B8Page title="Download my data" testID="download-data">
      <B8Card title="Download your data" testID="download-data-card">
        <B8Text muted>Receive a downloadable archive of your Rhome profile, saved items, and messages.</B8Text>
        <B8Button label={requesting ? 'Preparing export…' : 'Request data export'} variant="coral" onPress={onRequest} disabled={requesting} testID="download-data-request" style={{ marginTop: 12, alignSelf: 'flex-start' }} />
      </B8Card>
      <B8Card title="Recent requests" testID="download-data-recent">
        {loading ? <ActivityIndicator color={B8.ink} /> : rows.length === 0 ? (
          <B8Text muted testID="download-data-empty">No export requests yet.</B8Text>
        ) : rows.map((r) => (
          <View key={r.id}>
            <B8Divider />
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 }}>
              <View style={{ flex: 1 }}>
                <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink }, BODY]}>{'Requested ' + fmtDate(r.created_at)}</Text>
                <Text style={[{ fontSize: 14, color: B8.muted }, BODY]}>{[fmtSize(r.archive_size_bytes), r.expires_at ? 'Expires ' + fmtDate(r.expires_at) : ''].filter(Boolean).join(' · ')}</Text>
              </View>
              <B8Pill label={r.status.charAt(0).toUpperCase() + r.status.slice(1)} tone={r.status === 'completed' ? 'ok' : 'neutral'} />
              {(r.status === 'completed' || r.status === 'partial') ? (
                <B8Button label={linkBusyId === r.id ? 'Opening…' : 'Download'} onPress={() => onDownload(r.id)} disabled={linkBusyId === r.id} />
              ) : null}
            </View>
          </View>
        ))}
      </B8Card>
      <B8Text muted style={{ textAlign: 'center' }}>Your data is only shared with you. Download links expire for your protection.</B8Text>
    </B8Page>
  );
}
