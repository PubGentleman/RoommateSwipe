import React from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';

const PINK = '#EC4899';

type InviteType = 'email' | 'phone';
type Invite = { id: string; value: string; type: InviteType; couple?: boolean };

export default function WebNewGroupScreen() {
  const navigation = useNavigation<any>();

  const [name, setName] = React.useState('Park Slope Crew');
  const [description, setDescription] = React.useState('');
  const [inviteType, setInviteType] = React.useState<InviteType>('email');
  const [inviteInput, setInviteInput] = React.useState('');
  const [couple, setCouple] = React.useState(false);
  const [invites, setInvites] = React.useState<Invite[]>([
    { id: '1', value: 'sam@email.com', type: 'email' },
    { id: '2', value: 'morgan@email.com', type: 'email', couple: true },
  ]);

  const NAME_MAX = 60;
  const DESC_MAX = 200;

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };
  const onCreate = () => {
    if (!name.trim()) { notify('Please enter a group name'); return; }
    notify(`Created “${name.trim()}”`);
    back();
  };
  const onAddInvite = () => {
    const v = inviteInput.trim();
    if (!v) return;
    setInvites((cur) => [...cur, { id: String(Date.now()), value: v, type: inviteType, couple }]);
    setInviteInput('');
    setCouple(false);
  };
  const onRemoveInvite = (id: string) =>
    setInvites((cur) => cur.filter((i) => i.id !== id));

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 580 }}
      >
        {/* Header */}
        <View style={s.header}>
          <Pressable onPress={back}><Text style={s.back}>← Back</Text></Pressable>
          <Text style={s.pageTitle}>New Group</Text>
          <Pressable style={[s.headerCreate, { backgroundColor: C.primary }]} onPress={onCreate}>
            <Text style={s.headerCreateText}>Create</Text>
          </Pressable>
        </View>

        {/* Hero */}
        <View style={{ alignItems: 'center', paddingHorizontal: 16, paddingBottom: 28, paddingTop: 8 }}>
          <View style={[s.heroIcon, { backgroundColor: 'rgba(255,107,107,0.10)', borderColor: 'rgba(255,107,91,0.2)' }]}>
            <Text style={{ fontSize: 28, color: C.primary }}>👥</Text>
          </View>
          <Text style={s.heroTitle}>Start your search together</Text>
          <Text style={s.heroSubtitle}>Create a group to find roommates and browse listings as a team</Text>
        </View>

        {/* Match banner */}
        <View style={[s.matchBanner, { backgroundColor: 'rgba(255,107,107,0.10)', borderColor: 'rgba(255,107,91,0.15)' }]}>
          <View style={[s.matchAvatar, { backgroundColor: 'rgba(255,107,91,0.15)' }]}>
            <Text style={{ fontSize: 16, color: C.primary }}>👤</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={s.matchTitle}>Starting with Jordan Kim</Text>
            <Text style={s.matchSub}>They&rsquo;ll be added as the first member</Text>
          </View>
          <Text style={{ color: C.primary, fontSize: 18 }}>✓</Text>
        </View>

        {/* Group name */}
        <View style={s.field}>
          <View style={s.labelRow}>
            <View style={s.labelIcon}><Text style={{ fontSize: 12, color: C.ink3 }}>✏</Text></View>
            <Text style={s.fieldLabel}>GROUP NAME</Text>
            <Text style={[s.required, { color: C.primary }]}>Required</Text>
          </View>
          <TextInput
            value={name}
            onChangeText={(t) => setName(t.slice(0, NAME_MAX))}
            placeholder="e.g. Looking for 2BR Downtown"
            placeholderTextColor={C.ink4}
            style={s.input}
          />
          <Text style={s.charCount}>{name.length}/{NAME_MAX}</Text>
        </View>

        {/* Description */}
        <View style={s.field}>
          <View style={s.labelRow}>
            <View style={s.labelIcon}><Text style={{ fontSize: 12, color: C.ink3 }}>≡</Text></View>
            <Text style={s.fieldLabel}>DESCRIPTION</Text>
            <Text style={s.optional}>Optional</Text>
          </View>
          <TextInput
            value={description}
            onChangeText={(t) => setDescription(t.slice(0, DESC_MAX))}
            placeholder="What is this group looking for?"
            placeholderTextColor={C.ink4}
            multiline
            style={[s.input, { minHeight: 72 }]}
          />
          <Text style={s.charCount}>{description.length}/{DESC_MAX}</Text>
        </View>

        <View style={s.divider} />

        {/* Invite section */}
        <View style={s.sectionHeader}>
          <Text style={[s.sectionIcon, { color: C.ink2 }]}>✉</Text>
          <Text style={s.sectionTitle}>Invite Your Crew</Text>
          <Text style={s.optional}>Optional</Text>
        </View>
        <Text style={s.sectionHint}>Add friends by email or phone number</Text>

        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
          {(['email', 'phone'] as const).map((t) => {
            const active = inviteType === t;
            return (
              <Pressable
                key={t}
                onPress={() => setInviteType(t)}
                style={[
                  s.inviteTypeBtn,
                  { backgroundColor: C.bg2, borderColor: 'transparent' },
                  active && { backgroundColor: 'rgba(255,107,107,0.10)', borderColor: C.primary },
                ]}
              >
                <Text style={[
                  s.inviteTypeText,
                  active && { color: C.primary },
                ]}>{t === 'email' ? '✉ Email' : '📱 Phone'}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={s.inviteInputRow}>
          <TextInput
            value={inviteInput}
            onChangeText={setInviteInput}
            placeholder={inviteType === 'email' ? 'friend@email.com' : '+1 (555) 123-4567'}
            placeholderTextColor={C.ink4}
            keyboardType={inviteType === 'email' ? 'email-address' : 'phone-pad'}
            style={s.inviteInput}
            onSubmitEditing={onAddInvite}
          />
          <Pressable style={[s.addInviteBtn, { backgroundColor: 'rgba(255,107,107,0.10)' }]} onPress={onAddInvite}>
            <Text style={{ fontSize: 18, color: C.primary, fontWeight: '700' }}>+</Text>
          </Pressable>
        </View>

        <Pressable
          onPress={() => setCouple((v) => !v)}
          style={[s.coupleRow, couple && { borderColor: PINK, backgroundColor: 'rgba(236,72,153,0.05)' }]}
        >
          <Text style={{ fontSize: 13 }}>💗</Text>
          <Text style={[s.coupleText, couple && { color: PINK, fontWeight: '700' }]}>
            Joining as a couple?
          </Text>
        </Pressable>

        <View style={{ gap: 6, marginBottom: 14, marginTop: 4 }}>
          {invites.map((i) => (
            <View key={i.id} style={s.inviteItem}>
              <Text style={[s.inviteItemIcon, { color: C.ink3 }]}>
                {i.type === 'email' ? '✉' : '📱'}
              </Text>
              <Text style={s.inviteItemText}>{i.value}</Text>
              {i.couple ? (
                <View style={[s.coupleBadge, { backgroundColor: 'rgba(236,72,153,0.10)' }]}>
                  <Text style={[s.coupleBadgeText, { color: PINK }]}>💗 Couple</Text>
                </View>
              ) : null}
              <Pressable onPress={() => onRemoveInvite(i.id)}>
                <Text style={[s.inviteRemove, { color: C.ink3 }]}>×</Text>
              </Pressable>
            </View>
          ))}
        </View>

        <View style={s.divider} />

        {/* Link a property */}
        <View style={s.sectionHeader}>
          <Text style={[s.sectionIcon, { color: C.ink2 }]}>🏠</Text>
          <Text style={s.sectionTitle}>Link a Property</Text>
          <Text style={s.optional}>Optional</Text>
        </View>
        <Text style={s.sectionHint}>Pin a listing to the group so everyone can see the property details</Text>

        <Pressable style={s.searchTrigger} onPress={() => notify('Search opens listings picker')}>
          <View style={s.searchIconWrap}>
            <Text style={{ fontSize: 16, color: C.ink2 }}>🔎</Text>
          </View>
          <Text style={s.searchText}>Search for a listing to link...</Text>
          <Text style={{ color: C.ink3, fontSize: 18 }}>›</Text>
        </Pressable>

        <View style={s.memberCap}>
          <View style={s.memberCapIcon}>
            <Text style={{ fontSize: 14, color: C.ink2 }}>👥</Text>
          </View>
          <View>
            <Text style={s.memberCapLabel}>Up to 4 members</Text>
            <Text style={s.memberCapSub}>Link a listing to adjust the limit</Text>
          </View>
        </View>

        <Pressable
          onPress={onCreate}
          style={[
            s.createBtn,
            Platform.OS === 'web'
              ? ({ backgroundImage: `linear-gradient(90deg, ${C.primary}, #FF8A7A)` } as any)
              : { backgroundColor: C.primary },
          ]}
        >
          <Text style={s.createBtnText}>+ Create Group</Text>
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    marginBottom: 24,
  },
  back: { color: C.ink2, fontSize: 14 },
  pageTitle: { fontSize: 17, fontWeight: '800', color: C.ink },
  headerCreate: { paddingVertical: 8, paddingHorizontal: 16, borderRadius: R.sm },
  headerCreateText: { color: '#fff', fontSize: 14, fontWeight: '700' },

  heroIcon: {
    width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center',
    marginBottom: 14, borderWidth: 1,
  },
  heroTitle: { fontSize: 20, fontWeight: '800', color: C.ink, marginBottom: 6, textAlign: 'center' },
  heroSubtitle: { fontSize: 14, color: C.ink2, lineHeight: 21, textAlign: 'center' },

  matchBanner: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderRadius: R.md, borderWidth: 1, marginBottom: 20,
  },
  matchAvatar: {
    width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center',
  },
  matchTitle: { fontSize: 14, fontWeight: '700', color: C.ink },
  matchSub: { fontSize: 12, color: C.ink2, marginTop: 1 },

  field: {
    padding: 16, borderRadius: R.lg, borderWidth: 1, borderColor: C.line,
    backgroundColor: '#fff', marginBottom: 14,
  },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 10 },
  labelIcon: {
    width: 20, height: 20, borderRadius: 6, backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center',
  },
  fieldLabel: { fontSize: 11, fontWeight: '800', letterSpacing: 0.8, color: C.ink3, flex: 1 },
  required: { fontSize: 10, fontWeight: '700' },
  optional: { fontSize: 10, fontWeight: '600', color: C.ink3 },
  input: {
    width: '100%', fontSize: 16, color: C.ink, lineHeight: 22,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
  },
  charCount: { fontSize: 11, color: C.ink3, textAlign: 'right', marginTop: 8 },

  divider: { height: 1, backgroundColor: C.line, marginTop: 6, marginBottom: 20 },

  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 },
  sectionIcon: { fontSize: 15 },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: C.ink, flex: 1 },
  sectionHint: { fontSize: 13, color: C.ink2, marginBottom: 14, lineHeight: 18 },

  inviteTypeBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 8, paddingHorizontal: 16, borderRadius: 20, borderWidth: 1,
  },
  inviteTypeText: { fontSize: 13, fontWeight: '700', color: C.ink2 },

  inviteInputRow: {
    flexDirection: 'row', alignItems: 'center',
    borderWidth: 1, borderColor: C.line, borderRadius: 12,
    backgroundColor: '#fff', overflow: 'hidden', marginBottom: 8,
  },
  inviteInput: {
    flex: 1, paddingVertical: 12, paddingHorizontal: 14, fontSize: 14, color: C.ink,
    ...(Platform.OS === 'web' ? ({ outlineStyle: 'none' } as any) : null),
  },
  addInviteBtn: {
    width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center',
    marginRight: 6,
  },

  coupleRow: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 8, paddingHorizontal: 12,
    borderWidth: 1, borderColor: C.line, borderRadius: 10, marginBottom: 10,
    alignSelf: 'flex-start',
  },
  coupleText: { fontSize: 12, color: C.ink2 },

  inviteItem: {
    flexDirection: 'row', alignItems: 'center', gap: 8,
    paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10,
    backgroundColor: '#fff', borderWidth: 1, borderColor: C.line,
  },
  inviteItemIcon: { fontSize: 13 },
  inviteItemText: { flex: 1, fontSize: 13, color: C.ink2 },
  coupleBadge: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: 8 },
  coupleBadgeText: { fontSize: 9, fontWeight: '700' },
  inviteRemove: { fontSize: 16 },

  searchTrigger: {
    flexDirection: 'row', alignItems: 'center', gap: 12,
    padding: 14, borderWidth: 1, borderColor: C.line, borderRadius: R.md,
    backgroundColor: '#fff', marginBottom: 14,
  },
  searchIconWrap: {
    width: 34, height: 34, borderRadius: 10, backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center',
  },
  searchText: { flex: 1, fontSize: 14, color: C.ink2 },

  memberCap: {
    flexDirection: 'row', alignItems: 'center', gap: 10,
    padding: 12, borderRadius: 12, backgroundColor: '#fff',
    borderWidth: 1, borderColor: C.line, marginBottom: 20,
  },
  memberCapIcon: {
    width: 32, height: 32, borderRadius: 10, backgroundColor: C.bg2,
    alignItems: 'center', justifyContent: 'center',
  },
  memberCapLabel: { fontSize: 13, fontWeight: '700', color: C.ink },
  memberCapSub: { fontSize: 11, color: C.ink3, marginTop: 1 },

  createBtn: {
    width: '100%', paddingVertical: 16, alignItems: 'center', justifyContent: 'center',
    borderRadius: 28, marginTop: 12,
  },
  createBtnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
});
