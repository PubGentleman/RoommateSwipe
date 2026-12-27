/**
 * Compact host identity row for property cards (Dec 27 2026): circular avatar (or initials), host name,
 * host-type badge (Live-in Host / Landlord / Agent / Broker / Company), verified check, and "★ 4.9 (12)" when rated.
 * Shared by web and native. Shows no age or occupation (Fair Housing).
 */
import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { PrivateRNImage as Image } from './PrivateImage';
import { Feather } from '@expo/vector-icons';
import { formatHostRating, hostInitials, hostTypeBadgeLabel, type CardHostIdentity } from '../utils/cardHostIdentity';

export function CardHostRow({
  host,
  hostLivesIn,
  compact = false,
  ink = '#1C1E21',
  muted = '#4A4F55',
  testID,
}: {
  host?: CardHostIdentity | null;
  hostLivesIn?: boolean | null;
  compact?: boolean;
  ink?: string;
  muted?: string;
  testID?: string;
}) {
  if (!host || !host.name) return null;
  const badge = hostTypeBadgeLabel(host.hostType, hostLivesIn);
  const rating = formatHostRating(host.avgRating, host.reviewCount);
  const size = compact ? 26 : 30;
  return (
    <View style={styles.row} testID={testID} accessibilityLabel={`Host ${host.name}${badge ? ', ' + badge : ''}${host.verified ? ', verified' : ''}${rating ? ', rated ' + rating.replace('★ ', '') : ''}`}>
      {host.avatarUrl ? (
        <Image source={{ uri: host.avatarUrl }} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: '#E8E8E4' }} />
      ) : (
        <View style={[styles.initials, { width: size, height: size, borderRadius: size / 2 }]} testID={testID ? testID + '-initials' : undefined}>
          <Text style={[styles.initialsText, { fontSize: compact ? 12 : 14, lineHeight: compact ? 15 : 17 }]}>{hostInitials(host.name)}</Text>
        </View>
      )}
      <Text style={[styles.name, { color: ink, fontSize: compact ? 12 : 13 }]} numberOfLines={1}>{host.name}</Text>
      {badge ? (
        <View style={styles.badge} testID={testID ? testID + '-badge' : undefined}>
          <Text style={[styles.badgeText, { fontSize: compact ? 10 : 11 }]} numberOfLines={1}>{badge}</Text>
        </View>
      ) : null}
      {host.verified ? (
        <Feather name="check-circle" size={compact ? 12 : 14} color="#2563EB" accessibilityLabel="Verified host" />
      ) : null}
      {rating ? (
        <Text style={[styles.rating, { color: muted, fontSize: compact ? 11 : 12 }]} numberOfLines={1} testID={testID ? testID + '-rating' : undefined}>{rating}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 6, flexWrap: 'nowrap', minWidth: 0 },
  initials: { backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  initialsText: { fontWeight: '700', color: '#FFFFFF', textAlign: 'center' },
  name: { fontWeight: '700', flexShrink: 1 },
  badge: { backgroundColor: '#F3F4F6', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 2, borderWidth: 1, borderColor: '#E5E7EB' },
  badgeText: { fontWeight: '700', color: '#1C1E21' },
  rating: { fontWeight: '700', marginLeft: 'auto' as any },
});

export default CardHostRow;
