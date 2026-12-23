import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, ActivityIndicator } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import { C, R, Button, WebPage } from './_shell';
import { supabase } from '../../lib/supabase';

export default function WebAiGroupInviteScreen() {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const inviteId: string | undefined = route?.params?.id || route?.params?.groupId;
  const [loading, setLoading] = useState(true);
  const [group, setGroup] = useState<any | null>(null);

  useEffect(() => {
    let alive = true;
    if (!inviteId) { setLoading(false); return; }
    (async () => {
      try {
        const { data } = await supabase
          .from('preformed_groups')
          .select('id, name, city, status')
          .eq('id', inviteId)
          .maybeSingle();
        if (alive) setGroup(data || null);
      } catch {
        if (alive) setGroup(null);
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [inviteId]);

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
        <View style={s.center} testID="ai-invite-not-found">
          <Text style={s.title}>Invite not found</Text>
          <Text style={s.sub}>This group invite link may have expired or is no longer available.</Text>
          <Button label="Back to Groups" onPress={goGroups} style={{ marginTop: 20 }} />
        </View>
      </WebPage>
    );
  }

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, maxWidth: 520, width: '100%', alignSelf: 'center' }}>
        <Text style={s.label}>PI MATCHED GROUP</Text>
        <Text style={s.title}>{group.name || 'Roommate group'}</Text>
        {group.city ? <Text style={s.sub}>{group.city}</Text> : null}
        <Button
          label="Open invite"
          onPress={() => { try { navigation.navigate('WebPiInvite' as any, { id: group.id }); } catch { goGroups(); } }}
          style={{ marginTop: 24 }}
        />
        <Pressable onPress={goGroups} style={{ marginTop: 12, paddingVertical: 12, alignItems: 'center' }}>
          <Text style={{ color: C.ink3, fontWeight: '600' }}>Back to Groups</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 32, minHeight: 360 },
  label: { fontSize: 12, fontWeight: '700', letterSpacing: 0.5, color: C.primary, marginBottom: 8 },
  title: { fontSize: 24, fontWeight: '800', color: C.ink, marginBottom: 8, textAlign: 'center' },
  sub: { fontSize: 14, color: C.ink3, textAlign: 'center', maxWidth: 380, lineHeight: 20 },
});
