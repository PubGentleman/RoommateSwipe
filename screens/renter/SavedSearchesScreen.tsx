import { WAVE2_D3 } from '../../theme/wave2D3';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import React, { useState, useEffect, useCallback } from 'react';
import WebSavedSearchesScreen from '../web/WebSavedSearchesScreen';
import { View, Text, FlatList, Pressable, StyleSheet, RefreshControl, ActivityIndicator, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useAuth } from '../../contexts/AuthContext';
import { useConfirm } from '../../contexts/ConfirmContext';
import {
  getSavedSearches, deleteSavedSearch, checkForNewMatches, updateSavedSearch,
  SavedSearch,
} from '../../services/savedSearchService';
import { useTheme } from '@/hooks/useTheme';

import { palette } from '../../constants/tokens';
export default function SavedSearchesScreen({ navigation }: any) {
  if (Platform.OS === 'web') return <WebSavedSearchesScreen />;
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const styles = createStyles(theme);
  const { user } = useAuth();
  const { confirm, alert: showAlert } = useConfirm();
  const [searches, setSearches] = useState<SavedSearch[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingId, setCheckingId] = useState<string | null>(null);

  const loadSearches = useCallback(async () => {
    if (!user) return;
    try {
      const data = await getSavedSearches(user.id);
      setSearches(data);
    } catch (err) {
      console.error('Failed to load saved searches:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user]);

  useEffect(() => { loadSearches(); }, [loadSearches]);

  const handleCheckMatches = async (search: SavedSearch) => {
    setCheckingId(search.id);
    try {
      const result = await checkForNewMatches(search.id, search.filters);
      setSearches(prev =>
        prev.map(s => s.id === search.id
          ? { ...s, new_match_count: result.newCount, last_checked_at: new Date().toISOString() }
          : s
        )
      );
      if (result.newCount > 0) {
        await showAlert({ title: 'New Matches!', message: `${result.newCount} new listing${result.newCount !== 1 ? 's' : ''} match this search.` });
      } else {
        await showAlert({ title: 'No New Matches', message: 'No new listings since last check.' });
      }
    } catch (err) {
      console.error('Failed to check matches:', err);
    } finally {
      setCheckingId(null);
    }
  };

  const handleRunSearch = (search: SavedSearch) => {
    navigation.navigate('ExploreMain', {
      applySavedFilters: search.filters,
      savedSearchId: search.id,
    });
  };

  const handleDelete = async (search: SavedSearch) => {
    const ok = await confirm({
      title: 'Delete Saved Search',
      message: `Remove "${search.name}"? This can't be undone.`,
      confirmText: 'Delete',
      variant: 'danger',
    });
    if (ok) {
      try {
        await deleteSavedSearch(search.id);
        setSearches(prev => prev.filter(s => s.id !== search.id));
      } catch (err) {
        console.error('Failed to delete:', err);
      }
    }
  };

  const handleToggleNotify = async (search: SavedSearch) => {
    try {
      const updated = await updateSavedSearch(search.id, {
        notify_enabled: !search.notify_enabled,
      });
      setSearches(prev => prev.map(s => s.id === search.id ? updated : s));
    } catch (err) {
      console.error('Failed to toggle notifications:', err);
    }
  };

  const timeAgo = (dateStr: string): string => {
    const diff = Date.now() - new Date(dateStr).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  };

  const renderSearch = ({ item }: { item: SavedSearch }) => {
    const isChecking = checkingId === item.id;
    const hasNew = item.new_match_count > 0;

    const filterParts: string[] = [];
    const f = item.filters;
    if (f.city) filterParts.push(f.city);
    if (f.neighborhood) filterParts.push(f.neighborhood);
    if (f.minPrice || f.maxPrice) {
      filterParts.push(
        f.minPrice && f.maxPrice ? `$${f.minPrice}-$${f.maxPrice}`
        : f.maxPrice ? `\u2264$${f.maxPrice}`
        : `\u2265$${f.minPrice}`
      );
    }
    if (f.minBedrooms) filterParts.push(`${f.minBedrooms}+ BR`);
    if (f.listingTypes?.length) filterParts.push(...f.listingTypes);
    if (f.petFriendly) filterParts.push('Pets');
    if (f.noFee) filterParts.push('No Fee');
    if (f.amenities?.length) filterParts.push(`${f.amenities.length} amenities`);
    if (f.transitLines?.length) filterParts.push(`${f.transitLines.length} lines`);

    return (
      <Pressable style={styles.searchCard} onPress={() => handleRunSearch(item)}>
        <View style={styles.cardHeader}>
          <View style={styles.cardTitleRow}>
            <Text style={styles.searchName} numberOfLines={1}>{item.name}</Text>
            {hasNew ? (
              <View style={styles.newBadge}>
                <Text style={styles.newBadgeText}>{item.new_match_count} new</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.lastChecked}>Checked {timeAgo(item.last_checked_at)}</Text>
        </View>

        <View style={styles.filterChipsRow}>
          {filterParts.slice(0, 5).map((part, i) => (
            <View key={i} style={styles.miniChip}>
              <Text style={styles.miniChipText}>{part}</Text>
            </View>
          ))}
          {filterParts.length > 5 ? (
            <Text style={styles.moreFilters}>+{filterParts.length - 5} more</Text>
          ) : null}
        </View>

        <View style={styles.statsRow}>
          <Text style={styles.totalMatches}>{item.total_matches} total matches</Text>
          <Text style={styles.dot}>{'\u00B7'}</Text>
          <Text style={styles.frequency}>
            {item.notify_enabled ? `Alerts: ${item.notify_frequency}` : 'Alerts off'}
          </Text>
        </View>

        <View style={styles.cardActions}>
          <Pressable
            style={styles.actionButton}
            onPress={() => handleCheckMatches(item)}
            disabled={isChecking}
          >
            {isChecking ? (
              <ActivityIndicator size="small" color={palette.amber} />
            ) : (
              <Feather name="refresh-cw" size={16} color={palette.amber} />
            )}
            <Text style={styles.actionText}>Check Now</Text>
          </Pressable>

          <Pressable style={styles.actionButton} onPress={() => handleToggleNotify(item)}>
            <Feather
              name={item.notify_enabled ? 'bell' : 'bell-off'}
              size={16}
              color={item.notify_enabled ? '#7A4B00' : '#4B5563'}
            />
            <Text style={styles.actionText}>
              {item.notify_enabled ? 'Alerts On' : 'Alerts Off'}
            </Text>
          </Pressable>

          <Pressable style={styles.actionButton} onPress={() => handleDelete(item)}>
            <Feather name="trash-2" size={16} color="#B91C1C" />
            <Text style={[styles.actionText, { color: '#B91C1C' }]}>Delete</Text>
          </Pressable>
        </View>
      </Pressable>
    );
  };

  if (loading) {
    return (
      <View style={[styles.center, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
        <ActivityIndicator size="large" color={palette.amber} />
      </View>
    );
  }

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <FlatList
        data={searches}
        keyExtractor={item => item.id}
        renderItem={renderSearch}
        contentContainerStyle={[styles.list, { paddingBottom: 16 + insets.bottom }]}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); loadSearches(); }} tintColor={palette.amber} />
        }
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Feather name="bookmark" size={64} color={theme.borderLight} />
            <Text style={styles.emptyTitle}>No Saved Searches</Text>
            <Text style={styles.emptySubtitle}>
              Set your filters on the Explore screen, then tap "Save Search" to get notified when new listings match.
            </Text>
            <Pressable
              style={styles.exploreButton}
              onPress={() => navigation.goBack()}
            >
              <Text style={styles.exploreButtonText}>Go to Explore</Text>
            </Pressable>
          </View>
        }
      />
    </View>
  );
}

const createStyles = (theme: any) => StyleSheet.create({
  container: { flex: 1, backgroundColor: WAVE2_D3.canvas },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: theme.background },
  list: { padding: 16, gap: 12 },
  searchCard: { backgroundColor: theme.card, borderRadius: 16, padding: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,0.08)' },
  cardHeader: { marginBottom: 10 },
  cardTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 4 },
  searchName: { fontSize: 17, fontWeight: '700', color: theme.text, flex: 1 },
  newBadge: { backgroundColor: palette.coral, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  newBadgeText: { color: theme.text, fontSize: 14, fontWeight: '700' },
  lastChecked: { color: theme.textSecondary, fontSize: 14 },
  filterChipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 10 },
  miniChip: { minHeight: 44, justifyContent: 'center', backgroundColor: '#F2F3F5', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 8 },
  miniChipText: { color: theme.textSecondary, fontSize: 14 },
  moreFilters: { color: theme.textSecondary, fontSize: 14, alignSelf: 'center' },
  statsRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 12 },
  totalMatches: { color: theme.textSecondary, fontSize: 14 },
  dot: { color: '#444' },
  frequency: { color: theme.textSecondary, fontSize: 14 },
  cardActions: { flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#E4E6EB', paddingTop: 12 },
  actionButton: { flexDirection: 'row', alignItems: 'center', gap: 4, padding: 4, minHeight: 44 },
  actionText: { color: theme.textSecondary, fontSize: 14 },
  emptyContainer: { alignItems: 'center', paddingTop: 80, paddingHorizontal: 32 },
  emptyTitle: { color: theme.text, fontSize: 20, fontWeight: '700', marginTop: 16 },
  emptySubtitle: { color: theme.textSecondary, fontSize: 14, textAlign: 'center', lineHeight: 20, marginTop: 8, marginBottom: 24 },
  exploreButton: { minHeight: 44, justifyContent: 'center', backgroundColor: palette.amber, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 20 },
  exploreButtonText: { color: theme.text, fontSize: 15, fontWeight: '600' },
});
