import React from 'react';
import { SaveHeartIcon } from './ui/SaveHeartIcon';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import { PrivateImage as Image } from './PrivateImage';
import { Feather } from './VectorIcons';
import { RecommendedListing } from '../services/recommendationService';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../constants/tokens';
interface Props {
  item: RecommendedListing;
  onPress: () => void;
  onSave?: () => void;
  isSaved?: boolean;
}

const REASON_ICONS: Record<string, string> = {
  'dollar-sign': 'dollar-sign',
  'map-pin': 'map-pin',
  'check-circle': 'check-circle',
  'clock': 'clock',
  'star': 'star',
  'shield': 'shield',
};

export default function ForYouCard({ item, onPress, onSave, isSaved }: Props) {
  'use no memo';
  const { theme } = useTheme();
  const styles = createStyles(theme);
  const { listing, score, reasons } = item;
  const photo = listing.photos?.[0];

  return (
    <Pressable style={styles.card} onPress={onPress}>
      {photo ? (
        <Image source={{ uri: photo }} style={styles.photo} contentFit="cover" />
      ) : (
        <View style={[styles.photo, styles.photoPlaceholder]}>
          <Feather name="home" size={32} color="#444" />
        </View>
      )}

      <View style={[styles.scoreBadge, {
        backgroundColor: score >= 80 ? '#3ECF8E' : score >= 60 ? '#F39C12' : palette.amber,
      }]}>
        <Text style={styles.scoreText}>{score}% match</Text>
      </View>

      {onSave ? (
        <Pressable style={styles.saveButton} onPress={onSave} hitSlop={8}>
          <SaveHeartIcon saved={!!isSaved} size={20} color="#fff" />
        </Pressable>
      ) : null}

      <View style={styles.body}>
        <Text style={styles.price}>
          ${(listing.price ?? (listing as any).rent)?.toLocaleString()}/mo
        </Text>
        <Text style={styles.title} numberOfLines={1}>
          {listing.title || `${listing.bedrooms} BR in ${listing.neighborhood}`}
        </Text>
        <Text style={styles.subtitle}>
          {listing.neighborhood}{listing.bedrooms ? ` · ${listing.bedrooms} bed` : ''}{listing.bathrooms ? ` · ${listing.bathrooms} bath` : ''}
        </Text>

        {reasons.length > 0 ? (
          <View style={styles.reasons}>
            {reasons.map((reason, i) => (
              <View key={i} style={styles.reasonChip}>
                {reason.icon && REASON_ICONS[reason.icon] ? (
                  <Feather name={REASON_ICONS[reason.icon] as any} size={11} color={palette.amber} />
                ) : null}
                <Text style={styles.reasonText}>{reason.text}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  card: {
    backgroundColor: theme.card,
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.borderSubtle ?? theme.border,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 12,
    elevation: 3,
  },
  photo: { width: '100%', height: 180 },
  photoPlaceholder: { backgroundColor: theme.border, justifyContent: 'center', alignItems: 'center' },
  scoreBadge: {
    position: 'absolute',
    top: 12,
    left: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  scoreText: { color: theme.text, fontSize: 12, fontWeight: '700' },
  saveButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  body: { padding: 12 },
  price: { color: theme.text, fontSize: 18, fontWeight: '800', marginBottom: 2 },
  title: { color: theme.text, fontSize: 14, fontWeight: '600', marginBottom: 2 },
  subtitle: { color: theme.textSecondary, fontSize: 12, fontWeight: '500', marginBottom: 8 },
  reasons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reasonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(108,92,231,0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  reasonText: { color: palette.amber, fontSize: 11, fontWeight: '500' },
});
