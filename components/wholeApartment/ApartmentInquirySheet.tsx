/**
 * "Request a tour" / "Message host" for a WHOLE apartment (web and phone). The renter picks 1-3 times (New York time),
 * ticks what to share, adds a note. The server builds the host's summary from the renter's own profile using only the
 * ticked items (draft 161). No score, no screening, no fee.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, Modal, Platform } from 'react-native';
import { Chip, Btn, Label, Hint, DARK, type Palette } from './ui';
import { fetchMyProfileRow } from '../../lib/publicColumns';
import { sendApartmentInquiry } from '../../services/apartmentInquiryService';
import { DraftWithPiButton, fillIfComposerEmpty } from '../pi/DraftWithPiButton';
import {
  SHARE_ITEMS, TOUR_SLOTS, nextNyDates, nyDayLabel, nyLocalToIso, fmtTourTime, sharePreview, type ShareChoice,
} from '../../utils/wholeApartment';
import { listListingTourSlots, bookListingTourSlot } from '../../services/tourAvailabilityService';
import { groupSlotsByDate, tourTypeChoices, type OpenSlot } from '../../utils/tourAvailability';
import { takeTourRequestPrefill } from '../../utils/tourRequestPrefill';

export interface InquirySent { inquiryId: string; matchId: string; kind: 'tour' | 'message'; upgraded: boolean }

export default function ApartmentInquirySheet({
  visible, initialKind = 'tour', listingId, listingTitle, p, onClose, onSent, onOpenPrefs, inline = false,
}: {
  visible: boolean; initialKind?: 'tour' | 'message'; listingId: string; listingTitle?: string | null; p: Palette;
  onClose: () => void; onSent: (r: InquirySent) => void; onOpenPrefs?: () => void; inline?: boolean;
}) {
  const [kind, setKind] = useState<'tour' | 'message'>(initialKind);
  const [profile, setProfile] = useState<any>(null);
  const [share, setShare] = useState<ShareChoice>({ move_in: true, household: true, pets: true, budget: false });
  const [day, setDay] = useState<string | null>(null);
  const [times, setTimes] = useState<string[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const days = useMemo(() => nextNyDates(14), [visible]);
  // Host's published open tour times (empty when the host has not set any, or the feature is not live yet).
  const [openSlots, setOpenSlots] = useState<OpenSlot[]>([]);
  const [pickedSlot, setPickedSlot] = useState<string | null>(null);
  const [slotType, setSlotType] = useState<'in_person' | 'virtual'>('in_person');
  const [prefilledByPi, setPrefilledByPi] = useState(false);
  const slotGroups = useMemo(() => groupSlotsByDate(openSlots), [openSlots]);

  useEffect(() => {
    if (!visible) return;
    setKind(initialKind); setError(null); setTimes([]); setDay(null); setNote('');
    setPickedSlot(null); setPrefilledByPi(false);
    // Pi / Grok prefill: fills the listing's tour request in, but never sends it. The renter taps Send.
    const pre = initialKind === 'tour' ? takeTourRequestPrefill(listingId) : null;
    if (pre && pre.proposedTimes.length) {
      setTimes(pre.proposedTimes.slice(0, 3));
      if (pre.note) setNote(pre.note);
      setPrefilledByPi(true);
    }
    listListingTourSlots(listingId, 14).then((r) => setOpenSlots(r.slots)).catch(() => setOpenSlots([]));
    fetchMyProfileRow().then((r: any) => setProfile(r?.data ?? null)).catch(() => setProfile(null));
  }, [visible, initialKind]);

  const toggleSlot = (slot: string) => {
    if (!day) return;
    setPickedSlot(null);
    const iso = nyLocalToIso(day, slot);
    if (!iso) return;
    if (times.includes(iso)) { setTimes(times.filter((t) => t !== iso)); return; }
    if (times.length >= 3) { setError('Pick up to 3 times.'); return; }
    setError(null);
    setTimes([...times, iso].sort());
  };

  const preview = sharePreview(profile, share);
  const canSend = kind === 'message' ? note.trim().length > 0 : (times.length > 0 || !!pickedSlot);

  const send = async () => {
    setBusy(true); setError(null);
    try {
      if (kind === 'tour' && pickedSlot) {
        // Open-slot request: still a request. The host accepts it before the tour is confirmed.
        const b = await bookListingTourSlot({ listingId, slotStartIso: pickedSlot, tourType: slotType, note, share });
        onSent({ inquiryId: b.inquiryId, matchId: b.matchId, kind, upgraded: false });
        return;
      }
      const r = await sendApartmentInquiry({ listingId, kind, times, note, share });
      onSent({ inquiryId: r.inquiryId, matchId: r.matchId, kind, upgraded: r.upgraded });
    } catch (e: any) {
      setError(e?.message || 'Could not send. Please try again.');
    } finally { setBusy(false); }
  };

  if (!visible) return null;
  const now = Date.now();
  const content = (
      <View style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: Platform.OS === 'web' ? 'center' : 'flex-end', alignItems: 'center', ...(inline ? { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 110 } : {}) }}>
        <View style={{ width: '100%', maxWidth: 560, maxHeight: '92%', backgroundColor: p.card, borderTopLeftRadius: 20, borderTopRightRadius: 20,
          borderBottomLeftRadius: Platform.OS === 'web' ? 20 : 0, borderBottomRightRadius: Platform.OS === 'web' ? 20 : 0 }}>
          <ScrollView contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ color: p.ink, fontSize: 20, fontWeight: '800', flex: 1 }} numberOfLines={2}>
                {kind === 'tour' ? 'Request a tour' : 'Message host'}{listingTitle ? ` · ${listingTitle}` : ''}
              </Text>
              <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ padding: 8 }}>
                <Text style={{ color: p.muted, fontSize: 22 }}>×</Text>
              </Pressable>
            </View>

            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Chip p={p} label="Request a tour" on={kind === 'tour'} onPress={() => setKind('tour')} testID="inq-kind-tour" />
              <Chip p={p} label="Message host" on={kind === 'message'} onPress={() => setKind('message')} testID="inq-kind-message" />
            </View>

            {kind === 'tour' ? (
              <View style={{ gap: 10 }}>
                {prefilledByPi ? (
                  <View style={{ backgroundColor: p.bg, borderRadius: 10, padding: 10 }} testID="inq-pi-prefill">
                    <Text style={{ color: p.ink, fontSize: 13 }}>Pi filled this in for you. Check the time, then tap Send tour request.</Text>
                  </View>
                ) : null}
                {openSlots.length ? (
                  <View style={{ gap: 8 }} testID="inq-open-slots">
                    <Label p={p}>Host's open tour times</Label>
                    <Hint p={p}>New York time. Pick one to ask for it. The host accepts it to confirm the tour.</Hint>
                    {slotGroups.map((g) => (
                      <View key={g.date} style={{ gap: 6 }}>
                        <Text style={{ color: p.ink2, fontSize: 12, fontWeight: '700' }}>{nyDayLabel(g.date)}</Text>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                          {g.slots.map((sl) => (
                            <Chip key={sl.startIso} p={p} label={fmtTourTime(sl.startIso).replace(/^\w+, /, '').replace(/ ET$/, '')}
                              on={pickedSlot === sl.startIso}
                              onPress={() => {
                                const next = pickedSlot === sl.startIso ? null : sl.startIso;
                                setPickedSlot(next);
                                if (next) { setTimes([]); setSlotType(tourTypeChoices(sl.tourType)[0]); }
                              }}
                              testID={`inq-open-slot-${sl.startIso}`} />
                          ))}
                        </View>
                      </View>
                    ))}
                    {pickedSlot && (() => {
                      const sl = openSlots.find((x) => x.startIso === pickedSlot);
                      const choices = sl ? tourTypeChoices(sl.tourType) : [];
                      return choices.length > 1 ? (
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Chip p={p} label="In person" on={slotType === 'in_person'} onPress={() => setSlotType('in_person')} />
                          <Chip p={p} label="Virtual" on={slotType === 'virtual'} onPress={() => setSlotType('virtual')} />
                        </View>
                      ) : choices.length === 1 ? <Hint p={p}>{choices[0] === 'virtual' ? 'Virtual tour (video call)' : 'In-person tour'}</Hint> : null;
                    })()}
                  </View>
                ) : null}
                <Label p={p}>{openSlots.length ? 'Or pick 1 to 3 times that work for you' : 'Pick 1 to 3 times that work for you'}</Label>
                <Hint p={p}>New York time. The host confirms one or suggests another.</Hint>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                  {days.map((d) => <Chip key={d} p={p} label={nyDayLabel(d)} on={day === d} onPress={() => setDay(d)} testID={`inq-day-${d}`} />)}
                </ScrollView>
                {day ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {TOUR_SLOTS.map((s) => {
                      const iso = nyLocalToIso(day, s.key)!;
                      const tooSoon = new Date(iso).getTime() < now + 3600000;
                      return <Chip key={s.key} p={p} label={s.label} on={times.includes(iso)} disabled={tooSoon} onPress={() => toggleSlot(s.key)} testID={`inq-slot-${s.key}`} />;
                    })}
                  </View>
                ) : <Hint p={p}>Choose a day first.</Hint>}
                {times.length ? (
                  <View style={{ gap: 6 }}>
                    {times.map((t) => (
                      <View key={t} style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: p.line, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 }}>
                        <Text style={{ color: p.ink }}>{fmtTourTime(t)}</Text>
                        <Pressable onPress={() => setTimes(times.filter((x) => x !== t))} accessibilityRole="button" accessibilityLabel={`Remove ${fmtTourTime(t)}`}>
                          <Text style={{ color: p.muted, fontWeight: '700' }}>Remove</Text>
                        </Pressable>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={{ gap: 8 }}>
              <Label p={p}>What the host sees about you</Label>
              <Hint p={p}>Your name (first name and last initial) is always shown, as in any message. Tick anything else you want to share.</Hint>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {SHARE_ITEMS.map((it) => (
                  <Chip key={it.key} p={p} label={`${share[it.key] ? '✓ ' : ''}${it.label}`} on={share[it.key]} onPress={() => setShare({ ...share, [it.key]: !share[it.key] })} testID={`inq-share-${it.key}`} />
                ))}
              </View>
              {preview.length ? (
                <View style={{ backgroundColor: p.bg, borderRadius: 10, padding: 10, gap: 2 }}>
                  {preview.map((l) => <Text key={l} style={{ color: p.ink2, fontSize: 13 }}>{l}</Text>)}
                </View>
              ) : (
                <Hint p={p}>
                  {profile ? 'Nothing else will be shared.' : ''}
                </Hint>
              )}
              {onOpenPrefs && profile && (!profile.move_in_date || !profile.household_size) ? (
                <Pressable onPress={onOpenPrefs} accessibilityRole="link"><Text style={{ color: p.primary, fontSize: 13, fontWeight: '700' }}>Add your move-in date and household size</Text></Pressable>
              ) : null}
            </View>

            <View style={{ gap: 6 }}>
              <Label p={p}>{kind === 'message' ? 'Your message' : 'Note (optional)'}</Label>
              <TextInput value={note} onChangeText={(v) => setNote(v.slice(0, 500))} multiline placeholder={kind === 'message' ? 'Hi! Is the apartment still available?' : 'Anything the host should know'}
                placeholderTextColor={p.muted} accessibilityLabel={kind === 'message' ? 'Your message' : 'Note'} testID="inq-note"
                style={{ minHeight: 80, borderWidth: 1, borderColor: p.line, borderRadius: 10, padding: 10, color: p.ink, textAlignVertical: 'top' } as any} />
              <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
                <Hint p={p}>{note.length}/500</Hint>
              </View>
              <View style={{ width: '100%', alignSelf: 'stretch' }}>
                <DraftWithPiButton
                  key={listingId}
                  visible={visible}
                  kind="host"
                  value={note}
                  myProfile={profile}
                  listing={{ title: listingTitle ?? null }}
                  onPrefill={(text: string) => fillIfComposerEmpty(setNote, text.slice(0, 500))}
                  noteTheme={{ isDark: p.bg === DARK.bg, muted: p.muted }}
                />
              </View>
            </View>

            {error ? <Text style={{ color: p.danger, fontWeight: '600' }} accessibilityLiveRegion="polite">{error}</Text> : null}

            <Btn p={p} label={busy ? 'Sending…' : kind === 'tour' ? (pickedSlot ? `Send tour request · ${fmtTourTime(pickedSlot)}` : `Send tour request${times.length ? ` (${times.length})` : ''}`) : 'Send message'} onPress={send}
              busy={busy} disabled={!canSend} testID="inq-send" />
            <Hint p={p} style={{ textAlign: 'center' }}>
              Free. Rhome never charges renters to contact hosts, and doesn't run credit or background checks. It goes to your Messages too.
            </Hint>
          </ScrollView>
        </View>
      </View>
  );

  if (inline) {
    return content;
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      {content}
    </Modal>
  );
}
