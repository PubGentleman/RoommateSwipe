import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const RED = '#EF4444';
const GREEN = '#4ADE80';

type Member = {
  initial: string;
  name: string;
  role: string;
  piSummary: string;
  isAdmin?: boolean;
  gradient: [string, string];
};

const MEMBERS: Member[] = [
  {
    initial: 'A', name: 'Alex Rivera', role: 'Software Engineer · 26',
    piSummary: '\u201CEarly riser, budget anchor of the group\u201D',
    isAdmin: true, gradient: ['#667EEA', '#764BA2'],
  },
  {
    initial: 'J', name: 'Jordan Kim', role: 'Graduate Student · 24',
    piSummary: '\u201CQuiet presence, perfect study partner\u201D',
    gradient: ['#F59E0B', '#EF4444'],
  },
];

type Liker = { initial: string; name: string; detail: string; gradient: [string, string] };

const LIKERS: Liker[] = [
  { initial: 'S', name: 'Sam Chen', detail: '28 · Product Designer', gradient: ['#EC4899', '#A855F7'] },
  { initial: 'T', name: 'Taylor Ortiz', detail: '23 · Nurse', gradient: ['#4ADE80', '#3B82F6'] },
];

function GradientCircle({ initial, gradient, size = 44 }: { initial: string; gradient: [string, string]; size?: number }) {
  return (
    <View
      style={[
        { width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: gradient[0] },
        Platform.OS === 'web'
          ? ({ backgroundImage: `linear-gradient(135deg, ${gradient[0]}, ${gradient[1]})` } as any)
          : null,
      ]}
    >
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.42 }}>{initial}</Text>
    </View>
  );
}

function Toggle({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Pressable
      onPress={() => onChange(!value)}
      style={[s.toggle, { backgroundColor: value ? 'rgba(255,107,91,0.5)' : C.line }]}
    >
      <View style={[s.knob, { backgroundColor: value ? '#FF6B5B' : '#888', left: value ? 22 : 2 }]} />
    </Pressable>
  );
}

export default function WebGroupInfoScreen() {
  const navigation = useNavigation<any>();
  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const [discoverable, setDiscoverable] = React.useState(true);
  const [muted, setMuted] = React.useState(false);
  const [likers, setLikers] = React.useState(LIKERS);

  const onCopy = () => {
    if (Platform.OS === 'web') {
      try { navigator.clipboard.writeText('rhome.app/join/PSC-7X4K'); } catch { /* no-op */ }
    }
    notify('Invite link copied');
  };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 760 }}
      >
        <Pressable onPress={back} style={s.back}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back to Groups</Text>
        </Pressable>

        {/* Group Header */}
        <View style={s.card}>
          <Text style={s.groupTitle}>Park Slope Crew</Text>
          <Text style={s.groupSubtitle}>Looking for a 3BR near Prospect Park. Pet-friendly preferred!</Text>
          <View style={s.metaRow}>
            <View style={s.meta}><Text style={s.metaText}>👥 2/3 members</Text></View>
            <View style={s.meta}><Text style={s.metaText}>📍 Brooklyn, NY</Text></View>
            <View style={s.meta}><Text style={s.metaText}>💰 $1,200–$1,800/mo</Text></View>
            <View style={s.meta}><Text style={s.metaText}>🛏 3 Bedrooms</Text></View>
          </View>
        </View>

        {/* Health */}
        <View style={[s.card, { padding: 16, marginBottom: 16 }]}>
          <View style={s.healthHeader}>
            <Text style={{ fontSize: 14 }}>💚</Text>
            <Text style={s.healthTitle}>Group Health: 78%</Text>
          </View>
          <View style={s.healthBarWrap}>
            <View style={[s.healthBar, { width: '78%', backgroundColor: GREEN }]} />
          </View>
          <Text style={s.healthLabel}>Good — filling the last spot will boost your score</Text>
        </View>

        {/* Linked Listing */}
        <Text style={s.sectionLabel}>LINKED LISTING</Text>
        <View style={s.linkedListing}>
          <View
            style={[
              s.listingThumb,
              Platform.OS === 'web'
                ? ({ backgroundImage: `linear-gradient(135deg, #4ECDC4, #5B7FFF)` } as any)
                : null,
            ]}
          />
          <View style={{ flex: 1 }}>
            <Text style={s.listingTitle}>Bright 3BR on 5th Ave</Text>
            <Text style={s.listingAddr}>Park Slope, Brooklyn</Text>
            <Text style={[s.listingPrice, { color: C.primary }]}>$4,200/mo · 3 BR</Text>
          </View>
        </View>

        {/* Members */}
        <View style={s.sectionHeader}>
          <Text style={s.sectionLabel}>MEMBERS (2/3)</Text>
          <Pressable style={[s.sectionAction, { backgroundColor: C.primary }]} onPress={() => notify('Invite sent')}>
            <Text style={s.sectionActionText}>👤+ Invite</Text>
          </Pressable>
        </View>
        {MEMBERS.map((m) => (
          <View key={m.name} style={s.memberCard}>
            <GradientCircle initial={m.initial} gradient={m.gradient} />
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={s.memberName}>{m.name}</Text>
                {m.isAdmin ? (
                  <View style={[s.adminBadge, { backgroundColor: 'rgba(255,107,107,0.10)' }]}>
                    <Text style={[s.adminBadgeText, { color: C.primary }]}>Admin</Text>
                  </View>
                ) : null}
              </View>
              <Text style={s.memberRole}>{m.role}</Text>
              <Text style={s.memberPi}>{m.piSummary}</Text>
            </View>
            {!m.isAdmin ? (
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Pressable style={s.memberActionBtn} onPress={() => notify(`Promoted ${m.name}`)}>
                  <Text style={{ fontSize: 14, color: C.ink2 }}>⬆</Text>
                </Pressable>
                <Pressable style={s.memberActionBtn} onPress={() => notify(`Removed ${m.name}`)}>
                  <Text style={{ fontSize: 14, color: C.ink2 }}>✕</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        ))}

        {/* Likers */}
        <View style={[s.sectionHeader, { marginTop: 20 }]}>
          <Text style={s.sectionLabel}>PEOPLE INTERESTED ({likers.length})</Text>
        </View>
        {likers.map((l) => (
          <View key={l.name} style={s.likerCard}>
            <GradientCircle initial={l.initial} gradient={l.gradient} size={40} />
            <View style={{ flex: 1 }}>
              <Text style={s.likerName}>{l.name}</Text>
              <Text style={s.likerDetail}>{l.detail}</Text>
            </View>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable
                style={[s.likeBackBtn, { backgroundColor: C.primary }]}
                onPress={() => { notify(`Liked ${l.name} back`); setLikers((cur) => cur.filter((x) => x.name !== l.name)); }}
              >
                <Text style={s.likeBackText}>Like Back</Text>
              </Pressable>
              <Pressable
                style={s.dismissBtn}
                onPress={() => { notify('Dismissed'); setLikers((cur) => cur.filter((x) => x.name !== l.name)); }}
              >
                <Text style={s.dismissText}>Dismiss</Text>
              </Pressable>
            </View>
          </View>
        ))}

        {/* Invite Link */}
        <View style={[s.card, { padding: 14, marginTop: 16, marginBottom: 16 }]}>
          <Text style={s.inviteLabel}>Invite Link</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <TextInput
              value="rhome.app/join/PSC-7X4K"
              editable={false}
              style={s.inviteCode}
            />
            <Pressable style={[s.copyBtn, { backgroundColor: C.primary }]} onPress={onCopy}>
              <Text style={s.copyBtnText}>Copy</Text>
            </Pressable>
          </View>
        </View>

        {/* Settings */}
        <Text style={s.sectionLabel}>SETTINGS</Text>
        <View style={s.settingRow}>
          <View style={[s.settingIcon, { backgroundColor: 'rgba(255,107,107,0.10)' }]}>
            <Text style={{ fontSize: 15, color: C.primary }}>🔎</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.settingLabel}>Discoverable</Text>
            <Text style={s.settingDesc}>Let others find and request to join your group</Text>
          </View>
          <Toggle value={discoverable} onChange={setDiscoverable} />
        </View>
        <View style={s.settingRow}>
          <View style={[s.settingIcon, { backgroundColor: 'rgba(255,107,107,0.10)' }]}>
            <Text style={{ fontSize: 15, color: C.primary }}>🔕</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.settingLabel}>Mute Notifications</Text>
            <Text style={s.settingDesc}>Silence group chat notifications</Text>
          </View>
          <Toggle value={muted} onChange={setMuted} />
        </View>

        <Pressable
          style={[s.dangerBtn, { borderColor: RED }]}
          onPress={() => notify('Leave group requested')}
        >
          <Text style={{ color: RED, fontSize: 14, fontWeight: '600' }}>Leave Group</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  back: { marginBottom: 16, alignSelf: 'flex-start' },

  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 20, marginBottom: 20,
  },

  groupTitle: { fontSize: 22, fontWeight: '800', color: C.ink, marginBottom: 4 },
  groupSubtitle: { fontSize: 14, color: C.ink2, lineHeight: 21, marginBottom: 12 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 16 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { fontSize: 13, color: C.ink2 },

  healthHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 },
  healthTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  healthBarWrap: { height: 8, borderRadius: 4, backgroundColor: C.bg2, overflow: 'hidden' },
  healthBar: { height: '100%', borderRadius: 4 },
  healthLabel: { fontSize: 12, color: C.ink3, marginTop: 6 },

  sectionLabel: { fontSize: 12, fontWeight: '800', letterSpacing: 0.5, color: C.ink3, marginBottom: 12 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  sectionAction: {
    flexDirection: 'row', alignItems: 'center', gap: 4,
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: R.sm,
  },
  sectionActionText: { color: '#fff', fontSize: 13, fontWeight: '800' },

  linkedListing: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderWidth: 1.5, borderColor: C.primary,
    borderRadius: R.md, padding: 12, marginBottom: 16,
  },
  listingThumb: { width: 52, height: 52, borderRadius: 10, backgroundColor: '#4ECDC4' },
  listingTitle: { fontSize: 14, fontWeight: '800', color: C.ink },
  listingAddr: { fontSize: 12, color: C.ink2, marginTop: 2 },
  listingPrice: { fontSize: 12, fontWeight: '800', marginTop: 3 },

  memberCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, padding: 14, marginBottom: 8,
  },
  memberName: { fontSize: 15, fontWeight: '700', color: C.ink },
  memberRole: { fontSize: 12, color: C.ink3, marginTop: 2 },
  memberPi: { fontSize: 12, color: C.ink2, marginTop: 4, fontStyle: 'italic' },
  memberActionBtn: {
    width: 32, height: 32, borderRadius: 16, backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center',
  },
  adminBadge: { paddingVertical: 2, paddingHorizontal: 8, borderRadius: 999 },
  adminBadgeText: { fontSize: 10, fontWeight: '800' },

  likerCard: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, padding: 12, marginBottom: 8,
  },
  likerName: { fontSize: 14, fontWeight: '700', color: C.ink },
  likerDetail: { fontSize: 12, color: C.ink2 },
  likeBackBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: R.sm },
  likeBackText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  dismissBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: R.sm, backgroundColor: C.bg2 },
  dismissText: { color: C.ink2, fontSize: 12 },

  inviteLabel: { fontSize: 13, color: C.ink2, marginBottom: 8 },
  inviteCode: {
    flex: 1, paddingVertical: 10, paddingHorizontal: 14, borderRadius: R.sm,
    backgroundColor: C.bg2, fontSize: 14, color: C.ink,
    borderWidth: 1, borderColor: C.line,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none', fontFamily: 'monospace' } as any) : null),
  },
  copyBtn: { paddingVertical: 10, paddingHorizontal: 16, borderRadius: R.sm, alignItems: 'center', justifyContent: 'center' },
  copyBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },

  settingRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, padding: 14, marginBottom: 8,
  },
  settingIcon: {
    width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center',
  },
  settingLabel: { fontSize: 14, fontWeight: '700', color: C.ink },
  settingDesc: { fontSize: 12, color: C.ink2, marginTop: 2 },

  toggle: { width: 44, height: 24, borderRadius: 12, justifyContent: 'center' },
  knob: { width: 20, height: 20, borderRadius: 10, position: 'absolute', top: 2 },

  dangerBtn: {
    paddingVertical: 14, alignItems: 'center', borderWidth: 1, borderRadius: R.md,
    marginTop: 24, backgroundColor: 'transparent',
  },
});
