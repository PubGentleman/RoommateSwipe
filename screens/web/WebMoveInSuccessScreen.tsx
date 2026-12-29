import { INVITE_COPY } from '../../constants/boostDraftStrings';
import React from 'react';
import { View, Text, ScrollView, Platform } from 'react-native';
import { useNavigation, useRoute } from '@react-navigation/native';
import Feather from '@expo/vector-icons/Feather';
import { C, R, Card, Button, H1, Sub, WebPage } from './_shell';

import { palette } from '../../constants/tokens';
export default function WebMoveInSuccessScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  // Pass 21 (P1-2): only claim the profile is paused when the check-in actually paused it.
  const profilePaused = route?.params?.profilePaused === true || route?.params?.profilePaused === 'true';

  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 24, maxWidth: 640, width: '100%', alignSelf: 'center' }}>
        {/* hero */}
        <View
          style={[
            {
              borderRadius: R.xl,
              padding: 32,
              alignItems: 'center',
              backgroundColor: C.primary,
            },
            Platform.OS === 'web'
              ? ({ backgroundImage: `linear-gradient(135deg, ${C.primary}, ${C.secondary})` } as any)
              : {},
          ]}
        >
          <View
            style={{
              width: 88,
              height: 88,
              borderRadius: 44,
              backgroundColor: 'rgba(255,255,255,0.18)',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16,
            }}
          >
            <Feather name="home" size={44} color="#fff" />
          </View>
          <H1 style={{ color: '#fff', textAlign: 'center' }}>You're home!</H1>
          <Text style={{ fontSize: 15, color: 'rgba(255,255,255,0.9)', textAlign: 'center', marginTop: 8, lineHeight: 22 }}>
            {profilePaused ? "Congrats on your new place. Your search profile has been paused so you won't get more match nudges." : 'Thanks for checking in. Your answers were saved.'}
          </Text>
        </View>

        {/* paused profile card */}
        {profilePaused ? (
        <Card style={{ marginTop: 20, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(91,127,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="pause-circle" size={20} color={C.info} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>Profile paused</Text>
            <Sub style={{ marginTop: 2 }}>
              Other renters and hosts won't see you in search. You can reactivate any time from Profile → Settings.
            </Sub>
            <Button
              label="Manage profile"
              variant="outline"
              size="sm"
              onPress={() => nav.navigate('WebProfile')}
              style={{ marginTop: 12, alignSelf: 'flex-start' }}
            />
          </View>
        </Card>
        ) : (
        <Card style={{ marginTop: 20, flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
          <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(91,127,255,0.12)', alignItems: 'center', justifyContent: 'center' }}>
            <Feather name="check-circle" size={20} color={C.info} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 15, fontWeight: '700', color: C.ink }}>Check-in saved</Text>
            <Sub style={{ marginTop: 2 }}>
              Your profile is still active in search. You can pause it any time from Profile → Settings.
            </Sub>
            <Button
              label="Manage profile"
              variant="outline"
              size="sm"
              onPress={() => nav.navigate('WebProfile')}
              style={{ marginTop: 12, alignSelf: 'flex-start' }}
            />
          </View>
        </Card>
        )}

        {/* what's next */}
        <Text style={{ fontSize: 16, fontWeight: '800', color: C.ink, marginTop: 24, marginBottom: 12 }}>What's next</Text>

        <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 12 }}>
          <Row icon="users" tint="rgba(255,107,107,0.12)" iconColor={C.primary} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Meet your neighbors</Text>
            <Sub style={{ marginTop: 2 }}>RSVP to community events near you.</Sub>
          </View>
          <Button label="Events" size="sm" variant="outline" onPress={() => nav.navigate('WebEvents')} />
        </Card>

        <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 12 }}>
          <Row icon="message-square" tint="rgba(78,205,196,0.14)" iconColor={C.secondary} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Leave a review</Text>
            <Sub style={{ marginTop: 2 }}>Share what worked so future renters can decide with confidence.</Sub>
          </View>
          <Button label="Review" size="sm" variant="outline" onPress={() => nav.navigate('WebPropertyReviews')} />
        </Card>

        <Card style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 12 }}>
          <Row icon="gift" tint="rgba(255,176,0,0.14)" iconColor={palette.amber} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14, fontWeight: '700', color: C.ink }}>Invite a friend</Text>
            <Sub style={{ marginTop: 2 }}>{INVITE_COPY.entryLine}</Sub>
          </View>
          <Button label="Invite" size="sm" variant="outline" onPress={() => nav.navigate('WebInviteFriends')} />
        </Card>

        <Button label="Done" full onPress={() => nav.navigate('WebExplore')} style={{ marginTop: 16 }} />
      </ScrollView>
    </WebPage>
  );
}

function Row({ icon, tint, iconColor }: { icon: any; tint: string; iconColor: string }) {
  return (
    <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: tint, alignItems: 'center', justifyContent: 'center' }}>
      <Feather name={icon} size={20} color={iconColor} />
    </View>
  );
}
