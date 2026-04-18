import React from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import { notify } from '../_actions';
import { CompanyShell, Card, Btn, Badge, H1, H3, H4, Sub, Small, Avatar, Chip, C } from './_shell';

const SPECIALTIES = ['Brownstones', 'Walk-ups', 'Pet-friendly', 'Renovations', 'Long-term leases'];
const NEIGHBORHOODS = ['Williamsburg', 'Park Slope', 'Bed-Stuy', 'Crown Heights', 'Greenpoint', 'Fort Greene', 'Bay Ridge', 'Clinton Hill'];

export default function WebCompanyProfileScreen() {
  const [bio, setBio] = React.useState('Family-owned property group managing 45 units across Brooklyn since 2012. Known for fast tour scheduling, transparent leases, and tenant-first service.');
  return (
    <CompanyShell activeKey="WebCompanyProfile">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Public Profile</H1>
          <Sub style={{ marginTop: 8 }}>How renters see your company on Rhome</Sub>
        </View>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Btn label="View Public Page" variant="outline" icon="↗" onPress={() => notify('Open your public page')} />
          <Btn label="Save Changes" onPress={() => notify('Profile updated')} />
        </View>
      </View>

      <View style={{ flexDirection: 'row', gap: 24 }}>
        <View style={{ flex: 2 }}>
          <Card style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 16 }}>
              <Avatar initials="EB" color={C.primary} size={64} />
              <View style={{ flex: 1 }}>
                <H3>Brooklyn Property Group</H3>
                <Small>Family-owned · since 2012 · 45 units</Small>
                <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
                  <Badge variant="success">✓ Verified</Badge>
                  <Badge variant="primary">PRO</Badge>
                  <Badge variant="info">Top Rated</Badge>
                </View>
              </View>
              <Btn label="Change Logo" variant="ghost" size="sm" onPress={() => notify('Upload a new logo')} />
            </View>

            <H4 style={{ marginBottom: 8 }}>Bio</H4>
            <TextInput
              value={bio}
              onChangeText={setBio}
              multiline
              style={{ minHeight: 96, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink, lineHeight: 20 }}
            />
          </Card>

          <Card style={{ marginBottom: 16 }}>
            <H3 style={{ marginBottom: 12 }}>Specialties</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {SPECIALTIES.map((s) => <Chip key={s} label={s} icon="✓" />)}
              <Pressable onPress={() => notify('Add a specialty')} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: C.line, borderStyle: 'dashed' }}>
                <Text style={{ fontSize: 12, color: C.ink3, fontWeight: '700' }}>+ Add</Text>
              </Pressable>
            </View>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 12 }}>Service Areas</H3>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {NEIGHBORHOODS.map((n) => <Chip key={n} label={n} icon="📍" />)}
            </View>
          </Card>
        </View>

        <View style={{ flex: 1 }}>
          <Card style={{ marginBottom: 16 }}>
            <H3 style={{ marginBottom: 14 }}>Trust & Ratings</H3>
            <Text style={{ fontSize: 32, fontWeight: '800', color: C.ink }}>4.8 <Text style={{ fontSize: 14, color: C.ink3, fontWeight: '500' }}>/ 5.0</Text></Text>
            <Small>124 verified renter reviews</Small>
            <View style={{ marginTop: 14, gap: 10 }}>
              {[
                { l: 'Response time', v: 'Replies in <2h', c: C.successDark },
                { l: 'Avg. lease length', v: '14 months' },
                { l: 'Renewal rate', v: '78%', c: C.successDark },
                { l: 'Disputes', v: '0 last 6 months' },
              ].map((t) => (
                <View key={t.l} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Small>{t.l}</Small>
                  <Text style={{ fontSize: 13, fontWeight: '700', color: t.c || C.ink }}>{t.v}</Text>
                </View>
              ))}
            </View>
          </Card>

          <Card>
            <H3 style={{ marginBottom: 8 }}>Verification</H3>
            <Sub style={{ marginBottom: 12 }}>Companies with full verification rank higher with Pi.</Sub>
            {[
              { l: 'Business license', v: true },
              { l: 'EIN / Tax ID', v: true },
              { l: 'Insurance certificate', v: true },
              { l: 'Identity check', v: false },
            ].map((v) => (
              <View key={v.l} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: v.v ? C.success : C.ink4 }}>{v.v ? '✓' : '○'}</Text>
                <Text style={{ flex: 1, fontSize: 13, color: v.v ? C.ink2 : C.ink3 }}>{v.l}</Text>
                {!v.v ? <Btn label="Add" size="sm" variant="ghost" onPress={() => notify(`Add ${v.l}`)} /> : null}
              </View>
            ))}
          </Card>
        </View>
      </View>
    </CompanyShell>
  );
}
