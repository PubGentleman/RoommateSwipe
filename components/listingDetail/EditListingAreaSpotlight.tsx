import React, { useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { getListing, mapListingToProperty } from '../../services/listingService';
import { HostAreaSpotlightEditor } from './HostAreaSpotlightEditor';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, SpotlightBadge, TAP } from './BatchPrimitives';

/** Entry point to the Area Spotlight editor from Edit listing. */
export function EditListingAreaSpotlight({ listingId, isDark }: { listingId: string; isDark?: boolean }) {
  const P = apartmentDetailD3(!!isDark);
  const [open, setOpen] = useState(false);
  const [listing, setListing] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const toggle = async () => {
    if (open) { setOpen(false); return; }
    setOpen(true);
    if (listing) return;
    setBusy(true); setFailed(false);
    try {
      const row = await getListing(listingId);
      if (row) setListing(mapListingToProperty(row)); else setFailed(true);
    } catch { setFailed(true); } finally { setBusy(false); }
  };
  return (
    <View style={{ marginVertical: 16, gap: 12 }} testID="edit-listing-area-spotlight">
      <Pressable onPress={toggle} accessibilityRole="button" accessibilityLabel="Review Area Spotlight and neighborhood note" accessibilityState={{ expanded: open }}
        style={{ minHeight: TAP + 8, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: P.border, backgroundColor: P.card }}>
        <SpotlightBadge />
        <Text style={{ ...BODY, flex: 1, minWidth: 140, fontSize: 15, fontWeight: '700', color: P.ink }}>Review Area Spotlight and neighborhood note</Text>
        <BatchIcon name={open ? 'up' : 'down'} size={18} color={P.ink} />
      </Pressable>
      {open && busy ? <ActivityIndicator color={P.coral} /> : null}
      {open && failed ? <Text style={{ ...BODY, fontSize: 14, color: P.link }}>Could not load your Area Spotlight. Close and try again.</Text> : null}
      {open && listing ? <HostAreaSpotlightEditor listing={listing} hostName={listing.hostName} isDark={isDark} /> : null}
    </View>
  );
}
