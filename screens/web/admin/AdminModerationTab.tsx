import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, Image } from 'react-native';
import { A, Badge, Btn, Card, Small, Sub } from './_shell';
import { describeError, useAdminCtx } from './AdminGate';
import AdminReportsTab from './AdminReportsTab';
import { PhotoModRow, PhotoModStatus, listPhotoModeration, reviewPhotoModeration } from '../../../services/adminConsoleService';

function PhotosQueue() {
  const { canMutate, write } = useAdminCtx();
  const canReview = canMutate('photo.review');
  const [status, setStatus] = useState<PhotoModStatus | 'all'>('pending');
  const [rows, setRows] = useState<PhotoModRow[]>([]);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setBusy(true); setErr(null);
    try { const r = await listPhotoModeration({ status, limit: 25, offset: 0 }); setRows(r.rows); }
    catch (e) { setErr(describeError(e)); setRows([]); }
    finally { setBusy(false); }
  }, [status]);
  useEffect(() => { load(); }, [load]);

  const act = async (id: string, decision: 'approved' | 'rejected') => {
    setErr(null);
    const reason = (reasons[id] || '').trim();
    if (decision === 'rejected' && reason.length < 3) {
      setErr('Please enter a rejection reason (at least 3 characters).'); return;
    }
    try { await write(() => reviewPhotoModeration(id, decision, reason)); await load(); }
    catch (e) { setErr(describeError(e)); }
  };

  return (
    <View style={{ gap: 12 }}>
      <Sub>Queued/reported photos only (audited). Rejections require a reason.</Sub>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {(['pending', 'approved', 'rejected', 'all'] as const).map((s) => (
          <Btn key={s} label={s.toUpperCase()} size="sm" variant={status === s ? 'primary' : 'outline'} onPress={() => setStatus(s)} />
        ))}
        <View style={{ flex: 1 }} />
        <Btn label="Refresh" size="sm" variant="outline" onPress={load} disabled={busy} />
      </View>
      {err ? <Text style={{ color: A.danger, fontSize: 13 }}>{err}</Text> : null}
      {rows.length === 0 && !busy ? <Card><Sub>No photos in this queue.</Sub></Card> : null}
      {rows.map((pm) => (
        <Card key={pm.id} style={{ padding: 14, gap: 10 }}>
          <View style={{ flexDirection: 'row', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <Image source={{ uri: pm.photo_url }} style={{ width: 96, height: 96, borderRadius: 10, backgroundColor: A.bg3 }} />
            <View style={{ flex: 1, minWidth: 200, gap: 4 }}>
              <Text style={{ fontWeight: '700', color: A.ink }}>{pm.user_name || pm.user_id}</Text>
              <Small>submitted {new Date(pm.created_at).toLocaleString()}</Small>
              <Badge variant={pm.status === 'approved' ? 'success' : pm.status === 'rejected' ? 'danger' : 'warning'}>{pm.status.toUpperCase()}</Badge>
              {pm.rejection_reason ? <Small>reason: {pm.rejection_reason}</Small> : null}
            </View>
          </View>
          {canReview && pm.status === 'pending' ? (
            <View style={{ gap: 8 }}>
              <TextInput
                value={reasons[pm.id] || ''}
                onChangeText={(t) => setReasons((prev) => ({ ...prev, [pm.id]: t }))}
                placeholder="Reason (required to reject)"
                placeholderTextColor={A.ink4}
                style={{ borderWidth: 1, borderColor: A.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 13, color: A.ink, backgroundColor: A.bg }}
              />
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Btn label="Approve" size="sm" variant="success" onPress={() => act(pm.id, 'approved')} />
                <Btn label="Reject" size="sm" variant="danger" onPress={() => act(pm.id, 'rejected')} />
              </View>
            </View>
          ) : null}
        </Card>
      ))}
    </View>
  );
}

export default function AdminModerationTab({
  onJumpToUser, onJumpToListing,
}: { onJumpToUser?: (q: string) => void; onJumpToListing?: (q: string) => void }) {
  const [sub, setSub] = useState<'reports' | 'photos'>('reports');
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
        <Btn label="Reports" variant={sub === 'reports' ? 'primary' : 'outline'} onPress={() => setSub('reports')} />
        <Btn label="Photo moderation" variant={sub === 'photos' ? 'primary' : 'outline'} onPress={() => setSub('photos')} />
      </View>
      {sub === 'reports' ? <AdminReportsTab onJumpToUser={onJumpToUser} onJumpToListing={onJumpToListing} /> : <PhotosQueue />}
    </View>
  );
}
