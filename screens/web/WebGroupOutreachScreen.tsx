import React from 'react';
import { View, Text, Pressable, StyleSheet, TextInput } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { H, R, HostShell, Card } from './host/_shell';
import { notify } from './_actions';

type Group = {
  id: string;
  name: string;
  detail: string;
  contacted?: boolean;
};

const GROUPS: Group[] = [
  { id: 'g1', name: 'Park Slope Crew',             detail: '3 members · 3 BR · $1,200–$1,800' },
  { id: 'g2', name: 'Brooklyn Young Professionals', detail: '2 members · 2 BR · $1,500–$2,000' },
  { id: 'g3', name: 'Prospect Park Roomies',        detail: '2 members · 2 BR · $1,300–$1,700' },
  { id: 'g4', name: '5th Ave Collective',           detail: '3 members · 3 BR · $1,100–$1,500', contacted: true },
];

const PACKAGES = [
  { count: 1, price: '$4.99',  per: '$4.99 each' },
  { count: 3, price: '$9.99',  per: '$3.33 each' },
  { count: 5, price: '$14.99', per: '$3.00 each' },
];

const MAX = 500;

export default function WebGroupOutreachScreen() {
  const navigation = useNavigation<any>();
  const [message, setMessage] = React.useState('');
  const [selected, setSelected] = React.useState<Set<string>>(new Set(['g1', 'g2']));
  const [pkg, setPkg] = React.useState<number>(3);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const available = GROUPS.filter((g) => !g.contacted);
  const allSelected = available.every((g) => selected.has(g.id));

  const toggle = (id: string, contacted?: boolean) => {
    if (contacted) return;
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (allSelected) setSelected(new Set());
    else setSelected(new Set(available.map((g) => g.id)));
  };

  const selectedCount = selected.size;
  const activePkg = PACKAGES.find((p) => p.count === pkg) ?? PACKAGES[1];
  const canSend = selectedCount > 0 && message.trim().length > 0;

  return (
    <HostShell activeKey="WebGroupOutreach" noPadding>
      <View style={s.layout}>
        <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
        <Text style={s.pageTitle}>Group Outreach</Text>
        <Text style={s.pageSubtitle}>Bright 3BR on 5th Ave · Rented</Text>

        {/* Info banner */}
        <View style={s.infoCard}>
          <Text style={s.infoIcon}>⏱</Text>
          <Text style={s.infoText}>
            Outreach unlocks in <Text style={s.infoBold}>42h</Text>. This 48-hour window ensures the listing is genuinely rented.
          </Text>
        </View>

        {/* Composer */}
        <Card style={{ padding: 18, marginBottom: 20 }}>
          <Text style={s.composerTitle}>Your message</Text>
          <Text style={s.composerHint}>One message sent to each group you select below.</Text>
          <TextInput
            value={message}
            onChangeText={(t) => setMessage(t.slice(0, MAX))}
            placeholder="Hi! Your group was interested in my listing — I have a similar property available that might be a great fit..."
            placeholderTextColor={H.ink3}
            multiline
            style={[s.input, { outlineStyle: 'none' } as any]}
          />
          <Text style={s.charCount}>{message.length}/{MAX}</Text>
        </Card>

        {/* Select all */}
        <View style={s.selectRow}>
          <Text style={s.selectLabel}>Select Groups ({available.length} available)</Text>
          <Pressable onPress={toggleAll} style={s.selectAllBtn}>
            <Text style={[s.selectAllText, { color: H.primary }]}>
              {allSelected ? 'Deselect All' : 'Select All'}
            </Text>
          </Pressable>
        </View>

        {GROUPS.map((g) => {
          const isSelected = selected.has(g.id);
          return (
            <Pressable
              key={g.id}
              onPress={() => toggle(g.id, g.contacted)}
              style={[
                s.groupRow,
                isSelected && {
                  borderColor: H.primary,
                  backgroundColor: H.primaryLight ?? 'rgba(255,107,91,0.08)',
                },
                g.contacted && { opacity: 0.5 },
              ]}
            >
              <View
                style={[
                  s.check,
                  isSelected && { borderColor: H.primary, backgroundColor: H.primary },
                ]}
              >
                {isSelected ? <Text style={{ color: '#fff', fontSize: 13, fontWeight: '800' }}>✓</Text> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.groupName}>{g.name}</Text>
                <Text style={s.groupDetail}>{g.detail}</Text>
              </View>
              {g.contacted ? (
                <View style={s.contactedBadge}>
                  <Text style={s.contactedText}>Already contacted</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}

        {/* Package */}
        <Card style={{ padding: 16, marginTop: 16, marginBottom: 16 }}>
          <Text style={s.pkgTitle}>Outreach Package</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {PACKAGES.map((p) => {
              const active = p.count === pkg;
              return (
                <Pressable
                  key={p.count}
                  onPress={() => setPkg(p.count)}
                  style={[
                    s.pkgOption,
                    active && {
                      borderColor: H.primary,
                      backgroundColor: H.primaryLight ?? 'rgba(255,107,91,0.08)',
                    },
                  ]}
                >
                  <Text style={s.pkgGroups}>{p.count}</Text>
                  <Text style={s.pkgLabel}>{p.count === 1 ? 'group' : 'groups'}</Text>
                  <Text style={[s.pkgPrice, { color: H.primary }]}>{p.price}</Text>
                  <Text style={s.pkgPer}>{p.per}</Text>
                </Pressable>
              );
            })}
          </View>
        </Card>

        {/* Send */}
        <Pressable
          disabled={!canSend}
          onPress={() => notify(`Send to ${selectedCount} groups`)}
          style={[
            s.sendBtn,
            { backgroundImage: `linear-gradient(90deg, ${H.primary}, #FF8A7A)` } as any,
            !canSend && { opacity: 0.5 },
          ]}
        >
          <Text style={s.sendText}>
            ✉ Pay {activePkg.price} & Send to {selectedCount} Group{selectedCount === 1 ? '' : 's'}
          </Text>
        </Pressable>
      </View>
    </HostShell>
  );
}

const s = StyleSheet.create({
  layout: { maxWidth: 580, width: '100%', alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 32 },
  back: { color: H.ink2, fontSize: 14, marginBottom: 16 },
  pageTitle: { fontSize: 20, fontWeight: '800', color: H.ink, marginBottom: 4 },
  pageSubtitle: { fontSize: 13, color: H.ink2, marginBottom: 20 },

  infoCard: {
    flexDirection: 'row', alignItems: 'flex-start', gap: 10,
    paddingVertical: 14, paddingHorizontal: 14, borderRadius: R.md,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    marginBottom: 20,
  },
  infoIcon: { fontSize: 16, color: H.ink3, marginTop: 1 },
  infoText: { flex: 1, fontSize: 13, color: H.ink2, lineHeight: 19 },
  infoBold: { fontWeight: '800', color: H.ink },

  composerTitle: { fontSize: 15, fontWeight: '800', color: H.ink, marginBottom: 4 },
  composerHint: { fontSize: 13, color: H.ink2, marginBottom: 12 },
  input: {
    width: '100%', minHeight: 100, padding: 12,
    borderWidth: 1, borderColor: H.line, borderRadius: 12,
    backgroundColor: H.bg2, color: H.ink, fontSize: 14,
    textAlignVertical: 'top',
  },
  charCount: { fontSize: 11, color: H.ink3, textAlign: 'right', marginTop: 4 },

  selectRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },
  selectLabel: { fontSize: 14, fontWeight: '700', color: H.ink },
  selectAllBtn: {
    paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8,
    borderWidth: 1, borderColor: H.line, backgroundColor: H.bg,
  },
  selectAllText: { fontSize: 12, fontWeight: '800' },

  groupRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    paddingVertical: 14, paddingHorizontal: 14, borderRadius: R.md,
    backgroundColor: H.bg, borderWidth: 1, borderColor: H.line,
    marginBottom: 8,
  },
  check: {
    width: 22, height: 22, borderRadius: 6,
    borderWidth: 2, borderColor: H.line,
    alignItems: 'center', justifyContent: 'center',
  },
  groupName: { fontSize: 14, fontWeight: '700', color: H.ink },
  groupDetail: { fontSize: 12, color: H.ink2, marginTop: 2 },
  contactedBadge: {
    paddingVertical: 4, paddingHorizontal: 8, borderRadius: 6,
    backgroundColor: H.bg2,
  },
  contactedText: { fontSize: 11, color: H.ink3, fontWeight: '700' },

  pkgTitle: { fontSize: 14, fontWeight: '800', color: H.ink, marginBottom: 8 },
  pkgOption: {
    flex: 1, paddingVertical: 12, paddingHorizontal: 8, borderRadius: 12,
    borderWidth: 1.5, borderColor: H.line, backgroundColor: H.bg,
    alignItems: 'center',
  },
  pkgGroups: { fontSize: 16, fontWeight: '800', color: H.ink },
  pkgLabel: { fontSize: 11, color: H.ink3 },
  pkgPrice: { fontSize: 14, fontWeight: '800', marginTop: 4 },
  pkgPer: { fontSize: 10, color: H.ink3 },

  sendBtn: {
    width: '100%', paddingVertical: 16, borderRadius: 14,
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: H.primary,
  },
  sendText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
