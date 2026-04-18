import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, Switch } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebPiAutoMatchSettingsScreen() {
  const [enabled, setEnabled] = useState(true);
  const [autoLike, setAutoLike] = useState(false);
  const [autoMessage, setAutoMessage] = useState(false);
  const [notifyBeforeInvite, setNotifyBeforeInvite] = useState(true);
  const [dailyCap, setDailyCap] = useState(10);
  const navigation = useNavigation<any>();
  const onSave = () => { notify('Pi auto-match settings saved'); try { navigation.goBack(); } catch { /* no-op */ } };

  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', ...(({ background: 'linear-gradient(135deg, #FF6B6B, #4ECDC4)' } as any)) }}>
          <Text style={{ fontSize: 22 }}>🤖</Text>
        </View>
        <View style={{ flex: 1 }}>
          <H2>Pi Auto-Match</H2>
          <Sub>Let Pi find and act on great matches for you</Sub>
        </View>
        <Switch value={enabled} onValueChange={setEnabled} />
      </View>

      <Card style={{ marginTop: 20 }}>
        <H3>What Pi can do</H3>
        <Row label="Auto-like high compatibility (90%+)" value={autoLike} onChange={setAutoLike} />
        <Row label="Auto-send opening message" value={autoMessage} onChange={setAutoMessage} />
        <Row label="Notify before group invite" value={notifyBeforeInvite} onChange={setNotifyBeforeInvite} />
      </Card>

      <Card style={{ marginTop: 16 }}>
        <H3>Daily cap</H3>
        <Sub>Pi will take at most this many actions per day</Sub>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, flexWrap: 'wrap' }}>
          {[5, 10, 20, 50].map((n) => (
            <Badge key={n} variant={dailyCap === n ? 'primary' : 'neutral'}>
              <Text onPress={() => setDailyCap(n)}>{n}/day</Text>
            </Badge>
          ))}
        </View>
      </Card>

      <Card style={{ marginTop: 16 }}>
        <H3>Style</H3>
        <Sub>How Pi opens conversations on your behalf</Sub>
        <View style={{ gap: 8, marginTop: 12 }}>
          {['Friendly & casual', 'Professional', 'Playful', 'Direct'].map((s) => (
            <View key={s} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}>
              <Text style={{ fontSize: 14, color: C.ink }}>{s}</Text>
              <View style={{ width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: s === 'Friendly & casual' ? C.primary : C.line, alignItems: 'center', justifyContent: 'center' }}>
                {s === 'Friendly & casual' ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: C.primary }} /> : null}
              </View>
            </View>
          ))}
        </View>
      </Card>

      <Button label="Save settings" onPress={onSave} style={{ marginTop: 20 }} />
    </ScrollView>
    </WebPage>
  );
}

function Row({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: C.lineLight }}>
      <Text style={{ fontSize: 14, color: C.ink }}>{label}</Text>
      <Switch value={value} onValueChange={onChange} />
    </View>
  );
}
