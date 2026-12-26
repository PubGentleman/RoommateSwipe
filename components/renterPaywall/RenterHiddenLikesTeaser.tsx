/**
 * "3 people liked you." line above the locked Who liked you page (paid renter plans, Plus / Free). The server hides
 * who they are (draft 02's restrictive interest_cards policy); public.my_hidden_like_count() only returns the number.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { fetchHiddenLikeCount, hiddenLikesLine } from '../../services/renterEliteService';

import { palette } from '../../constants/tokens';
export function RenterHiddenLikesTeaserView({ count }: { count: number | null }) {
  const line = hiddenLikesLine(count);
  if (!line) return null;
  return (
    <View style={s.wrap} testID="renter-hidden-likes-teaser">
      <Feather name="heart" size={16} color={palette.coral} />
      <Text style={s.text}>{line} Upgrade to Elite to see who.</Text>
    </View>
  );
}

export function RenterHiddenLikesTeaser() {
  const [count, setCount] = useState<number | null>(null);
  useEffect(() => {
    let live = true;
    fetchHiddenLikeCount().then((n) => { if (live) setCount(n); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return <RenterHiddenLikesTeaserView count={count} />;
}

const s = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 16, backgroundColor: '#FFF1F1' },
  text: { fontSize: 14, fontWeight: '700', color: '#7A1F1F' },
});
