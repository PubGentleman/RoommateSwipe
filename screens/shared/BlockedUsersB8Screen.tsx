import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, Platform, Alert } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { getBlockedUsers, unblockUser } from '../../services/moderationService';
import { displayNameOf } from '../../utils/displayName';
import { confirmAction } from '../web/_actions';
import { notify } from '../../components/batch8/b8notify';
import { B8, B8Page, B8Card, B8Button, B8Text, B8Divider, BODY, DISPLAY } from '../../components/batch8/b8ui';

function fmtDate(v: any): string {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d.getTime())) return '';
  return 'Blocked ' + d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

/** S05 Blocked users. Shared by web and native, renter and host. */
export default function BlockedUsersB8Screen() {
  const { user } = useAuth() as any;
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) { setLoading(false); return; }
    setLoading(true);
    try { setItems((await getBlockedUsers(user.id)) || []); }
    catch (e: any) { notify(e?.message || 'Could not load blocked users'); }
    finally { setLoading(false); }
  }, [user?.id]);
  useEffect(() => { load(); }, [load]);

  const onUnblock = async (row: any) => {
    if (!user) return;
    const blockedId = row.blocked_id || row.blocked?.id;
    const name = displayNameOf(row.blocked, 'this user');
    if (!blockedId) return;
    const ok = Platform.OS === 'web'
      ? await confirmAction('Unblock ' + name + '?')
      : await new Promise<boolean>((res) => Alert.alert('Unblock ' + name + '?', undefined, [
          { text: 'Cancel', style: 'cancel', onPress: () => res(false) },
          { text: 'Unblock', onPress: () => res(true) },
        ], { onDismiss: () => res(false) }));
    if (!ok) return;
    setBusyId(blockedId);
    try {
      await unblockUser(user.id, blockedId);
      setItems((cur) => cur.filter((x) => (x.blocked_id || x.blocked?.id) !== blockedId));
      notify(name + ' unblocked');
    } catch (e: any) { notify(e?.message || 'Could not unblock'); }
    finally { setBusyId(null); }
  };

  return (
    <B8Page title="Blocked users" testID="blocked-users">
      <B8Card title={'Blocked users' + (loading ? '' : ' (' + items.length + ')')} testID="blocked-users-card">
        <B8Text muted>Blocked accounts can't message you or see your profile.</B8Text>
        {loading ? <ActivityIndicator color={B8.ink} style={{ marginVertical: 20 }} /> : items.length === 0 ? (
          <View style={{ paddingVertical: 20, alignItems: 'center' }} testID="blocked-users-empty">
            <Text style={[{ fontSize: 15, fontWeight: '700', color: B8.ink }, DISPLAY]}>No blocked users</Text>
            <B8Text muted style={{ marginTop: 4 }}>Anyone you block will appear here.</B8Text>
          </View>
        ) : items.map((b, i) => {
          const name = displayNameOf(b.blocked, 'Anonymous user');
          const id = b.blocked_id || b.blocked?.id || String(i);
          return (
            <View key={id}>
              <B8Divider />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: B8.coral, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={[{ fontWeight: '800', color: B8.ink }, DISPLAY]}>{String(name).slice(0, 1).toUpperCase()}</Text>
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={[{ fontSize: 15, fontWeight: '600', color: B8.ink }, BODY]}>{name}</Text>
                  <Text style={[{ fontSize: 14, color: B8.muted }, BODY]}>{fmtDate(b.created_at)}</Text>
                </View>
                <B8Button label={busyId === id ? 'Unblocking…' : 'Unblock'} variant="outline" onPress={() => onUnblock(b)} disabled={busyId === id} testID={'blocked-unblock-' + id} />
              </View>
            </View>
          );
        })}
      </B8Card>
    </B8Page>
  );
}
