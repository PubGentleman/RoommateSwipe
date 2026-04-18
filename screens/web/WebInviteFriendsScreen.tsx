import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import { C, Card, Button, H2, H3, Sub, WebPage } from './_shell';
import { copyToClipboard, notify } from './_actions';

export default function WebInviteFriendsScreen() {
  const code = 'RHOME-7K2P';
  const link = 'https://rhomeapp.io/i/' + code;
  const onCopy = async () => { const ok = await copyToClipboard(code); notify(ok ? 'Code copied to clipboard' : 'Copy failed'); };
  const onShare = async () => { const ok = await copyToClipboard(link); notify(ok ? 'Invite link copied' : 'Copy failed'); };
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <H2>Invite friends, earn credits</H2>
      <Sub>Get $20 for every friend who joins and completes their profile</Sub>

      <Card style={{ marginTop: 20, alignItems: 'center', paddingVertical: 28, ...(({ backgroundImage: 'linear-gradient(135deg, #FFE5E8, #E6FAF8)' } as any)) }}>
        <Text style={{ fontSize: 14, color: C.ink2 }}>Your invite code</Text>
        <Text style={{ fontSize: 32, fontWeight: '900', color: C.primary, letterSpacing: 2, marginTop: 8 }}>{code}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 16 }}>
          <Button label="Copy code" variant="outline" onPress={onCopy} />
          <Button label="Share link" onPress={onShare} />
        </View>
      </Card>

      <H3 style={{ marginTop: 24 }}>Quick share</H3>
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 12, flexWrap: 'wrap' }}>
        {[
          { label: '✉️ Email', },
          { label: '📱 SMS', },
          { label: '💬 WhatsApp', },
          { label: '📷 Instagram', },
        ].map((s) => (
          <Pressable key={s.label} style={{ paddingHorizontal: 16, paddingVertical: 10, borderWidth: 1, borderColor: C.line, borderRadius: 999, backgroundColor: C.bg }}>
            <Text style={{ fontSize: 13, fontWeight: '600', color: C.ink2 }}>{s.label}</Text>
          </Pressable>
        ))}
      </View>

      <Card style={{ marginTop: 24 }}>
        <H3>Your rewards</H3>
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 12 }}>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 28, fontWeight: '900', color: C.ink }}>3</Text>
            <Text style={{ fontSize: 12, color: C.ink3 }}>Friends joined</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 28, fontWeight: '900', color: C.success }}>$60</Text>
            <Text style={{ fontSize: 12, color: C.ink3 }}>Credits earned</Text>
          </View>
          <View style={{ flex: 1, alignItems: 'center' }}>
            <Text style={{ fontSize: 28, fontWeight: '900', color: C.warning }}>2</Text>
            <Text style={{ fontSize: 12, color: C.ink3 }}>Pending</Text>
          </View>
        </View>
      </Card>
    </ScrollView>
    </WebPage>
  );
}
