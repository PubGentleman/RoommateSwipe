import React from 'react';
import { View, Text } from 'react-native';
import { notify, confirmAction } from '../_actions';
import { CompanyShell, Card, Btn, Badge, ProgressBar, H1, H3, H4, Sub, Small, Avatar, C } from './_shell';

const MEMBERS = [
  { name: 'Errol Brown', initials: 'EB', color: C.primary, email: 'errol@brooklynproperties.com', role: 'Owner', roleColor: '#7C3AED', roleBg: '#F0E5FF', groups: '—', placements: '—' },
  { name: 'Sarah Chen', initials: 'SC', color: C.info, email: 'sarah@brooklynproperties.com', role: 'Admin', roleColor: C.info, roleBg: C.infoLight, groups: '6', placements: '2' },
  { name: 'David Martinez', initials: 'DM', color: C.success, email: 'david@brooklynproperties.com', role: 'Agent', roleColor: '#7C3AED', roleBg: '#F0E5FF', groups: '8', placements: '4' },
  { name: 'Jessica Kim', initials: 'JK', color: '#FFB366', email: 'jessica@brooklynproperties.com', role: 'Agent', roleColor: '#7C3AED', roleBg: '#F0E5FF', groups: '7', placements: '3' },
  { name: 'Marcus Brown', initials: 'MB', color: '#E85A5A', email: 'marcus@brooklynproperties.com', role: 'Agent', roleColor: '#7C3AED', roleBg: '#F0E5FF', groups: '5', placements: '2' },
  { name: 'Amanda Lee', initials: 'AL', color: '#6C9AD1', email: 'amanda@brooklynproperties.com', role: 'Agent', roleColor: '#7C3AED', roleBg: '#F0E5FF', groups: '4', placements: '1' },
];

const PENDING = [
  { email: 'thomas.wright@gmail.com', role: 'Agent', when: '2 days ago' },
  { email: 'olivia.martinez@email.com', role: 'Admin', when: '5 days ago' },
];

const PERMS = [
  { role: 'Owner', items: [['Full access', true], ['Billing', true], ['Manage team', true], ['Analytics', true]] },
  { role: 'Admin', items: [['Full access', true], ['Billing', false], ['Manage team', true], ['Analytics', true]] },
  { role: 'Agent', items: [['Build groups', true], ['Billing', false], ['Manage team', false], ['View own stats', true]] },
  { role: 'Viewer', items: [['Build groups', false], ['Billing', false], ['Manage team', false], ['View analytics', true]] },
] as const;

export default function WebCompanyTeamScreen() {
  const onInvite = () => notify('Send a team invite via email');
  const onUpgrade = () => notify('Add more seats to your Pro Plan');
  const onEdit = (name: string) => notify(`Edit role/permissions for ${name}`);
  const onResend = (email: string) => notify(`Invitation re-sent to ${email}`);
  const onCancel = (email: string) => { if (confirmAction(`Cancel invitation to ${email}?`)) notify(`Invite to ${email} cancelled`); };

  return (
    <CompanyShell activeKey="WebCompanyTeam">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 32 }}>
        <H1>Team</H1>
        <Btn label="Invite Member" icon="➕" onPress={onInvite} />
      </View>

      <Card style={{ marginBottom: 32 }}>
        <View style={{ flexDirection: 'row', gap: 24 }}>
          <View style={{ flex: 1 }}>
            <Small>Seats Used</Small>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginVertical: 8 }}>8 of 10</Text>
            <ProgressBar pct={80} />
            <Small style={{ marginTop: 8 }}>2 seats remaining</Small>
          </View>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Small>Current Plan</Small>
              <H3 style={{ marginVertical: 4 }}>Pro Plan</H3>
              <Small>10 seats included</Small>
            </View>
            <Btn label="Upgrade" variant="outline" size="sm" onPress={onUpgrade} />
          </View>
        </View>
      </Card>

      <Card style={{ marginBottom: 32 }}>
        <H3 style={{ marginBottom: 16 }}>Team Members</H3>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2 }}>
          {['Name', 'Email', 'Role', 'Groups', 'Placements', 'Status', 'Actions'].map((h, i) => (
            <Text key={h} style={{ flex: i === 0 || i === 1 ? 2 : 1, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>
              {h.toUpperCase()}
            </Text>
          ))}
        </View>
        {MEMBERS.map((m) => (
          <View key={m.email} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 2, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar initials={m.initials} color={m.color} />
              <Text style={{ fontSize: 14, fontWeight: '500', color: C.ink }}>{m.name}</Text>
            </View>
            <Text style={{ flex: 2, fontSize: 12, color: C.ink3 }}>{m.email}</Text>
            <View style={{ flex: 1 }}><Badge bg={m.roleBg} fg={m.roleColor}>{m.role}</Badge></View>
            <Text style={{ flex: 1, fontSize: 13, color: C.ink2 }}>{m.groups}</Text>
            <Text style={{ flex: 1, fontSize: 13, color: C.ink2 }}>{m.placements}</Text>
            <View style={{ flex: 1 }}><Badge variant="success">Active</Badge></View>
            <View style={{ flex: 1 }}>
              <Btn label="Edit" variant="ghost" size="sm" onPress={() => onEdit(m.name)} />
            </View>
          </View>
        ))}
      </Card>

      <Card style={{ marginBottom: 32 }}>
        <H3 style={{ marginBottom: 16 }}>Pending Invitations</H3>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2 }}>
          {['Email', 'Role', 'Date Sent', 'Actions'].map((h) => (
            <Text key={h} style={{ flex: 1, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>
              {h.toUpperCase()}
            </Text>
          ))}
        </View>
        {PENDING.map((p) => (
          <View key={p.email} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <Text style={{ flex: 1, fontSize: 13, color: C.ink }}>{p.email}</Text>
            <View style={{ flex: 1 }}><Badge bg={p.role === 'Admin' ? C.infoLight : '#F0E5FF'} fg={p.role === 'Admin' ? C.info : '#7C3AED'}>{p.role}</Badge></View>
            <Small style={{ flex: 1 }}>{p.when}</Small>
            <View style={{ flex: 1, flexDirection: 'row', gap: 8 }}>
              <Btn label="Resend" variant="ghost" size="sm" onPress={() => onResend(p.email)} />
              <Btn label="Cancel" variant="ghost" size="sm" onPress={() => onCancel(p.email)} />
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <H3 style={{ marginBottom: 16 }}>Role Permissions</H3>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {PERMS.map((p) => (
            <View key={p.role} style={{ flex: 1, padding: 16, borderWidth: 1, borderColor: C.line, borderRadius: 12 }}>
              <H4 style={{ marginBottom: 12 }}>{p.role}</H4>
              <View style={{ gap: 8 }}>
                {p.items.map(([label, on]) => (
                  <View key={String(label)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={{ color: on ? C.success : '#D0D0D0', fontWeight: '700' }}>{on ? '✓' : '−'}</Text>
                    <Text style={{ fontSize: 12, color: on ? C.ink2 : C.ink4 }}>{String(label)}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </View>
      </Card>
    </CompanyShell>
  );
}
