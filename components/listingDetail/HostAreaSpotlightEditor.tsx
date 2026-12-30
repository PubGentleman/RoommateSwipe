import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { apartmentDetailD3 } from './apartmentDetailD3';
import { BatchIcon } from './BatchIcons';
import { BODY, BatchCard, DISPLAY, SpotlightBadge, TAP, ripple } from './BatchPrimitives';
import { AreaSpotlightView } from './AreaSpotlightCard';
import { PI_DRAFT_COPY } from '../../constants/piDraftCopy';
import { HOST_NOTE_MAX, WRITEUP_MAX, buildAreaSpotlight, clampHostNote, cleanSpotlightText, spotlightCopyProblem, spotlightPoint, type SpotlightListing, type SpotlightPoi, type StoredSpotlight } from '../../utils/areaSpotlight';
import { fetchHostSpotlight, fetchSpotlightPlaces, saveHostSpotlight } from '../../services/areaSpotlightService';

export function HostAreaSpotlightEditor({ listing, hostName, desktop = false, isDark = false }: { listing: SpotlightListing; hostName?: string | null; desktop?: boolean; isDark?: boolean }) {
  const P = apartmentDetailD3(isDark);
  const point = spotlightPoint(listing);
  const lat = point?.lat, lng = point?.lng;
  const [places, setPlaces] = useState<SpotlightPoi[]>([]);
  const [loading, setLoading] = useState(true);
  const [stored, setStored] = useState<StoredSpotlight | null>(null);
  const [note, setNote] = useState('');
  const [draft, setDraft] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState(false);
  const [visible, setVisible] = useState(true);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    fetchHostSpotlight(listing.id || '').then((r) => {
      if (!alive || !r) return;
      setStored(r);
      setNote(clampHostNote(r.hostNote));
      setDraft(r.writeup);
      setVisible(r.status !== 'hidden');
      setSaved(!!r.hostEditedAt);
    });
    return () => { alive = false; };
  }, [listing.id]);

  useEffect(() => {
    if (lat == null || lng == null) { setLoading(false); return; }
    let alive = true;
    fetchSpotlightPlaces({ lat, lng }).then((p) => { if (alive) { setPlaces(p); setLoading(false); } });
    return () => { alive = false; };
  }, [lat, lng]);

  const generated = useMemo(() => buildAreaSpotlight(listing, places, stored ? { ...stored, writeup: null, hostNote: null } : null), [listing, places, stored]);
  const preview = useMemo(() => buildAreaSpotlight(listing, places, {
    status: 'published', neighborhoodLabel: stored?.neighborhoodLabel ?? null, writeup: draft, hostNote: note, hostNoteVisible: true,
    development: stored?.development ?? null, pois: stored?.pois ?? [], hostEditedAt: null,
  }), [listing, places, stored, draft, note]);

  if (!point) return null;
  const touch = () => { setSaved(false); setError(null); };
  const onSave = async () => {
    if (saving || !listing.id) return;
    const problem = spotlightCopyProblem(note) || spotlightCopyProblem(draft);
    if (problem) { setError(problem); return; }
    setSaving(true); setError(null);
    // Unchanged template text is not a host edit: store null so the listing follows the current template.
    const writeup = draft != null && cleanSpotlightText(draft) === cleanSpotlightText(generated.writeup) ? null : draft;
    const r = await saveHostSpotlight({ listingId: listing.id, visible, neighborhoodLabel: generated.label, writeup, hostNote: note, pois: generated.pois });
    setSaving(false);
    if (r.ok) { setStored(r.saved); if (writeup === null) setDraft(null); setSaved(true); setEditingDraft(false); }
    else setError(r.message);
  };
  const field = { color: P.ink, backgroundColor: P.card, borderColor: isDark ? P.border : 'rgba(17,17,17,0.22)' };

  const editor = (
    <BatchCard isDark={isDark} desktop={desktop} testID="host-area-spotlight-editor">
      <View style={st.top}>
        <SpotlightBadge />
        <View style={[st.status, saved && st.statusSaved]} testID="as-review-status">
          <BatchIcon name={saved ? 'check' : 'eye'} size={14} color={saved ? '#166534' : '#5A3A00'} />
          <Text style={[st.statusText, saved && { color: '#166534' }]}>{saved ? 'Saved' : 'Draft · not live yet'}</Text>
        </View>
      </View>
      <Text style={[st.title, { color: P.ink }]} accessibilityRole="header">Review your Area Spotlight</Text>
      <Text style={[st.sub, { color: P.muted }]}>{PI_DRAFT_COPY.hostHelper}</Text>
      <View style={[st.draft, { backgroundColor: P.piSurface, borderColor: isDark ? P.border : 'rgba(17,17,17,0.22)' }]} testID="pi-draft-preview">
        <View style={st.draftHead}>
          <SpotlightBadge label={PI_DRAFT_COPY.hostBadge} />
          <Text style={[st.draftLabel, { color: P.piInk }]}>{generated.label}</Text>
        </View>
        {editingDraft ? (
          <TextInput value={draft ?? generated.writeup} onChangeText={(t) => { setDraft(t.slice(0, WRITEUP_MAX)); touch(); }} multiline maxLength={WRITEUP_MAX}
            style={[st.input, field]} accessibilityLabel={PI_DRAFT_COPY.descriptionLabel} testID="pi-draft-input" />
        ) : (
          <Text style={[st.draftText, { color: P.ink }]}>{draft || generated.writeup}</Text>
        )}
      </View>
      <Text style={[st.label, { color: P.ink2 }]}>About the neighborhood</Text>
      <TextInput value={note} onChangeText={(t) => { setNote(clampHostNote(t)); touch(); }} multiline maxLength={HOST_NOTE_MAX}
        placeholder="Share a favorite nearby spot or how you get around." placeholderTextColor={P.muted}
        style={[st.input, field]} accessibilityLabel="About the neighborhood" testID="note-textarea" />
      <View style={st.counter}>
        <Text style={[st.help, { color: P.muted, flex: 1 }]}>Optional · shown to renters as “Host's neighborhood note”</Text>
        <Text style={[st.help, { color: P.muted }]} testID="note-counter">{note.length}/{HOST_NOTE_MAX}</Text>
      </View>
      <Pressable onPress={() => { setVisible((v) => !v); touch(); }} style={st.toggleRow} accessibilityRole="switch" accessibilityLabel="Show Area Spotlight on my listing"
        accessibilityState={{ checked: visible }} {...({ 'aria-checked': visible } as any)} testID="preview-toggle">
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[st.toggleTitle, { color: P.ink }]}>Show Area Spotlight on my listing</Text>
          <Text style={[st.help, { color: P.muted }]}>Renters see it below the apartment description and amenities.</Text>
        </View>
        <View style={[st.sw, { backgroundColor: visible ? '#FF5A4A' : '#D1D5DB', alignItems: visible ? 'flex-end' : 'flex-start' }]}><View style={st.knob} /></View>
      </Pressable>
      <View style={st.guard} testID="editor-guard">
        <BatchIcon name="info" size={16} color={P.muted} />
        <Text style={[st.help, { color: P.muted, flex: 1 }]}>Stick to places, transit, parks and the look of the streets. Leave out ratings and labels about who lives here.</Text>
      </View>
      {error ? <Text style={[st.error, { color: P.link }]} accessibilityRole="alert" testID="note-error">{error}</Text> : null}
      <View style={st.actions}>
        <Pressable onPress={() => { if (!editingDraft && draft == null) setDraft(generated.writeup); setEditingDraft((v) => !v); }} style={[st.btn, st.secondary, { borderColor: isDark ? P.border : 'rgba(17,17,17,0.16)', backgroundColor: P.card }]}
          android_ripple={ripple} accessibilityRole="button" accessibilityLabel={editingDraft ? PI_DRAFT_COPY.doneEditing : PI_DRAFT_COPY.editDescription} testID="edit-pi-draft">
          <BatchIcon name={editingDraft ? 'check' : 'pencil'} size={16} color={P.ink} />
          <Text style={[st.btnText, { color: P.ink }]}>{editingDraft ? PI_DRAFT_COPY.doneEditing : PI_DRAFT_COPY.editDescription}</Text>
        </Pressable>
        <Pressable onPress={onSave} disabled={saving} style={[st.btn, st.primary, saving && { opacity: 0.7 }]} android_ripple={ripple}
          accessibilityRole="button" accessibilityLabel="Save neighborhood note" accessibilityState={{ busy: saving, disabled: saving }} testID="save-note">
          <Text style={[st.btnText, { color: '#111111' }]}>{saving ? 'Saving…' : 'Save neighborhood note'}</Text>
        </Pressable>
      </View>
    </BatchCard>
  );

  const renter = (
    <View style={{ gap: 12 }} testID="renter-preview">
      <View style={st.previewHead}>
        <Text style={[st.title, { color: P.ink, marginTop: 0 }]}>Renter preview</Text>
        <View style={[st.seg, { backgroundColor: isDark ? P.chip : '#E4E6EB' }]} testID="preview-state-toggle">
          {([['Collapsed', false], ['Expanded', true]] as const).map(([l, v]) => (
            <Pressable key={l} onPress={() => setPreviewOpen(v)} style={[st.segBtn, previewOpen === v && { backgroundColor: P.card }]} accessibilityRole="button"
              accessibilityLabel={l + ' preview'} accessibilityState={{ selected: previewOpen === v }} testID={'preview-' + l.toLowerCase()}>
              <Text style={[st.segText, { color: previewOpen === v ? P.ink : P.ink2 }]}>{l}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      {visible ? (
        <AreaSpotlightView spotlight={preview} expanded={previewOpen} onExpandedChange={setPreviewOpen} hostName={hostName} desktop={desktop} isDark={isDark} loadingPlaces={loading} />
      ) : (
        <BatchCard isDark={isDark} desktop={desktop}><Text style={[st.sub, { color: P.muted, marginTop: 0 }]}>Area Spotlight is hidden from renters on this listing.</Text></BatchCard>
      )}
    </View>
  );

  return (
    <View style={[st.layout, desktop && { flexDirection: 'row', alignItems: 'flex-start', gap: 20 }]} testID="host-area-spotlight">
      <View style={desktop ? st.col : undefined}>{editor}</View>
      <View style={desktop ? st.col : undefined}>{renter}</View>
    </View>
  );
}

const st = StyleSheet.create({
  layout: { gap: 16 },
  col: { flex: 1, minWidth: 0 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingHorizontal: 11, borderRadius: 999, backgroundColor: '#FFF8EB', borderWidth: 1, borderColor: 'rgba(255,176,0,0.5)' },
  statusSaved: { backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' },
  statusText: { ...BODY, fontSize: 14, fontWeight: '800', color: '#5A3A00' },
  title: { ...DISPLAY, fontSize: 18, lineHeight: 24, fontWeight: '800', marginTop: 12 },
  sub: { ...BODY, fontSize: 15, lineHeight: 22, marginTop: 4 },
  draft: { marginTop: 14, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 12, gap: 8 },
  draftHead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  draftLabel: { ...DISPLAY, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  draftText: { ...BODY, fontSize: 15, lineHeight: 22 },
  label: { ...BODY, fontSize: 14, fontWeight: '700', marginTop: 16, marginBottom: 6 },
  input: { ...BODY, minHeight: 112, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, lineHeight: 23, textAlignVertical: 'top' },
  counter: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 6 },
  help: { ...BODY, fontSize: 14, lineHeight: 20 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, marginTop: 12 },
  toggleTitle: { ...BODY, fontSize: 15, lineHeight: 21, fontWeight: '700' },
  sw: { width: 52, height: 32, borderRadius: 16, padding: 4, borderWidth: 1, borderColor: 'rgba(17,17,17,0.2)', justifyContent: 'center' },
  knob: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#FFFFFF' },
  guard: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, marginTop: 10 },
  error: { ...BODY, fontSize: 14, lineHeight: 20, fontWeight: '700', marginTop: 10 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  btn: { flexGrow: 1, flexBasis: 180, minHeight: 48, borderRadius: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: 14, overflow: 'hidden' },
  secondary: { borderWidth: 1 },
  primary: { backgroundColor: '#FF5A4A' },
  btnText: { ...BODY, fontSize: 15, fontWeight: '800' },
  previewHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 },
  seg: { flexDirection: 'row', borderRadius: 12, padding: 3, gap: 2 },
  segBtn: { minHeight: TAP, paddingHorizontal: 14, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segText: { ...BODY, fontSize: 15, fontWeight: '700' },
});

export default HostAreaSpotlightEditor;
