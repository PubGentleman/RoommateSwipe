import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const PI_PURPLE = '#A78BFA';
const BLUE = '#60A5FA';
const GREEN = '#4ADE80';
const GOLD = '#F59E0B';

type ChipGroupProps = {
  label: string;
  options: string[];
  value: string;
  onChange: (v: string) => void;
};
function ChipGroup({ label, options, value, onChange }: ChipGroupProps) {
  return (
    <View style={{ marginBottom: 18 }}>
      <Text style={s.prefLabel}>{label}</Text>
      <View style={s.chipRow}>
        {options.map((o) => {
          const active = value === o;
          return (
            <Pressable
              key={o}
              onPress={() => onChange(o)}
              style={[
                s.chip,
                active && { borderColor: C.primary, backgroundColor: 'rgba(255,107,107,0.08)' },
              ]}
            >
              <Text style={[s.chipText, active && { color: C.primary }]}>{o}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

function Toggle({ on, onPress }: { on: boolean; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      style={[s.toggle, on && { backgroundColor: 'rgba(255,107,107,0.5)' }]}
    >
      <View
        style={[
          s.toggleKnob,
          { backgroundColor: '#888', left: 2 },
          on && { left: 24, backgroundColor: C.primary },
        ]}
      />
    </Pressable>
  );
}

function PlanRow({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={s.planRow}>
      <Text style={s.planLabel}>{label}</Text>
      <Text style={[s.planValue, accent && { color: C.primary }]}>{value}</Text>
    </View>
  );
}

type GroupItem = {
  status: 'forming' | 'claimed' | 'ready';
  date: string;
  members: string;
  location: string;
};
const GROUP_ITEMS: GroupItem[] = [
  { status: 'forming', date: 'Apr 15, 2:30 PM', members: '3 members max', location: 'Brooklyn' },
  { status: 'claimed', date: 'Apr 8, 11:00 AM', members: '2 members max', location: 'Queens' },
  { status: 'ready', date: 'Mar 28, 9:15 AM', members: '4 members max', location: 'Manhattan' },
];

const STATUS_STYLES: Record<GroupItem['status'], { bg: string; color: string; label: string }> = {
  forming: { bg: 'rgba(251,191,36,0.15)', color: GOLD, label: '⏳ Forming' },
  claimed: { bg: 'rgba(167,139,250,0.15)', color: PI_PURPLE, label: '🏠 Claimed' },
  ready: { bg: 'rgba(74,222,128,0.15)', color: GREEN, label: '✓ Ready' },
};

export default function WebPiAutoMatchSettingsScreen() {
  const navigation = useNavigation<any>();
  const [enabled, setEnabled] = React.useState(true);
  const [roommates, setRoommates] = React.useState('2 Roommates');
  const [bedrooms, setBedrooms] = React.useState('3 Bedrooms');
  const [gender, setGender] = React.useState('Any');

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const upgrade = () => { try { navigation.navigate('WebPlans' as any); } catch { /* no-op */ } };

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 32, paddingTop: 28, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 760 }}
      >
        <Pressable onPress={back} style={s.backLink}>
          <Text style={{ color: C.ink2, fontSize: 14 }}>← Back to Profile</Text>
        </Pressable>

        {/* Hero */}
        <View
          style={[
            s.hero,
            Platform.OS === 'web'
              ? ({ backgroundImage: 'linear-gradient(135deg, #1A1A2E 0%, #16213E 100%)' } as any)
              : null,
          ]}
        >
          <View style={s.heroIcon}>
            <Text style={{ fontSize: 28, color: '#FF6B5B', fontWeight: '800' }}>π</Text>
          </View>
          <Text style={s.heroTitle}>Pi Auto-Match</Text>
          <Text style={s.heroSub}>
            Let Pi automatically find and group you with compatible roommates based on your profile and preferences.
          </Text>
        </View>

        {/* Status indicator */}
        <View style={[s.statusInd, { backgroundColor: 'rgba(96,165,250,0.08)', borderColor: 'rgba(96,165,250,0.3)' }]}>
          <Text style={{ fontSize: 16 }}>🔍</Text>
          <Text style={[s.statusText, { color: BLUE }]}>Pi is searching...</Text>
        </View>

        {/* Enable toggle */}
        <View style={s.card}>
          <View style={s.settingRow}>
            <View style={{ flex: 1, marginRight: 16 }}>
              <Text style={s.settingLabel}>Enable Auto-Match</Text>
              <Text style={s.settingDesc}>
                Pi will scan for compatible roommates and invite you to groups automatically
              </Text>
            </View>
            <Toggle on={enabled} onPress={() => { setEnabled(!enabled); notify(enabled ? 'Auto-Match disabled' : 'Auto-Match enabled'); }} />
          </View>
        </View>

        {/* Matching Preferences */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Text style={[s.cardHeaderIcon, { color: C.primary }]}>⚙</Text>
            <Text style={s.cardHeaderText}>Matching Preferences</Text>
          </View>
          <ChipGroup
            label="Desired Roommates"
            options={['No Preference', '1 Roommate', '2 Roommates', '3 Roommates', '4+ Roommates']}
            value={roommates}
            onChange={setRoommates}
          />
          <ChipGroup
            label="Desired Bedrooms"
            options={['No Preference', 'Studio', '1 Bedroom', '2 Bedrooms', '3 Bedrooms', '4+ Bedrooms']}
            value={bedrooms}
            onChange={setBedrooms}
          />
          <ChipGroup
            label="Household Gender Preference"
            options={['Any', 'Same Gender', 'Male Only', 'Female Only']}
            value={gender}
            onChange={setGender}
          />
        </View>

        {/* Plan card */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Text style={[s.cardHeaderIcon, { color: C.primary }]}>⚡</Text>
            <Text style={s.cardHeaderText}>Your Plan: Free</Text>
          </View>
          <PlanRow label="Max pending groups" value="1" />
          <PlanRow label="Match priority" value="Standard" accent />
          <PlanRow label="Pi messages/day" value="5" />
          <Pressable style={s.upgradeBtn} onPress={upgrade}>
            <Text style={s.upgradeBtnText}>⬆  Upgrade for priority matching</Text>
          </Pressable>
        </View>

        {/* Activity */}
        <View style={s.card}>
          <View style={s.cardHeader}>
            <Text style={[s.cardHeaderIcon, { color: C.primary }]}>📈</Text>
            <Text style={s.cardHeaderText}>Activity</Text>
          </View>
          <View style={s.statsGrid}>
            <View style={s.statItem}>
              <Text style={s.statNumber}>3</Text>
              <Text style={s.statLabel}>Total Groups</Text>
            </View>
            <View style={s.statItem}>
              <Text style={s.statNumber}>1</Text>
              <Text style={s.statLabel}>Pending</Text>
            </View>
            <View style={s.statItem}>
              <Text style={[s.statNumber, { fontSize: 14 }]}>Apr 15, 2:30 PM</Text>
              <Text style={s.statLabel}>Last Match</Text>
            </View>
          </View>
        </View>

        {/* Your Pi Groups */}
        <View style={{ marginBottom: 16 }}>
          <View style={[s.cardHeader, { marginBottom: 12 }]}>
            <Text style={[s.cardHeaderIcon, { color: C.primary }]}>📂</Text>
            <Text style={s.cardHeaderText}>Your Pi Groups</Text>
          </View>
          {GROUP_ITEMS.map((g, idx) => {
            const sty = STATUS_STYLES[g.status];
            return (
              <View key={idx} style={s.groupItem}>
                <View style={s.groupTop}>
                  <View style={[s.statusBadge, { backgroundColor: sty.bg }]}>
                    <Text style={[s.statusBadgeText, { color: sty.color }]}>{sty.label}</Text>
                  </View>
                  <Text style={s.groupDate}>{g.date}</Text>
                </View>
                <View style={s.groupDetailRow}>
                  <Text style={{ fontSize: 14 }}>👥</Text>
                  <Text style={s.groupDetailText}>{g.members}</Text>
                </View>
                <View style={s.groupDetailRow}>
                  <Text style={{ fontSize: 14 }}>📍</Text>
                  <Text style={s.groupDetailText}>{g.location}</Text>
                </View>
              </View>
            );
          })}
        </View>

        {/* Info note */}
        <View style={s.infoNote}>
          <Text style={{ fontSize: 14, color: C.ink3 }}>ℹ</Text>
          <Text style={s.infoNoteText}>
            Pi runs periodically to assemble groups. You will receive a notification when a match is found. Invites expire after 48 hours if not accepted.
          </Text>
        </View>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  backLink: { marginBottom: 20, alignSelf: 'flex-start' },

  hero: {
    backgroundColor: '#1A1A2E', borderRadius: R.xl,
    padding: 28, marginBottom: 16, alignItems: 'center',
  },
  heroIcon: {
    width: 56, height: 56, borderRadius: 28,
    backgroundColor: 'rgba(255,107,91,0.2)',
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  heroTitle: { fontSize: 22, fontWeight: '700', color: '#fff', marginBottom: 8 },
  heroSub: {
    fontSize: 14, color: 'rgba(255,255,255,0.55)', textAlign: 'center',
    maxWidth: 420, lineHeight: 22,
  },

  statusInd: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 12, paddingHorizontal: 16, borderRadius: R.md,
    borderWidth: 1, marginBottom: 16,
  },
  statusText: { fontSize: 14, fontWeight: '700', flex: 1 },

  card: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.lg, padding: 18, marginBottom: 16,
  },
  settingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  settingLabel: { fontSize: 16, fontWeight: '700', color: C.ink, marginBottom: 4 },
  settingDesc: { fontSize: 13, color: C.ink2, lineHeight: 19 },

  toggle: {
    width: 48, height: 26, borderRadius: 13, backgroundColor: C.line,
    position: 'relative',
  },
  toggleKnob: {
    width: 22, height: 22, borderRadius: 11, position: 'absolute', top: 2,
  },

  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 14 },
  cardHeaderIcon: { fontSize: 16 },
  cardHeaderText: { fontSize: 16, fontWeight: '700', color: C.ink },

  prefLabel: { fontSize: 14, fontWeight: '600', color: C.ink2, marginBottom: 8 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8, paddingHorizontal: 14, borderRadius: 10,
    borderWidth: 1, borderColor: C.line, backgroundColor: 'transparent',
  },
  chipText: { fontSize: 13, fontWeight: '600', color: C.ink2 },

  planRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 8,
  },
  planLabel: { fontSize: 14, color: C.ink2 },
  planValue: { fontSize: 14, fontWeight: '700', color: C.ink },
  upgradeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    paddingVertical: 12, backgroundColor: C.primary, borderRadius: R.md, marginTop: 14,
  },
  upgradeBtnText: { fontSize: 14, fontWeight: '700', color: '#fff' },

  statsGrid: { flexDirection: 'row', gap: 12 },
  statItem: { flex: 1, alignItems: 'center' },
  statNumber: { fontSize: 22, fontWeight: '800', color: C.ink },
  statLabel: { fontSize: 12, color: C.ink2, marginTop: 4, textAlign: 'center' },

  groupItem: {
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
    borderRadius: R.md, padding: 14, marginBottom: 8,
  },
  groupTop: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8,
  },
  statusBadge: {
    paddingVertical: 3, paddingHorizontal: 10, borderRadius: 999,
  },
  statusBadgeText: { fontSize: 12, fontWeight: '700' },
  groupDate: { fontSize: 12, color: C.ink3 },
  groupDetailRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  groupDetailText: { fontSize: 13, color: C.ink2 },

  infoNote: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 8,
    paddingVertical: 4, marginTop: 8, marginBottom: 24,
  },
  infoNoteText: { fontSize: 13, color: C.ink2, lineHeight: 19, flex: 1 },
});
