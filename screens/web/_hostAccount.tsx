import React from 'react';
import { View, ScrollView } from 'react-native';
import { useAuth } from '../../contexts/AuthContext';
import { C, Avatar, Badge, Card, H2, Sub, WebPage } from './_shell';
import { ProfileMenu } from './_profileMenu';
import { ownNameParts } from '../../utils/displayName';
import { nameWithAge, ownAgeOf } from '../../utils/ageDisplay';

/** Profile page for a host account: who you are, then the role's menu (listing tools, insights, account, sign out). */
import { palette } from '../../constants/tokens';
export function WebHostAccountPage() {
  const { user } = useAuth();
  const email = user?.email || '';
  const own = ownNameParts(user);
  const name = [own.first, own.last].filter(Boolean).join(' ') || 'Host';
  const initials = (name.split(/\s+/).map((w: string) => w[0]).join('').slice(0, 2) || '?').toUpperCase();
  return (
    <WebPage>
      <ScrollView style={{ flex: 1, backgroundColor: C.bg2 }} contentContainerStyle={{ padding: 32 }}>
        <View style={{ gap: 24, maxWidth: 760 }} testID="host-account">
          <Card>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
              <Avatar initials={initials} size={72} gradient={[palette.coral, '#FF8787']} />
              <View style={{ flex: 1, gap: 4 }}>
                <H2>{nameWithAge(name, ownAgeOf(user as any))}</H2>
                {email ? <Sub>{email}</Sub> : null}
                <Badge variant="neutral">Host account</Badge>
              </View>
            </View>
          </Card>
          <ProfileMenu />
        </View>
      </ScrollView>
    </WebPage>
  );
}
