import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, Button, WebPage } from './_shell';
import { supabase } from '../../lib/supabase';

export default function WebPiReplacementVoteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const voteId: string | undefined = route?.params?.id || route?.params?.groupId;
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<any | null>(null);

  useEffect(() => {
    let alive = true;
    if (!voteId) { setLoading(false); return; }
    (async () => {
      try {
        const { data } = await supabase
          .from('preformed_groups')
          .select('id, name, status')
          .eq('id', voteId)
          .maybeSingle();
        if (alive) setGroup(data || null);
      } catch {
        if (alive) setGroup(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [voteId]);

  const goGroups = () => { try { navigation.navigate('WebGroups' as any); } catch { /* no-op */ } };

  if (loading) {
    return (
      <WebPage>
        <View style={s.center}><ActivityIndicator color={C.primary} /></View>
      </WebPage>
    );
  }

  if (!group) {
    return (
      <WebPage>
        <View style={s.center} testID="pi-vote-not-found">
          <Text style={s.title}>Vote not found</Text>
          <Text style={s.sub}>This replacement vote may have closed or the link is no longer valid.</Text>
          <Button label="Back to Groups" onPress={goGroups} style={{ marginTop: 20 }} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <View style={s.center}>
        <Text style={s.title}>{group.name || 'Group vote'}</Text>
        <Text style={s.sub}>There are no active replacement votes for this group right now.</Text>
        <Button label="Back to Groups" onPress={goGroups} style={{ marginTop: 20 }} />
      </View>
    </WebPage>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, minHeight: 360 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, marginBottom: 8, textAlign: 'center' },
  sub: { fontSize: 14, color: C.ink3, textAlign: 'center', maxWidth: 380, lineHeight: 20 },
});
