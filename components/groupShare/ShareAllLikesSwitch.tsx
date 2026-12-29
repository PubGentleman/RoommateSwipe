/**
 * Group Settings switch: "Share all my likes with this group". Off by default, per member per group.
 * Stored in the member's own users.privacy_settings JSON (no schema change).
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Switch, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette } from '../../constants/tokens';
import { useAuth } from '../../contexts/AuthContext';
import { getShareAllLikes, setShareAllLikes } from '../../services/groupListingShareService';

export function ShareAllLikesSwitch({ groupId }: { groupId: string }) {
  const { user } = useAuth();
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    if (!user?.id || !groupId) return;
    getShareAllLikes(user.id, groupId).then((v) => { if (alive) setOn(v); }).catch(() => { if (alive) setOn(false); });
    return () => { alive = false; };
  }, [user?.id, groupId]);

  const change = async (v: boolean) => {
    if (!user?.id || busy) return;
    setBusy(true);
    setError(null);
    const prev = on;
    setOn(v);
    try {
      await setShareAllLikes(user.id, groupId, v);
    } catch (e: any) {
      setOn(prev);
      setError('Could not save this setting. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (!user?.id || !groupId) return null;
  return (
    <View style={s.row} testID="group-share-all-likes-row">
      <View style={s.icon}><Feather name="heart" size={16} color={palette.coral} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.label}>Share all my likes with this group</Text>
        <Text style={s.desc}>Off by default. When on, apartments you save are also added to this group's Shortlist. Your likes stay private otherwise.</Text>
        {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
      </View>
      <Switch
        value={on}
        onValueChange={(v) => { void change(v); }}
        disabled={busy}
        trackColor={{ false: '#D9D9DF', true: palette.coral }}
        thumbColor="#FFFFFF"
        accessibilityLabel="Share all my likes with this group"
        testID="group-share-all-likes-switch"
      />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  icon: { width: 32, height: 32, borderRadius: 16, backgroundColor: 'rgba(255,90,74,0.10)', alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 15, fontWeight: '700', color: '#111111' },
  desc: { fontSize: 13, color: '#5B5B66', marginTop: 2, lineHeight: 18 },
  error: { fontSize: 13, color: '#B91C1C', marginTop: 4 },
});

export default ShareAllLikesSwitch;
