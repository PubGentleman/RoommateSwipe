import { DeckToastMessage } from './DeckToast';
import React, { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, Share, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { PrivateRNImage as Image } from '../PrivateImage';
import { ReportBlockSheet } from '../ReportBlockSheet';
import { ReportBlockModal } from '../ReportBlockModal';
import { useAuth } from '../../contexts/AuthContext';
import { blockUser, reportGroup } from '../../services/moderationService';
import type { DeckProfileMenuItem } from './SharedDeckCard';
import { deckPanelStyles } from './DeckPanels';

export interface DeckSafetyTarget {
  id: string;
  name: string;
  kind: 'user' | 'group';
  blockUserIds?: string[];
}

export async function shareDeckItem(name: string, id: string, kind: 'user' | 'group' = 'user'): Promise<'shared' | 'copied' | 'failed'> {
  const url = kind === 'user' ? 'https://rhomeapp.io/roommate/' + encodeURIComponent(id) : 'https://rhomeapp.io/groups';
  const message = name + ' on Rhome: ' + url;
  try {
    if (Platform.OS === 'web') {
      const nav: any = typeof navigator !== 'undefined' ? navigator : null;
      if (nav?.share) {
        try { await nav.share({ title: name + ' on Rhome', text: name + ' on Rhome', url }); return 'shared'; }
        catch (e: any) { if (e?.name === 'AbortError') return 'shared'; }
      }
      if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(url); return 'copied'; }
      return 'failed';
    }
    await Share.share({ message });
    return 'shared';
  } catch { return 'failed'; }
}

/** Share, Report and Block for one profile. Render overlay inside that profile's modal. */
export function useDeckProfileMenu(target: DeckSafetyTarget | null, userId: string | null | undefined, onBlocked: (target: DeckSafetyTarget) => void, extra: DeckProfileMenuItem[] = []) {
  const { user: authUser, reportUser: reportViaAuth } = useAuth();
  const [step, setStep] = useState<'report' | 'confirmBlock' | 'groupBlock' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const targetKey = target ? target.kind + ':' + target.id : '';
  useEffect(() => { setStep(null); setNotice(null); }, [targetKey]);

  const menuItems: DeckProfileMenuItem[] = target ? [
    ...extra,
    {
      key: 'share', label: 'Share', testID: 'deck-profile-share',
      onPress: () => {
        void shareDeckItem(target.name, target.id, target.kind).then((r) => {
          if (r === 'copied') setNotice('Link copied.');
          else if (r === 'failed') setNotice('Could not share this profile.');
        });
      },
    },
    { key: 'report', label: 'Report', testID: 'deck-profile-report', onPress: () => setStep('report') },
    ...(target.kind === 'user' || (target.blockUserIds || []).some((id) => id !== userId) ? [{
      key: 'block', label: 'Block', testID: 'deck-profile-block',
      onPress: () => setStep(target.kind === 'group' ? 'groupBlock' as const : 'confirmBlock' as const),
    }] : []),
  ] : [];

  const block = async () => {
    if (!target) return;
    if (!userId) throw new Error('Sign in to block this account.');
    const ids = target.kind === 'user' ? [target.id] : (target.blockUserIds || []).filter((id) => id !== userId);
    for (const id of Array.from(new Set(ids))) await blockUser(userId, id);
    onBlocked(target);
  };
  const completeBlock = async () => {
    await block();
    setStep(null);
  };

  const overlay = target ? (
    <>
      {notice && step !== 'groupBlock' ? <DeckToastMessage message={notice} testID="deck-profile-notice" /> : null}
      {step === 'report' ? (
        <ReportBlockModal
          key={targetKey + step}
          visible
          onClose={() => setStep(null)}
          userName={target.name}
          type={target.kind}
          onReport={async (reason) => {
            if (!userId || !authUser || String(authUser.id) !== String(userId)) throw new Error('Sign in to report.');
            if (target.kind === 'group') await reportGroup(userId, target.id, reason);
            else await reportViaAuth(target.id, reason);
          }}
        />
      ) : null}
      {step === 'confirmBlock' ? (
        <ReportBlockSheet
          key={targetKey + step}
          visible
          initialStep={step}
          onClose={() => setStep(null)}
          userName={target.name}
          type={target.kind}
          onReport={async (reason, details) => {
            if (!userId) throw new Error('Sign in to report.');
            if (target.kind === 'group') await reportGroup(userId, target.id, reason, details);
            else await reportViaAuth(target.id, reason);
          }}
          onBlock={target.kind === 'user' ? completeBlock : undefined}
        />
      ) : null}
      {step === 'groupBlock' ? (
        <View style={s.scrim}>
          <View style={s.confirm} accessibilityViewIsModal>
            <Text style={s.title}>{'Block members of ' + target.name + '?'}</Text>
            <Text style={deckPanelStyles.text}>You won't see these members, and they won't be able to contact you.</Text>
            {notice ? <Text style={deckPanelStyles.text}>{notice}</Text> : null}
            <View style={s.foot}>
              <Pressable accessibilityRole="button" style={s.cancel} disabled={busy} onPress={() => setStep(null)}><Text style={s.cancelText}>Cancel</Text></Pressable>
              <Pressable accessibilityRole="button" style={s.primary} disabled={busy} onPress={() => {
                setBusy(true);
                void completeBlock().catch(() => setNotice('Could not block all members. Try again.')).finally(() => setBusy(false));
              }}><Text style={s.primaryText}>Block</Text></Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </>
  ) : null;
  return { menuItems, overlay, active: step !== null };
}

export interface DeckListingChoice {
  id: string;
  title: string;
  neighborhood: string;
  rent: number;
  photo: string | null;
  openRooms?: number;
  match?: number | null;
}

function ChoiceContent({ name, options, onCancel, onConfirm }: {
  name: string;
  options: DeckListingChoice[];
  onCancel: () => void;
  onConfirm: (id: string) => void;
}) {
  const [selected, setSelected] = useState(options[0]?.id || '');
  const [sent, setSent] = useState(false);
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const desktop = Platform.OS === 'web' && width >= 1024;
  return (
    <View style={[s.backdrop, desktop && { justifyContent: 'center', alignItems: 'center' }]}>
      <View style={[s.sheet, desktop ? { width: 460, borderRadius: 20, maxWidth: '92%' } : { paddingBottom: insets.bottom }]} testID="deck-choose-listing-sheet" accessibilityViewIsModal>
        {!desktop ? <View style={s.grab} /> : null}
        <View style={s.head}>
          <Text style={[s.title, { flex: 1 }]} accessibilityRole="header">{'Choose a listing for ' + name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onCancel} style={s.cancel}><Feather name="x" size={22} color="#111111" /></Pressable>
        </View>
        <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ padding: 16, gap: 18 }}>
          <Text style={deckPanelStyles.text}>{name + ' fits ' + options.length + ' of your active listings. Pick which room this like is for.'}</Text>
          {options.map((o) => (
            <Pressable key={o.id} accessibilityRole="radio" accessibilityState={{ checked: selected === o.id }}
              testID={'deck-choose-listing-' + o.id} onPress={() => setSelected(o.id)}
              style={[s.option, selected === o.id && { borderColor: '#111111', backgroundColor: '#FFF1EF' }]}>
              {o.photo ? <Image source={{ uri: o.photo }} style={s.thumb} resizeMode="cover" /> : (
                <View style={[s.thumb, { backgroundColor: '#F2F3F5', alignItems: 'center', justifyContent: 'center' }]}><Feather name="home" size={20} color="#111111" /></View>
              )}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={s.optionTitle}>{o.title}</Text>
                <Text style={[deckPanelStyles.text, { color: '#5F6368' }]}>
                  {[o.rent > 0 ? '$' + o.rent.toLocaleString() + '/mo' : null,
                    o.openRooms ? pluralRooms(o.openRooms) + ' open' : null,
                    o.match != null ? o.match + '% match' : null].filter(Boolean).join(' · ')}
                </Text>
              </View>
              {selected === o.id ? <Feather name="check" size={20} color="#111111" /> : null}
            </Pressable>
          ))}
        </ScrollView>
        <View style={s.foot}>
          <Pressable accessibilityRole="button" style={s.cancel} onPress={onCancel}><Text style={s.cancelText}>Cancel</Text></Pressable>
          <Pressable accessibilityRole="button" testID="deck-choose-listing-confirm" disabled={!selected || sent} style={s.primary}
            onPress={() => { if (!selected || sent) return; setSent(true); onConfirm(selected); }}>
            <Text style={s.primaryText}>Send private like</Text>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

export function DeckChooseListing({ visible, ...props }: {
  visible: boolean;
  name: string;
  options: DeckListingChoice[];
  onCancel: () => void;
  onConfirm: (id: string) => void;
}) {
  return (
    <Modal visible={visible && props.options.length > 0} transparent animationType="fade" onRequestClose={props.onCancel}>
      {visible ? <ChoiceContent {...props} /> : null}
    </Modal>
  );
}

export function pluralRooms(n: number) { return n + (n === 1 ? ' room' : ' rooms'); }

export function listingRoomCount(l: any): number {
  const explicit = Number(l?.open_rooms ?? l?.available_rooms ?? l?.rooms_available ?? l?.openRooms ?? 0);
  if (explicit > 0) return explicit;
  if (l?.room_type === 'room' || l?.room_type === 'shared_room' || l?.listing_type === 'room') return 1;
  const beds = Number(l?.bedrooms ?? l?.total_bedrooms ?? 0);
  return beds > 0 ? beds : 1;
}

const font = Platform.OS === 'web' ? "'Inter', system-ui, sans-serif" : 'Inter';
const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'flex-end' },
  sheet: { width: '100%', maxHeight: '92%', backgroundColor: '#FFFFFF', borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  grab: { width: 40, height: 4, borderRadius: 2, backgroundColor: 'rgba(17,17,17,0.18)', alignSelf: 'center', marginTop: 10 },
  head: { paddingVertical: 12, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: 'rgba(17,17,17,0.08)', flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontFamily: Platform.OS === 'web' ? "'Plus Jakarta Sans', Inter, system-ui, sans-serif" : undefined, fontSize: 20, fontWeight: '800', color: '#111111' },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: 1.5, borderColor: 'rgba(17,17,17,0.16)', backgroundColor: '#FFFFFF' },
  thumb: { width: 54, height: 54, borderRadius: 10 },
  optionTitle: { fontFamily: font, fontSize: 15, fontWeight: '700', color: '#111111' },
  foot: { padding: 12, borderTopWidth: 1, borderTopColor: 'rgba(17,17,17,0.08)', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  cancel: { minHeight: 44, minWidth: 44, paddingHorizontal: 8, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontFamily: font, color: '#C62F28', fontSize: 15, fontWeight: '700' },
  primary: { minHeight: 48, paddingHorizontal: 22, borderRadius: 999, backgroundColor: '#FF5A4A', alignItems: 'center', justifyContent: 'center' },
  primaryText: { fontFamily: font, color: '#111111', fontSize: 15, fontWeight: '700' },
  scrim: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(17,17,17,0.45)', alignItems: 'center', justifyContent: 'center', padding: 16, zIndex: 50 },
  confirm: { width: '100%', maxWidth: 440, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, gap: 12 },
});
