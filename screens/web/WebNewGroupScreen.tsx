import React, { useState } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, TextInput, Platform, ActivityIndicator } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { C, R, WebPage } from './_shell';
import { notify } from './_actions';
import { useAuth } from '../../contexts/AuthContext';
import { createGroup, GroupData } from '../../services/groupService';

const PINK = '#EC4899';

type InviteType = 'email' | 'phone';
type Invite = { id: string; value: string; type: InviteType; couple?: boolean };

const NAME_MAX = 60;
const DESC_MAX = 200;

export default function WebNewGroupScreen() {
  const navigation = useNavigation<any>();
  const { user } = useAuth();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [inviteType, setInviteType] = useState<InviteType>('email');
  const [inviteInput, setInviteInput] = useState('');
  const [couple, setCouple] = useState(false);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const back = () => { try { navigation.goBack(); } catch { /* no-op */ } };

  const onCreate = async () => {
    setError(null);
    if (!name.trim()) { setError('Please enter a group name'); return; }
    if (!user) { notify('Please log in to create a group'); return; }
    setSaving(true);
    try {
      const payload: GroupData = {
        name: name.trim(),
        description: description.trim() || undefined,
        max_members: 4,
        type: 'roommate' as any,
      };
      const created: any = await createGroup(user.id, payload);
      notify(`Created “${name.trim()}”${invites.length ? ` · ${invites.length} invite(s) noted` : ''}`);
      if (created?.id) navigation.navigate('WebRenterGroupDetail' as any, { groupId: created.id });
      else navigation.navigate('WebGroups' as any);
    } catch (e: any) {
      setError(e?.message || 'Could not create group');
    } finally {
      setSaving(false);
    }
  };

  const onAddInvite = () => {
    const v = inviteInput.trim();
    if (!v) return;
    setInvites((cur) => [...cur, { id: String(Date.now()), value: v, type: inviteType, couple }]);
    setInviteInput('');
    setCouple(false);
  };
  const onRemoveInvite = (id: string) => setInvites((cur) => cur.filter((i) => i.id !== id));

  return (
    <WebPage>
      <ScrollView
        style={{ flex: 1, backgroundColor: C.bg2 }}
        contentContainerStyle={{ paddingHorizontal: 24, paddingTop: 32, paddingBottom: 40, alignSelf: 'center', width: '100%', maxWidth: 580 }}
      >
        <View style={s.header}>
          <Pressable onPress={back} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Feather name="arrow-left" size={16} color={C.ink2} />
            <Text style={s.back}>Back</Text>
          </Pressable>
          <Text style={s.pageTitle}>New group</Text>
          <Pressable
            style={[s.headerCreate, { backgroundColor: C.primary, opacity: saving ? 0.7 : 1 }]}
            onPress={onCreate}
            disabled={saving}
          >
            <Text style={s.headerCreateText}>{saving ? 'Saving…' : 'Create'}</Text>
          </Pressable>
        </View>

        <View style={{ alignItems: 'center', paddingHorizontal: 16, paddingBottom: 28, paddingTop: 8 }}>
          <View style={[s.heroIcon, { backgroundColor: 'rgba(255,107,107,0.10)', borderColor: 'rgba(255,107,91,0.2)' }]}>
            <Feather name="users" size={28} color={C.primary} />
          </View>
          <Text style={s.heroTitle}>Start your search together</Text>
          <Text style={s.heroSubtitle}>Create a group to find roommates and browse listings as a team</Text>
        </View>

        <View style={s.field}>
          <View style={s.labelRow}>
            <View style={s.labelIcon}><Feather name="edit-3" size={11} color={C.ink3} /></View>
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

        <View style={s.field}>
          <View style={s.labelRow}>
            <View style={s.labelIcon}><Feather name="align-left" size={11} color={C.ink3} /></View>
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

        <View style={s.sectionHeader}>
          <Feather name="mail" size={15} color={C.ink2} />
          <Text style={s.sectionTitle}>Invite your crew</Text>
          <Text style={s.optional}>Optional</Text>
        </View>
        <Text style={s.sectionHint}>Add friends by email or phone number — we’ll notify them once your group is live.</Text>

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
                <Feather name={t === 'email' ? 'mail' : 'phone'} size={12} color={active ? C.primary : C.ink2} />
                <Text style={[s.inviteTypeText, active && { color: C.primary }]}>{t === 'email' ? 'Email' : 'Phone'}</Text>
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
            <Feather name="plus" size={18} color={C.primary} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => setCouple((v) => !v)}
          style={[s.coupleRow, couple && { borderColor: PINK, backgroundColor: 'rgba(236,72,153,0.05)' }]}
        >
          <Feather name="heart" size={13} color={couple ? PINK : C.ink2} />
          <Text style={[s.coupleText, couple && { color: PINK, fontWeight: '700' }]}>Joining as a couple?</Text>
        </Pressable>

        <View style={{ gap: 6, marginBottom: 14, marginTop: 4 }}>
          {invites.map((i) => (
            <View key={i.id} style={s.inviteItem}>
              <Feather name={i.type === 'email' ? 'mail' : 'phone'} size={13} color={C.ink3} />
              <Text style={s.inviteItemText}>{i.value}</Text>
              {i.couple ? (
                <View style={[s.coupleBadge, { backgroundColor: 'rgba(236,72,153,0.10)' }]}>
                  <Text style={[s.coupleBadgeText, { color: PINK }]}>Couple</Text>
                </View>
              ) : null}
              <Pressable onPress={() => onRemoveInvite(i.id)}>
                <Feather name="x" size={16} color={C.ink3} />
              </Pressable>
            </View>
          ))}
        </View>

        <View style={s.divider} />

        <View style={s.memberCap}>
          <View style={s.memberCapIcon}>
            <Feather name="users" size={14} color={C.ink2} />
          </View>
          <View>
            <Text style={s.memberCapLabel}>Up to 4 members</Text>
            <Text style={s.memberCapSub}>Adjust the limit later from group settings</Text>
          </View>
        </View>

        {error ? <Text style={{ color: C.error, marginBottom: 12, fontSize: 13 }}>{error}</Text> : null}

        <Pressable
          onPress={onCreate}
          disabled={saving}
          style={[
            s.createBtn,
            { opacity: saving ? 0.7 : 1 },
            Platform.OS === 'web'
              ? ({ backgroundImage: `linear-gradient(90deg, ${C.primary}, #FF8A7A)` } as any)
              : { backgroundColor: C.primary },
          ]}
        >
          {saving ? <ActivityIndicator color="#fff" /> : <Text style={s.createBtnText}>+ Create group</Text>}
        </Pressable>
      </ScrollView>
    </WebPage>
  );
}

const s = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24 },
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
  inviteItemText: { flex: 1, fontSize: 13, color: C.ink2 },
  coupleBadge: { paddingVertical: 2, paddingHorizontal: 6, borderRadius: 8 },
  coupleBadgeText: { fontSize: 9, fontWeight: '700' },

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
