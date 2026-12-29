/**
 * Places card "Copy link" action (A1 cards are layout-locked, so Share to group lives behind the existing
 * Copy link action instead of adding a button). Signed-in renters get a small sheet: "Copy link" (same as
 * before) or "Share to group". Signed-out visitors keep the plain one-tap copy.
 * Shared by mobile web, desktop web, native iOS and native Android.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette } from '../../constants/tokens';
import { useAuth } from '../../contexts/AuthContext';
import { copyListingLink } from '../listingDetail/A1ApartmentCard';
import { ShareToGroupSheet } from './ShareToGroupSheet';

type Listing = { id: string; title?: string | null; rent?: number | null; neighborhood?: string | null; city?: string | null };
type Opener = (l: Listing) => void;
let opener: Opener | null = null;

/** Returns a handler for A1ApartmentCard.onCopyLink, or undefined when signed out (plain copy). */
export function useCardCopyLinkMenu(): ((listing: Listing) => void) | undefined {
  const { user } = useAuth() as any;
  if (!user?.id) return undefined;
  return (listing: Listing) => { if (opener) opener(listing); else void copyListingLink(listing.id); };
}

export function CardShareMenuHost() {
  const [listing, setListing] = useState<Listing | null>(null);
  const [groupOpen, setGroupOpen] = useState<Listing | null>(null);
  const [copied, setCopied] = useState(false);
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  useEffect(() => {
    opener = (l) => { setCopied(false); setListing(l); };
    return () => { opener = null; };
  }, []);
  return (
    <>
      {listing ? (
        <Modal visible transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={() => setListing(null)}>
          <Pressable style={[s.backdrop, wide && s.backdropWide]} onPress={() => setListing(null)} accessibilityLabel="Close share options">
            <Pressable style={[s.sheet, wide && s.sheetWide]} onPress={() => {}} testID="card-share-menu">
              <Text style={s.title} numberOfLines={1}>{listing.title || 'Share this apartment'}</Text>
              <Pressable
                style={s.row}
                onPress={async () => { const ok = await copyListingLink(listing.id); setCopied(ok); setTimeout(() => setListing(null), 700); }}
                accessibilityRole="button"
                accessibilityLabel="Copy link"
                testID="card-share-menu-copy"
              >
                <Feather name={copied ? 'check' : 'link'} size={18} color={INK} />
                <Text style={s.rowText}>{copied ? 'Link copied' : 'Copy link'}</Text>
              </Pressable>
              <Pressable
                style={s.row}
                onPress={() => { setGroupOpen(listing); setListing(null); }}
                accessibilityRole="button"
                accessibilityLabel="Share to group"
                testID="card-share-menu-group"
              >
                <Feather name="users" size={18} color={INK} />
                <Text style={s.rowText}>Share to group</Text>
              </Pressable>
              <Pressable style={s.cancel} onPress={() => setListing(null)} accessibilityRole="button"><Text style={s.cancelText}>Cancel</Text></Pressable>
            </Pressable>
          </Pressable>
        </Modal>
      ) : null}
      {groupOpen ? (
        <ShareToGroupSheet visible listingId={groupOpen.id} listing={groupOpen} onClose={() => setGroupOpen(null)} />
      ) : null}
    </>
  );
}

const INK = '#111111';
const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'flex-end' },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 28, gap: 8 },
  sheetWide: { width: 420, maxWidth: '100%', borderRadius: 20 },
  title: { fontSize: 17, fontWeight: '800', color: INK, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: '#E6E6EA', minHeight: 52 },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: INK, fontWeight: '700', fontSize: 14 },
  rowText: { fontSize: 15, fontWeight: '700', color: INK },
});
void palette;
export default CardShareMenuHost;
