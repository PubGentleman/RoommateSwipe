import React from 'react';
import { View, Text, Pressable, TextInput, Modal } from 'react-native';
import { notify, confirmAction } from '../_actions';
import { CompanyShell, Card, Btn, Badge, ProgressBar, H1, H3, H4, Sub, Small, Avatar, C } from './_shell';

const OWNER = { name: 'Errol Brown', initials: 'EB', color: C.primary, email: 'errol@brooklynproperties.com', joined: 'Founded Mar 2022' };

const STAFF = [
  { name: 'Sarah Chen', initials: 'SC', color: C.info, email: 'sarah@brooklynproperties.com', role: 'Admin', joined: 'Joined Jun 2023' },
  { name: 'Tony Reyes', initials: 'TR', color: '#6C9AD1', email: 'tony@brooklynproperties.com', role: 'Member', joined: 'Joined Aug 2024' },
];

const AGENTS = [
  { name: 'David Martinez', initials: 'DM', color: C.success, email: 'david@brooklynproperties.com', groups: 8, placements: 4, commission: '$2,400', rating: 5 },
  { name: 'Jessica Kim', initials: 'JK', color: '#FFB366', email: 'jessica@brooklynproperties.com', groups: 7, placements: 3, commission: '$1,800', rating: 4 },
  { name: 'Marcus Brown', initials: 'MB', color: '#E85A5A', email: 'marcus@brooklynproperties.com', groups: 5, placements: 2, commission: '$1,200', rating: 3 },
  { name: 'Amanda Lee', initials: 'AL', color: '#6C9AD1', email: 'amanda@brooklynproperties.com', groups: 4, placements: 1, commission: '$600', rating: 4 },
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

function Stars({ n }: { n: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((i) => <Text key={i} style={{ fontSize: 12, opacity: i <= n ? 1 : 0.25 }}>⭐</Text>)}
    </View>
  );
}

function PersonRow({ p, right, onEdit }: { p: { name: string; initials: string; color: string; email: string; sub?: string }; right?: React.ReactNode; onEdit?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.lineLight }}>
      <Avatar initials={p.initials} color={p.color} />
      <View style={{ flex: 1 }}>
        <H4>{p.name}</H4>
        <Small>{p.email}{p.sub ? ` · ${p.sub}` : ''}</Small>
      </View>
      {right}
      {onEdit ? <Btn label="Edit" size="sm" variant="ghost" onPress={onEdit} /> : null}
    </View>
  );
}

export default function WebCompanyTeamScreen() {
  const [showInvite, setShowInvite] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState('');
  const [inviteRole, setInviteRole] = React.useState<'Agent' | 'Admin' | 'Member' | 'Viewer'>('Agent');

  const sendInvite = () => {
    if (!inviteEmail.includes('@')) { notify('Enter a valid email'); return; }
    notify(`Invitation sent to ${inviteEmail}`);
    setShowInvite(false);
    setInviteEmail('');
  };
  const onResend = (email: string) => notify(`Invitation re-sent to ${email}`);
  const onCancel = (email: string) => { if (confirmAction(`Cancel invitation to ${email}?`)) notify(`Invite to ${email} cancelled`); };
  const onEditMember = (n: string) => notify(`Edit ${n}`);

  return (
    <CompanyShell activeKey="WebCompanyTeam">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <View>
          <H1>Team</H1>
          <Sub style={{ marginTop: 8 }}>Manage owners, staff, and agents in your company</Sub>
        </View>
        <Btn label="Invite Member" icon="➕" onPress={() => setShowInvite(true)} />
      </View>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', gap: 32 }}>
          <View style={{ flex: 1 }}>
            <Small>Seats Used</Small>
            <Text style={{ fontSize: 22, fontWeight: '800', color: C.ink, marginVertical: 8 }}>8 of 10</Text>
            <ProgressBar pct={80} color={C.success} />
            <Small style={{ marginTop: 8 }}>2 seats remaining</Small>
          </View>
          <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View>
              <Small>Current Plan</Small>
              <H3 style={{ marginVertical: 4 }}>Pro Plan · $299/mo</H3>
              <Small>10 seats included</Small>
            </View>
            <Btn label="Upgrade" variant="outline" size="sm" onPress={() => notify('Add more seats to your Pro Plan')} />
          </View>
        </View>
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <H3>Owner</H3>
          <Badge variant="primary">FOUNDER</Badge>
        </View>
        <PersonRow p={{ ...OWNER, sub: OWNER.joined }} right={<Badge bg={C.purpleLight} fg={C.purpleDark}>Owner</Badge>} onEdit={() => onEditMember(OWNER.name)} />
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <H3 style={{ marginBottom: 4 }}>Staff</H3>
        <Sub style={{ marginBottom: 8 }}>Admins and members supporting day-to-day operations</Sub>
        {STAFF.map((m) => (
          <PersonRow
            key={m.email}
            p={{ ...m, sub: m.joined }}
            right={<Badge bg={m.role === 'Admin' ? C.infoLight : C.bg2} fg={m.role === 'Admin' ? C.info : C.ink2}>{m.role}</Badge>}
            onEdit={() => onEditMember(m.name)}
          />
        ))}
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
          <H3>Agents</H3>
          <Small>{AGENTS.length} licensed agents</Small>
        </View>
        <View style={{ flexDirection: 'row', paddingVertical: 12, paddingHorizontal: 8, backgroundColor: C.bg2, borderRadius: 8, marginTop: 8 }}>
          {[
            { l: 'AGENT', f: 2.4 },
            { l: 'GROUPS', f: 1 },
            { l: 'PLACEMENTS', f: 1 },
            { l: 'COMMISSION', f: 1 },
            { l: 'RATING', f: 1 },
            { l: '', f: 0.8 },
          ].map((h, i) => (
            <Text key={i} style={{ flex: h.f, fontSize: 11, fontWeight: '700', color: C.ink3, letterSpacing: 0.6 }}>{h.l}</Text>
          ))}
        </View>
        {AGENTS.map((a) => (
          <View key={a.email} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 2.4, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar initials={a.initials} color={a.color} />
              <View>
                <H4>{a.name}</H4>
                <Small>{a.email}</Small>
              </View>
            </View>
            <Text style={{ flex: 1, fontSize: 14, color: C.ink2 }}>{a.groups}</Text>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.ink }}>{a.placements}</Text>
            <Text style={{ flex: 1, fontSize: 14, fontWeight: '700', color: C.successDark }}>{a.commission}</Text>
            <View style={{ flex: 1 }}><Stars n={a.rating} /></View>
            <View style={{ flex: 0.8 }}><Btn label="Edit" size="sm" variant="ghost" onPress={() => onEditMember(a.name)} /></View>
          </View>
        ))}
      </Card>

      <Card style={{ marginBottom: 24 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <H3>Pending Invitations</H3>
          <Badge variant="warning">{PENDING.length} pending</Badge>
        </View>
        {PENDING.map((p) => (
          <View key={p.email} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 12, borderTopWidth: 1, borderTopColor: C.lineLight }}>
            <View style={{ flex: 2 }}>
              <H4>{p.email}</H4>
              <Small>Invited {p.when}</Small>
            </View>
            <View style={{ flex: 1 }}><Badge bg={p.role === 'Admin' ? C.infoLight : C.purpleLight} fg={p.role === 'Admin' ? C.info : C.purpleDark}>{p.role}</Badge></View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Btn label="Resend" variant="outline" size="sm" onPress={() => onResend(p.email)} />
              <Btn label="Cancel" variant="ghost" size="sm" onPress={() => onCancel(p.email)} />
            </View>
          </View>
        ))}
      </Card>

      <Card>
        <H3 style={{ marginBottom: 14 }}>Role Permissions</H3>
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

      <Modal visible={showInvite} transparent animationType="fade" onRequestClose={() => setShowInvite(false)}>
        <Pressable onPress={() => setShowInvite(false)} style={{ flex: 1, backgroundColor: 'rgba(15,23,42,0.5)', alignItems: 'center', justifyContent: 'center' }}>
          <Pressable onPress={(e) => e.stopPropagation()} style={{ width: 460, maxWidth: '92%' as any, backgroundColor: C.bg, borderRadius: 16, padding: 24 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <H3>Invite Team Member</H3>
              <Pressable onPress={() => setShowInvite(false)}><Text style={{ fontSize: 18, color: C.ink3 }}>×</Text></Pressable>
            </View>
            <Sub style={{ marginBottom: 16 }}>We'll email an invitation link with onboarding steps.</Sub>
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Email</Text>
            <TextInput
              value={inviteEmail}
              onChangeText={setInviteEmail}
              placeholder="teammate@example.com"
              autoCapitalize="none"
              style={{ height: 40, paddingHorizontal: 12, borderRadius: 10, borderWidth: 1, borderColor: C.line, fontSize: 14, color: C.ink, marginBottom: 16 }}
            />
            <Text style={{ fontSize: 12, fontWeight: '700', color: C.ink2, marginBottom: 6 }}>Role</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginBottom: 20 }}>
              {(['Agent', 'Admin', 'Member', 'Viewer'] as const).map((r) => {
                const isActive = inviteRole === r;
                return (
                  <Pressable key={r} onPress={() => setInviteRole(r)} style={{
                    flex: 1, paddingVertical: 10, borderRadius: 8, borderWidth: 1,
                    borderColor: isActive ? C.primary : C.line, backgroundColor: isActive ? C.primaryLight : C.bg, alignItems: 'center',
                  }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: isActive ? C.primaryDark : C.ink2 }}>{r}</Text>
                  </Pressable>
                );
              })}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'flex-end' }}>
              <Btn label="Cancel" variant="ghost" onPress={() => setShowInvite(false)} />
              <Btn label="Send Invite" onPress={sendInvite} />
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </CompanyShell>
  );
}
