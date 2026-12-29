/**
 * Heart / save picker (Dec 28 2026). Likes stay private by default.
 * When a renter in at least one active roommate group taps Save on a listing that isn't saved yet,
 * a small sheet offers "My saves" and each group. The last choice is preselected and remembered per user.
 * Choosing a group saves privately AND adds the listing to that group's Shortlist (a "yes" vote, the same
 * way the Shortlist already works; no chat message). With no groups, saving works exactly as before.
 * Also runs "Share all my likes with this group" (off by default, per member per group).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, Pressable, Modal, StyleSheet, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { palette } from '../../constants/tokens';
import { setGroupVote } from '../../services/groupFeaturesService';
import {
  MY_SAVES, autoShareGroupIdsFrom, getLastSaveTarget, getMyShareGroups, loadGroupSharePrefs, setLastSaveTarget, type ShareGroup,
} from '../../services/groupListingShareService';

export interface SaveChoice { target: string }

type Pending = {
  userId: string;
  listingId: string;
  groups: ShareGroup[];
  initial: string;
  performSave: () => Promise<void> | void;
  resolve: (saved: boolean) => void;
};

let opener: ((p: Pending) => void) | null = null;

/** Add a listing to a group's Shortlist (yes vote). */
export async function addListingToGroupShortlist(groupId: string, listingId: string, userId: string) {
  await setGroupVote(groupId, listingId, userId, 'yes');
}

/**
 * Call before saving. Returns:
 *  - { handled: false } when the sheet doesn't apply (no user, already saved, or no groups): caller saves as before.
 *  - { handled: true } when the sheet took over; the save happens when the renter picks.
 */
export async function requestSaveWithGroups(opts: {
  userId: string | null | undefined;
  listingId: string;
  wasSaved: boolean;
  performSave: () => Promise<void> | void;
}): Promise<{ handled: boolean; saved: boolean }> {
  const { userId, listingId, wasSaved } = opts;
  if (!userId || wasSaved || !opener) return { handled: false, saved: false };
  let groups: ShareGroup[] = [];
  try { groups = await getMyShareGroups(userId); } catch { groups = []; }
  if (!groups.length) return { handled: false, saved: false };
  let initial = MY_SAVES;
  try {
    const last = await getLastSaveTarget(userId);
    if (last === MY_SAVES || groups.some((g) => g.id === last)) initial = last;
  } catch { /* default */ }
  const open = opener;
  if (!open) return { handled: false, saved: false };
  const saved = await new Promise<boolean>((resolve) => {
    open({ userId, listingId, groups, initial, performSave: opts.performSave, resolve });
  });
  return { handled: true, saved };
}

/** After a save, copy it to groups where this member turned on "Share all my likes". */
export async function autoShareSaveToGroups(userId: string | null | undefined, listingId: string, skipGroupId?: string | null) {
  if (!userId) return;
  try {
    const groups = await getMyShareGroups(userId);
    if (!groups.length) return;
    const prefs = await loadGroupSharePrefs(userId);
    const targets = autoShareGroupIdsFrom(prefs, groups.map((g) => g.id)).filter((g) => g !== skipGroupId);
    for (const g of targets) {
      try { await addListingToGroupShortlist(g, listingId, userId); } catch { /* keep saving private if a group fails */ }
    }
  } catch { /* never block saving */ }
}

/**
 * Wrap an existing save toggle. Resolves true when the listing was saved (or unsaved), false when the
 * renter cancelled the destination sheet. isSaved tells whether the listing is currently saved.
 * Use in place of the plain toggle on cards, detail pages and saved pages.
 */
export async function saveWithGroupChoice(opts: {
  userId: string | null | undefined;
  listingId: string;
  isSaved: boolean;
  toggle: () => Promise<void> | void;
}) {
  if (opts.isSaved) { await opts.toggle(); return; }
  const r = await requestSaveWithGroups({ userId: opts.userId, listingId: opts.listingId, wasSaved: false, performSave: opts.toggle });
  if (r.handled) return r.saved;
  await opts.toggle();
  await autoShareSaveToGroups(opts.userId, opts.listingId);
  return true;
}

export function SaveDestinationHost() {
  const [pending, setPending] = useState<Pending | null>(null);
  const [choiceState, setChoice] = useState<string>(MY_SAVES);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { width } = useWindowDimensions();
  const wide = width >= 768;

  useEffect(() => {
    opener = (p) => { setPending(p); setChoice(p.initial); setError(null); setBusy(false); };
    return () => { opener = null; };
  }, []);

  const close = useCallback((saved: boolean) => {
    setPending((p) => { p?.resolve(saved); return null; });
    setBusy(false);
  }, []);

  const confirm = async (pick?: string) => {
    if (!pending || busy) return;
    const chosen = pick ?? choiceState;
    setBusy(true);
    setError(null);
    try {
      await pending.performSave();
      if (chosen !== MY_SAVES) await addListingToGroupShortlist(chosen, pending.listingId, pending.userId);
      await autoShareSaveToGroups(pending.userId, pending.listingId, chosen !== MY_SAVES ? chosen : null);
      try { await setLastSaveTarget(pending.userId, chosen); } catch { /* remembering is best effort */ }
      close(true);
    } catch (e: any) {
      setError(e?.message || 'Could not save right now. Please try again.');
      setBusy(false);
    }
  };

  if (!pending) return null;
  const options = [
    { id: MY_SAVES, name: 'My saves', sub: 'Only you can see it' },
    ...pending.groups.map((g) => ({ id: g.id, name: g.name, sub: "Also add to this group's Shortlist" })),
  ];

  return (
    <Modal visible transparent animationType={wide ? 'fade' : 'slide'} onRequestClose={() => close(false)}>
      <Pressable style={[s.backdrop, wide && s.backdropWide]} onPress={() => close(false)} accessibilityLabel="Close save options">
        <Pressable style={[s.sheet, wide && s.sheetWide]} onPress={() => {}} testID="save-destination-sheet">
          <Text style={s.title}>Save to</Text>
          <Text style={s.sub}>Tap one to save. Your saves stay private unless you pick a group.</Text>
          {options.map((o) => {
            const on = choiceState === o.id;
            return (
              <Pressable key={o.id} style={[s.row, on && s.rowOn]} onPress={() => { setChoice(o.id); void confirm(o.id); }} accessibilityRole="radio" accessibilityState={{ selected: on }} testID={'save-destination-' + (o.id === MY_SAVES ? 'my-saves' : o.id)}>
                <Feather name={o.id === MY_SAVES ? 'bookmark' : 'users'} size={18} color={INK} />
                <View style={{ flex: 1 }}>
                  <Text style={s.rowTitle} numberOfLines={1}>{o.name}</Text>
                  <Text style={s.rowSub}>{o.sub}</Text>
                </View>
                <View style={[s.radio, on && s.radioOn]}>{on ? <Feather name="check" size={14} color={INK} /> : null}</View>
              </Pressable>
            );
          })}
          {error ? <Text style={s.error} accessibilityRole="alert">{error}</Text> : null}
          {busy ? <Text style={s.sub} accessibilityLiveRegion="polite">Saving…</Text> : null}
          <Pressable style={s.cancel} onPress={() => close(false)} accessibilityRole="button" testID="save-destination-cancel"><Text style={s.cancelText}>Cancel</Text></Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const INK = '#111111';
const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'flex-end' },
  backdropWide: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 28, gap: 8 },
  sheetWide: { width: 440, maxWidth: '100%', borderRadius: 20 },
  title: { fontSize: 18, fontWeight: '800', color: INK },
  sub: { fontSize: 14, color: '#5B5B66', marginBottom: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#E6E6EA', minHeight: 60 },
  rowOn: { borderColor: palette.coral, backgroundColor: '#FFF4F2' },
  rowTitle: { fontSize: 15, fontWeight: '700', color: INK },
  rowSub: { fontSize: 13, color: '#5B5B66' },
  radio: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#CFCFD6', alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: palette.coral, backgroundColor: palette.coral },
  error: { color: '#B91C1C', fontSize: 14 },
  primary: { minHeight: 48, borderRadius: 14, backgroundColor: palette.coral, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  primaryText: { color: INK, fontWeight: '800', fontSize: 15 },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { color: INK, fontWeight: '700', fontSize: 14 },
});

export default SaveDestinationHost;
