import React from 'react';
import { View, Text, ScrollView } from 'react-native';
import { C, Card, Badge, Button, H2, Sub, WebPage } from './_shell';
import { notify } from './_actions';

const REPORTS = [
  { id: '1', subject: 'Suspected fake listing — 99 Front St', when: 'Apr 8', status: 'reviewing' },
  { id: '2', subject: 'Inappropriate messages from user', when: 'Mar 22', status: 'resolved' },
  { id: '3', subject: 'Off-platform payment request', when: 'Feb 14', status: 'resolved' },
];

export default function WebMyReportsScreen() {
  return (
    <WebPage>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ padding: 24, maxWidth: 720, width: '100%', alignSelf: 'center' }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' }}>
        <View>
          <H2>My reports</H2>
          <Sub>Reports you've submitted to Trust & Safety</Sub>
        </View>
        <Button label="+ New report" variant="outline" onPress={() => notify('Use the report button on a profile or message to file a new report.')} />
      </View>

      <View style={{ marginTop: 20, gap: 10 }}>
        {REPORTS.map((r) => (
          <Card key={r.id}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>{r.subject}</Text>
                <Text style={{ fontSize: 12, color: C.ink3 }}>Submitted {r.when}</Text>
              </View>
              <Badge variant={r.status === 'reviewing' ? 'warning' : 'success'}>{r.status === 'reviewing' ? 'Reviewing' : 'Resolved'}</Badge>
            </View>
          </Card>
        ))}
      </View>
    </ScrollView>
    </WebPage>
  );
}
