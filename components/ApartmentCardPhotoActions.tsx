/**
 * Compact Hide + Share circular icon buttons in the top-right corner of apartment card photos.
 * Shared across mobile web, desktop web, native iOS, and native Android.
 */
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, Pressable, StyleSheet, Platform } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { shareListing } from '../utils/apartmentCardMeta';

export interface ApartmentCardPhotoActionsProps {
  listingId: string;
  title?: string | null;
  neighborhood?: string | null;
  priceLabel?: string | null;
  onHide?: () => void;
  onShare?: () => void | Promise<unknown>;
  compact?: boolean;
  hideTestID?: string;
  shareTestID?: string;
}

export function ApartmentCardPhotoActions({
  listingId,
  title,
  neighborhood,
  priceLabel,
  onHide,
  onShare,
  compact = false,
  hideTestID,
  shareTestID,
}: ApartmentCardPhotoActionsProps) {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  // A1 (Dec 27 2026): 44px photo buttons on every surface (compact kept for API compatibility).
  void compact;
  const btnSize = 44;
  const iconSize = 18;

  const handleSharePress = async (e: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    if (onShare) {
      await onShare();
      return;
    }
    const outcome = await shareListing({ id: listingId, title, neighborhood, priceLabel });
    if (outcome === 'copied') {
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleHidePress = (e: any) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    onHide?.();
  };

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]} pointerEvents="box-none">
      {copied ? (
        <View style={styles.copiedPill} pointerEvents="none" testID={shareTestID ? `${shareTestID}-copied` : undefined}>
          <Text style={styles.copiedText}>Copied!</Text>
        </View>
      ) : null}
      <Pressable
        onPress={handleSharePress}
        hitSlop={6}
        accessibilityRole="button"
        accessibilityLabel="Share listing"
        testID={shareTestID ?? `share-listing-${listingId}`}
        style={({ pressed }) => [
          styles.iconBtn,
          { width: btnSize, height: btnSize, borderRadius: btnSize / 2, opacity: pressed ? 0.85 : 1 },
        ]}
      >
        <Feather name="share-2" size={iconSize} color="#111111" />
      </Pressable>
      {onHide ? (
        <Pressable
          onPress={handleHidePress}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Hide listing"
          testID={hideTestID ?? `hide-listing-${listingId}`}
          style={({ pressed }) => [
            styles.iconBtn,
            { width: btnSize, height: btnSize, borderRadius: btnSize / 2, opacity: pressed ? 0.85 : 1 },
          ]}
        >
          <Feather name="eye-off" size={iconSize} color="#111111" />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    top: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    zIndex: 5,
  },
  wrapCompact: {
    top: 6,
    right: 6,
    gap: 4,
  },
  iconBtn: {
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderWidth: 1,
    borderColor: 'rgba(17,17,17,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 1px 4px rgba(17,17,17,0.14)', cursor: 'pointer' } as any)
      : {
          shadowColor: '#000',
          shadowOpacity: 0.14,
          shadowRadius: 4,
          shadowOffset: { width: 0, height: 1 },
          elevation: 2,
        }),
  },
  copiedPill: {
    backgroundColor: 'rgba(17,17,17,0.86)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  copiedText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});

export default ApartmentCardPhotoActions;
