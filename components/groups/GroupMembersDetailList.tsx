import React, { useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, Platform, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { Feather } from '@expo/vector-icons';
import { PrivateRNImage as Image } from '../PrivateImage';
import { VerificationStatusChips } from '../verification/VerificationStatusBadges';
import { useVerificationStatuses } from '../../hooks/useVerificationStatuses';
import { useGroupMemberPreviews } from '../../hooks/useGroupCardMembers';
import { useAuth } from '../../contexts/AuthContext';
import { memberFactsLine } from '../../utils/groupCardMembers';
import { palette } from '../../constants/tokens';

/**
 * Every member inside a group, for the group detail view (web + native). Each row: avatar, display name, age and
 * occupation (roommate-side viewers only), verified badge, bio snippet. Tapping a member opens their roommate profile
 * on web (WebRoommateDetail) or a profile preview sheet on native.
 */
export function GroupMembersDetailList({ groupId, fallbackMembers, title = 'People in this group', onlyMemberId }: {
  groupId: string;
  /** Members already loaded by the screen (used if the public card can't be read, e.g. private group you're in). */
  fallbackMembers?: { id: string; name?: string | null; photo?: string | null; role?: string | null }[];
  title?: string;
  /** Show only this member (native profile preview sheet). */
  onlyMemberId?: string | null;
}) {
  const navigation = useNavigation<any>();
  const { user } = useAuth();
  const { members, loading } = useGroupMemberPreviews(groupId, user, !!groupId);
  const [preview, setPreview] = useState<any | null>(null);

  const listAll = members.length
    ? members
    : (fallbackMembers || []).filter((m) => m && m.id).map((m) => ({
        id: m.id, name: m.name || 'Member', photo: m.photo || null, role: m.role ?? null,
        age: null, occupation: null, bio: null, verified: false,
      }));
  const list = onlyMemberId ? listAll.filter((m: any) => m.id === onlyMemberId) : listAll;
  const statuses = useVerificationStatuses(list.map((m) => m.id));

  const openMember = (m: any) => {
    if (!m?.id) return;
    if (Platform.OS === 'web') {
      try { navigation.navigate('WebRoommateDetail' as any, { userId: m.id }); return; } catch { /* fall through */ }
    }
    setPreview(m);
  };

  return (
    <View style={s.wrap} testID="group-detail-members">
      <Text style={s.title}>{title}{list.length ? ` (${list.length})` : ''}</Text>
      {loading && list.length === 0 ? <Text style={s.muted}>Loading members…</Text> : null}
      {!loading && list.length === 0 ? <Text style={s.muted} testID="group-detail-members-empty">Member details aren't available for this group.</Text> : null}
      {list.map((m: any, i: number) => {
        const facts = memberFactsLine({ age: m.age ?? null, occupation: m.occupation ?? null, bio: m.bio ?? null });
        const st = statuses[m.id];
        const verified = m.verified || !!(st && (st.id || st.selfie || st.phone));
        return (
          <Pressable
            key={m.id || i}
            onPress={() => openMember(m)}
            accessibilityRole="button"
            accessibilityLabel={`View ${m.name || 'member'}'s profile`}
            testID={`group-detail-member-${m.id}`}
            style={({ pressed, hovered }: any) => [s.row, hovered ? { borderColor: palette.coral } : null, pressed ? { opacity: 0.85 } : null, Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : null]}
          >
            {m.photo ? (
              <Image source={{ uri: m.photo }} style={s.avatar} accessibilityLabel={`${m.name || 'Member'} photo`} />
            ) : (
              <View style={[s.avatar, s.avatarFallback]}>
                <Text style={s.avatarLetter}>{String(m.name || '?').charAt(0).toUpperCase()}</Text>
              </View>
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                <Text style={s.name} numberOfLines={1}>{m.name || 'Member'}{m.id === user?.id ? ' (you)' : ''}</Text>
                {verified ? <Feather name="check-circle" size={14} color="#16A34A" accessibilityLabel="Verified" /> : null}
                {m.role === 'admin' ? <Text style={s.admin}>Admin</Text> : null}
              </View>
              {facts ? <Text style={s.facts} numberOfLines={1}>{facts}</Text> : null}
              {m.bio ? <Text style={s.bio} numberOfLines={2}>{m.bio}</Text> : null}
            </View>
            <Feather name="chevron-right" size={18} color="#9CA3AF" />
          </Pressable>
        );
      })}

      <Modal visible={!!preview} transparent animationType="slide" onRequestClose={() => setPreview(null)}>
        <Pressable style={s.overlay} onPress={() => setPreview(null)}>
          <Pressable style={s.sheet} onPress={() => {}} testID="group-member-profile-preview">
            <ScrollView contentContainerStyle={{ alignItems: 'center', padding: 20 }}>
              {preview?.photo ? (
                <Image source={{ uri: preview.photo }} style={s.bigAvatar} />
              ) : (
                <View style={[s.bigAvatar, s.avatarFallback]}>
                  <Text style={[s.avatarLetter, { fontSize: 32 }]}>{String(preview?.name || '?').charAt(0).toUpperCase()}</Text>
                </View>
              )}
              <Text style={[s.name, { fontSize: 20, marginTop: 12 }]}>{preview?.name || 'Member'}</Text>
              {preview && memberFactsLine(preview) ? <Text style={s.facts}>{memberFactsLine(preview)}</Text> : null}
              {preview?.bio ? <Text style={[s.bio, { textAlign: 'center', marginTop: 8 }]}>{preview.bio}</Text> : null}
              <Pressable onPress={() => setPreview(null)} style={s.closeBtn} accessibilityRole="button">
                <Text style={{ color: '#111111', fontWeight: '700', fontSize: 14 }}>Close</Text>
              </Pressable>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { marginTop: 8, marginBottom: 16 },
  title: { fontSize: 14, fontWeight: '800', letterSpacing: 0.5, color: '#4B5563', marginBottom: 10, textTransform: 'uppercase' },
  muted: { color: '#4B5563', fontSize: 14, marginBottom: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)', borderRadius: 16, padding: 12, marginBottom: 8 },
  avatar: { width: 46, height: 46, borderRadius: 23, backgroundColor: '#E5E7EB' },
  bigAvatar: { width: 96, height: 96, borderRadius: 48, backgroundColor: '#E5E7EB' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFE9E6' },
  avatarLetter: { color: '#C62F28', fontWeight: '800', fontSize: 18 },
  name: { fontSize: 15, fontWeight: '700', color: '#111111' },
  admin: { fontSize: 14, fontWeight: '800', color: '#C62F28', backgroundColor: '#FFE9E6', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  facts: { fontSize: 14, color: '#4B5563', marginTop: 2 },
  bio: { fontSize: 14, color: '#4B5563', marginTop: 2, lineHeight: 20 },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '80%' },
  closeBtn: { minHeight: 44, justifyContent: 'center', marginTop: 18, backgroundColor: palette.coral, paddingHorizontal: 28, paddingVertical: 12, borderRadius: 999 },
});
