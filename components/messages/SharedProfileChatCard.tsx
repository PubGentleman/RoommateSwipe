/**
 * Embedded roommate or group profile card inside a chat thread (Batch 4 Spec — R22).
 * Follows SHARED-CARDS-SPEC.md: single-person avatar/initials, name, budget & neighborhoods,
 * full-width 44px #C62F28 "View full profile →" / "View group →" footer row.
 */
import React from 'react';
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';

const HEADING = Platform.OS === 'web' ? ('"Plus Jakarta Sans", Inter, system-ui, sans-serif' as any) : undefined;
const BODY = Platform.OS === 'web' ? ('Inter, system-ui, sans-serif' as any) : undefined;

export interface SharedProfileCardData {
  kind: 'profile' | 'group';
  id: string;
  name: string;
  avatarUrl?: string | null;
  budget?: string | null;
  neighborhoods?: string | null;
  subtitle?: string | null;
}

export function extractSharedProfileCard(message: {
  message_type?: string | null;
  metadata?: any;
}): SharedProfileCardData | null {
  const meta = message?.metadata;
  if (!meta || typeof meta !== 'object') return null;
  const type = String(message.message_type || '').toLowerCase();

  if (meta.sharedProfile && typeof meta.sharedProfile === 'object') {
    const p = meta.sharedProfile;
    const id = String(p.id || p.userId || p.user_id || '').trim();
    const name = String(p.name || p.display_name || p.displayName || '').trim();
    if (!id || !name) return null;
    return {
      kind: 'profile',
      id,
      name,
      avatarUrl: p.avatarUrl || p.avatar_url || null,
      budget: p.budget || null,
      neighborhoods: Array.isArray(p.neighborhoods) ? p.neighborhoods.join(', ') : (p.neighborhoods || null),
      subtitle: p.subtitle || null,
    };
  }

  if (meta.sharedGroup && typeof meta.sharedGroup === 'object') {
    const g = meta.sharedGroup;
    const id = String(g.id || g.groupId || g.group_id || '').trim();
    const name = String(g.name || g.title || '').trim();
    if (!id || !name) return null;
    return {
      kind: 'group',
      id,
      name,
      avatarUrl: g.avatarUrl || g.avatar_url || null,
      budget: g.budget || null,
      neighborhoods: Array.isArray(g.neighborhoods) ? g.neighborhoods.join(', ') : (g.neighborhoods || null),
      subtitle: g.subtitle || null,
    };
  }

  if (type === 'profile_share' || type === 'shared_profile') {
    const id = String(meta.profileId || meta.userId || meta.user_id || '').trim();
    const name = String(meta.name || meta.display_name || '').trim();
    if (!id || !name) return null;
    return {
      kind: 'profile',
      id,
      name,
      avatarUrl: meta.avatarUrl || meta.avatar_url || null,
      budget: meta.budget || null,
      neighborhoods: Array.isArray(meta.neighborhoods) ? meta.neighborhoods.join(', ') : (meta.neighborhoods || null),
      subtitle: meta.subtitle || null,
    };
  }

  if (type === 'group_share' || type === 'shared_group') {
    const id = String(meta.groupId || meta.group_id || '').trim();
    const name = String(meta.name || meta.groupName || '').trim();
    if (!id || !name) return null;
    return {
      kind: 'group',
      id,
      name,
      avatarUrl: meta.avatarUrl || meta.avatar_url || null,
      budget: meta.budget || null,
      neighborhoods: Array.isArray(meta.neighborhoods) ? meta.neighborhoods.join(', ') : (meta.neighborhoods || null),
      subtitle: meta.subtitle || null,
    };
  }

  return null;
}

export function SharedProfileChatCard({
  data,
  onPress,
}: {
  data: SharedProfileCardData;
  onPress: (data: SharedProfileCardData) => void;
}) {
  const initials =
    String(data.name || '?')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || '')
      .join('') || '?';

  const metaLine =
    data.subtitle ||
    [data.budget, data.neighborhoods].filter(Boolean).join(' · ') ||
    (data.kind === 'group' ? 'NYC roommate group' : 'NYC roommate profile');

  const ctaLabel = data.kind === 'group' ? 'View group' : 'View full profile';
  const heading = data.kind === 'group' ? data.name : `${data.name} · Shared profile`;

  return (
    <View style={s.card} testID={`chat-shared-${data.kind}-card`}>
      <View style={s.body}>
        {data.avatarUrl ? (
          <Image source={{ uri: data.avatarUrl }} style={s.avatarImg} accessibilityIgnoresInvertColors />
        ) : (
          <View style={s.avatarFallback}>
            <Text style={s.avatarInitials}>{initials}</Text>
          </View>
        )}
        <View style={s.info}>
          <Text style={s.name} numberOfLines={2}>{heading}</Text>
          <Text style={s.meta} numberOfLines={2}>{metaLine}</Text>
        </View>
      </View>
      <Pressable
        onPress={() => onPress(data)}
        accessibilityRole="button"
        accessibilityLabel={`${ctaLabel} for ${data.name}`}
        testID={`chat-shared-${data.kind}-cta`}
        style={({ focused }: any) => [s.footer, focused ? s.focus : null]}
      >
        <Text style={s.footerText}>{ctaLabel}</Text>
        <Text style={s.footerArrow}>→</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  card: {
    width: '100%',
    maxWidth: 320,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    overflow: 'hidden',
  },
  body: {
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatarImg: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFF1EF',
  },
  avatarFallback: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#FFF1EF',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarInitials: {
    fontSize: 14,
    fontWeight: '700',
    color: '#111111',
    fontFamily: BODY,
  },
  info: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  name: {
    fontSize: 15,
    fontWeight: '700',
    color: '#111111',
    lineHeight: 20,
    fontFamily: HEADING,
  },
  meta: {
    fontSize: 14,
    color: '#4A4F55',
    lineHeight: 19,
    fontFamily: BODY,
  },
  footer: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(17,17,17,0.08)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...(Platform.OS === 'web' ? ({ cursor: 'pointer' } as any) : {}),
  },
  footerText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#C62F28',
    fontFamily: BODY,
  },
  footerArrow: {
    fontSize: 16,
    fontWeight: '700',
    color: '#C62F28',
  },
  focus: {
    outlineStyle: 'solid',
    outlineWidth: 2,
    outlineColor: '#111111',
    outlineOffset: -2,
  } as any,
});

export default SharedProfileChatCard;
