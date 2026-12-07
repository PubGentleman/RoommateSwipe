import React from 'react';
import { View, Text, Image as RNImage, StyleSheet } from 'react-native';
import { C, R } from '../../screens/web/_shell';
import { previewFirstName } from '../../utils/firstProfileWizard';

/**
 * Live preview of the renter's own card while they fill in the first-time wizard (own view only; nothing here is fetched about anyone else).
 * Shows exactly what the wizard has: first photo, first name, neighborhoods, bio. Gender is NOT shown on the preview (it is optional and the card
 * stays the same whether or not they share it). `Img` is injectable so tests and static previews can render without Supabase.
 */
export interface ProfilePreviewCardProps {
  photo?: string | null;
  fullName: string;
  bio: string;
  areas: string[];
  highlight?: 'photo' | 'name' | 'bio' | 'areas' | null;
  Img?: React.ComponentType<any>;
  compact?: boolean;
}

export function ProfilePreviewCard({ photo, fullName, bio, areas, highlight, Img = RNImage, compact }: ProfilePreviewCardProps) {
  const first = previewFirstName(fullName);
  const ring = (k: ProfilePreviewCardProps['highlight']) => (highlight === k ? { borderColor: C.primary, borderWidth: 2 } : null);
  return (
    <View style={[s.card, compact && s.cardCompact]} testID="profile-preview-card" accessibilityLabel="Preview of your profile card">
      <View style={[s.photo, compact && s.photoCompact, ring('photo')]}>
        {photo ? (
          <Img source={{ uri: photo }} style={{ width: '100%', height: '100%' }} resizeMode="cover" accessibilityLabel="Your main photo" />
        ) : (
          <View style={s.photoEmpty}><Text style={s.photoEmptyIcon}>📷</Text><Text style={s.photoEmptyText}>Your photo</Text></View>
        )}
      </View>
      <View style={{ padding: compact ? 10 : 16, gap: 8, flex: compact ? 1 : undefined }}>
        <Text style={[s.name, ring('name') && s.textRing]} numberOfLines={1}>{first || 'Your name'}</Text>
        <View style={[s.areaRow, ring('areas') && s.textRing]}>
          {areas.length ? areas.slice(0, 3).map((a) => (
            <View key={a} style={s.areaChip}><Text style={s.areaText}>📍 {a}</Text></View>
          )) : <Text style={s.placeholder}>Your neighborhoods</Text>}
          {areas.length > 3 ? <Text style={s.placeholder}>+{areas.length - 3}</Text> : null}
        </View>
        {!compact ? (
          <Text style={[bio.trim() ? s.bio : s.placeholder, ring('bio') && s.textRing]} numberOfLines={4}>
            {bio.trim() || 'A few words about you will show here.'}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  card: { width: '100%', backgroundColor: C.bg, borderRadius: R.xl, borderWidth: 1, borderColor: C.line, overflow: 'hidden', boxShadow: C.shadowLg } as any,
  cardCompact: { flexDirection: 'row', borderRadius: R.lg },
  photo: { width: '100%', aspectRatio: 4 / 5, backgroundColor: C.bg3, borderWidth: 0, borderColor: 'transparent' } as any,
  photoCompact: { width: 72, height: 72, aspectRatio: undefined } as any,
  photoEmpty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  photoEmptyIcon: { fontSize: 28 },
  photoEmptyText: { fontSize: 13, color: C.ink3, fontWeight: '600' },
  name: { fontSize: 22, fontWeight: '800', color: C.ink, letterSpacing: -0.3 },
  areaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' },
  areaChip: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: R.full, backgroundColor: C.bg2, borderWidth: 1, borderColor: C.line },
  areaText: { fontSize: 12, color: C.ink2, fontWeight: '600' },
  bio: { fontSize: 14, color: C.ink2, lineHeight: 20 },
  placeholder: { fontSize: 13, color: C.ink4, fontStyle: 'italic' },
  textRing: { borderRadius: 8, outlineStyle: 'solid', outlineWidth: 2, outlineColor: C.primary, outlineOffset: 2 } as any,
});

export default ProfilePreviewCard;
