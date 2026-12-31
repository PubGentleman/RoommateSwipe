import React, { useContext, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { AuthContext } from '../../contexts/AuthContext';
import { fetchSharedListings } from '../../services/groupListingShareService';
import { placeLabel, priceLabel, type SharedListing, type TextSegment } from '../../utils/groupListingShare';
import { ListingPhoto } from '../ListingPhoto';

const FONT = Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : undefined;

export function ThreadListingPreviewCard({ listingId, onOpen }: { listingId: string; onOpen: (id: string) => void }) {
  const viewerId = useContext(AuthContext)?.user?.id ?? null;
  const [listing, setListing] = useState<SharedListing | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setState('loading');
    setListing(null);
    fetchSharedListings([listingId], viewerId).then((rows) => {
      if (!alive) return;
      const row = rows[listingId.toLowerCase()];
      setListing(row || null);
      setState(row ? 'ready' : 'missing');
    }).catch(() => { if (alive) setState('error'); });
    return () => { alive = false; };
  }, [listingId, viewerId, attempt]);

  if (state === 'loading') {
    return <View style={[s.card, { minHeight: 86, justifyContent: 'center' }]} testID="thread-listing-preview-loading"><ActivityIndicator color="#FF5A4A" /></View>;
  }
  if (state !== 'ready' || !listing || listing.availability !== 'available') {
    const message = state === 'error' ? 'Could not load this listing right now.'
      : listing?.availability === 'blocked' ? 'This listing is from someone you blocked or who blocked you.'
      : 'This listing is no longer available.';
    return (
      <View style={s.card} testID="thread-listing-preview-unavailable">
        <Text style={[s.meta, { flex: 1 }]}>{message}</Text>
        {state === 'error' ? <Pressable accessibilityRole="button" onPress={() => setAttempt((n) => n + 1)}><Text style={s.link}>Try again</Text></Pressable> : null}
      </View>
    );
  }
  const area = placeLabel(listing);
  return (
    <View style={s.card} testID="thread-listing-preview">
      <ListingPhoto uri={listing.photo} style={s.photo} iconSize={22} accessibilityLabel={listing.title} />
      <View style={s.body}>
        <Text style={s.title} numberOfLines={2}>{listing.title}</Text>
        <Text style={s.meta}>{[priceLabel(listing.rent), area].filter(Boolean).join(' · ')}</Text>
        <Pressable accessibilityRole="link" accessibilityLabel={'View listing: ' + listing.title} onPress={() => onOpen(listing.id)} testID="thread-listing-preview-open">
          <Text style={s.link}>View listing</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function ThreadListingMessage({ segments, color = '#111111', onOpen }: { segments: TextSegment[]; color?: string; onOpen: (id: string) => void }) {
  return (
    <View style={{ gap: 8, width: 320, maxWidth: '100%', minWidth: 0 }} testID="thread-listing-message">
      {segments.map((seg, i) => {
        if (seg.type === 'link') return <ThreadListingPreviewCard key={i} listingId={seg.listingId} onOpen={onOpen} />;
        const text = seg.text.trim();
        return text ? <Text key={i} style={{ fontSize: 15, lineHeight: 21, color, fontFamily: FONT }}>{text}</Text> : null;
      })}
    </View>
  );
}

const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(17,17,17,0.12)', backgroundColor: '#FFFFFF', minWidth: 0, width: '100%' },
  photo: { width: 64, height: 64, borderRadius: 10, flexShrink: 0 },
  body: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111111', fontFamily: FONT },
  meta: { fontSize: 14, lineHeight: 20, color: '#4A4F55', fontFamily: FONT },
  link: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#C62F28', fontFamily: FONT, textDecorationLine: 'underline' },
});
