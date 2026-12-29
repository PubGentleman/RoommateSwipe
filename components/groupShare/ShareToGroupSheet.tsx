/**
 * "Share to group" picker: lists the viewer's active roommate groups, shows a preview of the listing,
 * and sends it into that group's chat only after the confirm tap. With no groups it offers "Create a group".
 * Shared by mobile web, desktop web, native iOS and native Android.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, ScrollView, StyleSheet, ActivityIndicator, Platform, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { PrivateImage as Image } from '../PrivateImage';
import { useNavigation } from '@react-navigation/native';
import { palette } from '../../constants/tokens';
import { useAuth } from '../../contexts/AuthContext';
import { fetchSharedListings, getMyShareGroups, sendListingToGroup, type ShareGroup } from '../../services/groupListingShareService';
import { bedsLabel, placeLabel, priceLabel, type SharedListing } from '../../utils/groupListingShare';

const INK = '#111111';
const MUTED = '#5B5B66';
const LINE = '#E6E6EA';

export function ListingPreviewRow({ listing, listingId }: { listing: SharedListing | null; listingId: string }) {
  if (!listing) {
    return (
      <View style={s.preview} testID="share-listing-preview-missing">
        <View style={[s.previewImg, s.previewEmpty]}><Feather name="home" size={20} color={MUTED} /></View>
        <Text style={{ color: MUTED, fontSize: 14, flex: 1 }}>Listing {listingId ? '' : ''}details unavailable</Text>
      </View>
    );
  }
  return (
    <View style={s.preview} testID="share-listing-preview">
      {listing.photo ? <Image source={{ uri: listing.photo }} style={s.previewImg} resizeMode="cover" /> : <View style={[s.previewImg, s.previewEmpty]}><Feather name="home" size={20} color={MUTED} /></View>}
      <View style={{ flex: 1 }}>
        <Text style={s.previewPrice}>{priceLabel(listing.rent)}</Text>
        <Text style={s.previewTitle} numberOfLines={2}>{listing.title}</Text>
        <Text style={s.previewMeta} numberOfLines={1}>{[bedsLabel(listing.bedrooms), placeLabel(listing)].filter(Boolean).join(' · ')}</Text>
        {listing.availability !== 'available' ? <Text style={s.warn}>This listing is no longer available.</Text> : null}
      </View>
    </View>
  );
}

export function ShareToGroupSheet({
  visible, listingId, listing: given, onClose,
}: {
  visible: boolean;
  listingId: string | null;
  listing?: { id: string; title?: string | null; rent?: number | null; neighborhood?: string | null; city?: string | null } | null;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const wide = width >= 768;
  const [groups, setGroups] = useState<ShareGroup[] | null>(null);
  const [listing, setListing] = useState<SharedListing | null>(null);
  const [picked, setPicked] = useState<ShareGroup | null>(null);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setPicked(null); setDone(null); setError(null); setSending(false);
    setGroups(null);
    if (!user?.id) { setGroups([]); return; }
    getMyShareGroups(user.id).then(setGroups).catch(() => { setGroups([]); setError('Could not load your groups. Please try again.'); });
    if (listingId) {
      fetchSharedListings([listingId], user.id).then((m) => setListing(m[listingId.toLowerCase()] || null)).catch(() => setListing(null));
    }
  }, [visible, user?.id, listingId]);

  const send = async () => {
    if (!user?.id || !picked || !listingId || sending) return;
    setSending(true);
    setError(null);
    try {
      const payload = listing || given || { id: listingId };
      await sendListingToGroup(user.id, picked.id, { ...payload, id: listingId });
      setDone(picked.name);
    } catch (e: any) {
      setError(e?.message || 'Could not share this listing. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const createGroup = () => {
    onClose();
    try { navigation.navigate(Platform.OS === 'web' ? 'WebNewGroup' : 'CreateGroup'); } catch { /* no-op */ }
  };

  const openChat = () => {
    const gid = picked?.id;
    onClose();
    if (!gid) return;
    try {
      if (Platform.OS === 'web') navigation.navigate('WebMessages', { groupId: gid });
      else navigation.navigate('Chat', { conversationId: 'group-' + gid });
    } catch { /* no-op */ }
  };

  const unavailable = !!listing && listing.availability !== 'available';

  return (
    <Modal visible={visible} transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={onClose}>
      <Pressable style={[s.backdrop, wide && s.backdropWide]} onPress={onClose} accessibilityLabel="Close share to group">
        <Pressable style={[s.sheet, wide && s.sheetWide]} onPress={() => {}} testID="share-to-group-sheet">
          <View style={s.head}>
            <Text style={s.title}>{done ? 'Shared' : picked ? 'Send to ' + picked.name + '?' : 'Share to group'}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} style={s.close}>
              <Feather name="x" size={20} color={INK} />
            </Pressable>
          </View>

          {done ? (
            <View style={{ gap: 12 }} testID="share-to-group-done">
              <Text style={s.body}>This listing is now in the {done} chat, where everyone can open it and add it to the Shortlist.</Text>
              <Pressable style={s.primary} onPress={openChat} accessibilityRole="button" testID="share-to-group-open-chat">
                <Text style={s.primaryText}>Open group chat</Text>
              </Pressable>
              <Pressable style={s.secondary} onPress={onClose} accessibilityRole="button"><Text style={s.secondaryText}>Done</Text></Pressable>
            </View>
          ) : (
            <>
              {listingId ? <ListingPreviewRow listing={listing} listingId={listingId} /> : null}
              {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
              {groups === null ? (
                <ActivityIndicator color={palette.coral} style={{ marginVertical: 20 }} />
              ) : groups.length === 0 ? (
                <View style={{ gap: 12, marginTop: 8 }} testID="share-to-group-empty">
                  <Text style={s.body}>You're not in a roommate group yet. Create a group to share apartments with your roommates.</Text>
                  <Pressable style={s.primary} onPress={createGroup} accessibilityRole="button" testID="share-to-group-create">
                    <Text style={s.primaryText}>Create a group</Text>
                  </Pressable>
                </View>
              ) : picked ? (
                <View style={{ gap: 10, marginTop: 8 }} testID="share-to-group-confirm-step">
                  <Text style={s.body}>Everyone in {picked.name} will see this listing card in the group chat.</Text>
                  <Pressable style={[s.primary, (sending || unavailable) && { opacity: 0.5 }]} disabled={sending || unavailable} onPress={() => { void send(); }} accessibilityRole="button" testID="share-to-group-confirm">
                    <Text style={s.primaryText}>{sending ? 'Sending…' : 'Send to group chat'}</Text>
                  </Pressable>
                  <Pressable style={s.secondary} onPress={() => setPicked(null)} accessibilityRole="button" testID="share-to-group-back"><Text style={s.secondaryText}>Pick another group</Text></Pressable>
                </View>
              ) : (
                <ScrollView style={{ maxHeight: 320, marginTop: 8 }} testID="share-to-group-list">
                  <Text style={[s.body, { marginBottom: 8 }]}>Pick a group to share this listing with.</Text>
                  {groups.map((g) => (
                    <Pressable key={g.id} style={s.groupRow} onPress={() => setPicked(g)} accessibilityRole="button" accessibilityLabel={'Share with ' + g.name} testID={'share-to-group-option-' + g.id}>
                      <View style={s.groupIcon}><Feather name="users" size={16} color={INK} /></View>
                      <View style={{ flex: 1 }}>
                        <Text style={s.groupName} numberOfLines={1}>{g.name}</Text>
                        <Text style={s.groupMeta}>{g.memberCount} {g.memberCount === 1 ? 'member' : 'members'}</Text>
                      </View>
                      <Feather name="chevron-right" size={18} color={MUTED} />
                    </Pressable>
                  ))}
                </ScrollView>
              )}
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export const shareSheetStyles = StyleSheet.create({});

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'flex-end' },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 28, gap: 8 },
  sheetWide: { width: 460, maxWidth: '100%', borderRadius: 20 },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 },
  title: { fontSize: 18, fontWeight: '800', color: INK, flex: 1 },
  close: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { fontSize: 14, color: MUTED, lineHeight: 20 },
  error: { color: '#B91C1C', fontSize: 14, marginTop: 6 },
  warn: { color: '#B91C1C', fontSize: 13, marginTop: 2 },
  preview: { flexDirection: 'row', gap: 12, alignItems: 'center', padding: 10, borderRadius: 14, backgroundColor: '#F7F7F9', borderWidth: 1, borderColor: LINE },
  previewImg: { width: 72, height: 72, borderRadius: 10, backgroundColor: '#ECECF0' },
  previewEmpty: { alignItems: 'center', justifyContent: 'center' },
  previewPrice: { fontSize: 16, fontWeight: '800', color: INK },
  previewTitle: { fontSize: 14, fontWeight: '700', color: INK },
  previewMeta: { fontSize: 13, color: MUTED },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 10, borderRadius: 12, borderWidth: 1, borderColor: LINE, marginBottom: 8, minHeight: 56 },
  groupIcon: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#FFE9E6', alignItems: 'center', justifyContent: 'center' },
  groupName: { fontSize: 15, fontWeight: '700', color: INK },
  groupMeta: { fontSize: 13, color: MUTED },
  primary: { minHeight: 48, borderRadius: 14, backgroundColor: palette.coral, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  primaryText: { color: INK, fontWeight: '800', fontSize: 15 },
  secondary: { minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: LINE, alignItems: 'center', justifyContent: 'center' },
  secondaryText: { color: INK, fontWeight: '700', fontSize: 14 },
});

export default ShareToGroupSheet;
