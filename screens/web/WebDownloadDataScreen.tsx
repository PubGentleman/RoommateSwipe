import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { C, Card, Badge, Button, H2, H3, Sub, WebPage } from './_shell';
import { notify } from './_actions';

export default function WebDownloadDataScreen() {
  const onRequest = () => notify('Export requested. Check your email within 48 hours.');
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
        <Text style={{ fontSize: 12, color: C.ink3, marginTop: 12 }}>Your archive will be emailed within 48 hours as a ZIP of JSON files.</Text>
        <Button label="Request export" onPress={onRequest} style={{ marginTop: 16 }} />
      </Card>

      <Card style={{ marginTop: 16 }}>
        <H3>Recent requests</H3>
        <View style={{ marginTop: 10, gap: 8 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
            <View>
              <Text style={{ fontSize: 14, color: C.ink }}>Apr 2, 2026</Text>
              <Text style={{ fontSize: 11, color: C.ink3 }}>archive_apr2.zip · 4.2 MB</Text>
            </View>
            <Badge variant="success">Ready</Badge>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 8 }}>
            <View>
              <Text style={{ fontSize: 14, color: C.ink }}>Jan 12, 2026</Text>
              <Text style={{ fontSize: 11, color: C.ink3 }}>Expired</Text>
            </View>
            <Badge variant="neutral">Expired</Badge>
          </View>
        </View>
      </Card>
    </ScrollView>
    </WebPage>
  );
}
