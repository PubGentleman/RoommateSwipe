/** CTO-66: "Have a friend's invite code?" row (spec 5.5). Shown only within 48h of signup and when no invite is linked. */
import React from 'react';
import { View, Text, Pressable } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { useReferralsOverview } from '../../hooks/useProfileBoost';
import { BOOST_COPY } from '../../constants/boostDraftStrings';
import { Card, BODY, BODY_700, T } from './BoostKit';
import { BOOST_ROUTES, goTo } from './boostNav';

export function LateInviteRow() {
  const navigation = useNavigation<any>();
  const { overview } = useReferralsOverview();
  if (!overview?.available || !overview.canEnterCodeLate) return null;
  return (
    <Pressable testID="profile-late-invite-row" accessibilityRole="button" onPress={() => goTo(navigation, BOOST_ROUTES.inviteCode)} style={{ marginTop: 12 }}>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={[BODY_700, { fontSize: 15, color: T.ink }]}>{BOOST_COPY.lateRowTitle}</Text>
            <Text style={[BODY, { fontSize: 14, color: T.sub, marginTop: 2 }]}>{BOOST_COPY.lateRowSub}</Text>
          </View>
          <Feather name="chevron-right" size={22} color={T.sub} />
        </View>
      </Card>
    </Pressable>
  );
}
