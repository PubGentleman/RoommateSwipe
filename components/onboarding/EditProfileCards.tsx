import React, { useEffect, useRef, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, KeyboardAvoidingView } from 'react-native';
import { D3B2, D3Chip, FONT_DISPLAY, FONT_SANS, st } from '../d3/batch2Tokens';
import { WebBrandLogo } from '../WebBrandLogo';
import { Batch2PhotoGrid, b2 } from './Batch2Layout';

export type EditSectionId = 'photos' | 'basics' | 'about' | 'move' | 'lifestyle' | 'work' | 'extras';

export const EDIT_SECTION_TITLES: Record<EditSectionId, string> = {
  photos: 'Photos',
  basics: 'Basics',
  about: 'About',
  move: 'Move details',
  lifestyle: 'Lifestyle',
  work: 'Work & commute',
  extras: 'Matching extras',
};

export function EditChip({ label, selected, onPress, disabled, testID, remove }: {
  label: string; selected: boolean; onPress: () => void; disabled?: boolean; testID?: string; remove?: boolean;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected, disabled: !!disabled }} testID={testID}
      style={[st.chip, selected ? st.chipOn : null, disabled ? { opacity: 0.55 } : null]}>
      <Text style={[st.chipText, FONT_SANS]}>{(selected && !remove ? '✓ ' : '') + label + (remove ? '  ×' : '')}</Text>
    </Pressable>
  );
}

export function EditField({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text style={[b2.label, FONT_SANS]}>{label}</Text>
      {children}
      {hint ? <Text style={[ep.helper, FONT_SANS]}>{hint}</Text> : null}
    </View>
  );
}

export function EditInput(props: React.ComponentProps<typeof TextInput>) {
  return <TextInput placeholderTextColor={D3B2.ink2} {...props} style={[b2.input, FONT_SANS, props.multiline ? b2.textarea : null, props.style as any]} />;
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{children}</View>;
}

type SummaryItem =
  | { kind: 'text'; label: string; value: string; note?: string }
  | { kind: 'chips'; label: string; values: string[]; note?: string }
  | { kind: 'add'; label: string; reason: string; field?: string };

export function SummaryGrid({ items, twoCol, onAdd }: { items: SummaryItem[]; twoCol: boolean; onAdd: (field?: string) => void }) {
  return (
    <View style={[twoCol ? { flexDirection: 'row', flexWrap: 'wrap' } : null, { gap: twoCol ? 0 : 12, rowGap: 14 }]}>
      {items.map((it, i) => (
        <View key={i} style={twoCol ? { width: '50%', paddingRight: 16, gap: 4 } : { gap: 4 }}>
          {it.kind === 'add' ? (
            <>
              <Pressable onPress={() => onAdd(it.field)} accessibilityRole="link" style={{ minHeight: 28, justifyContent: 'center' }} testID={'edit-profile-add-' + it.label.toLowerCase().replace(/[^a-z0-9]+/g, '-')}>
                <Text style={[ep.addLink, FONT_SANS]}>{it.label}</Text>
              </Pressable>
              <Text style={[ep.helper, FONT_SANS]}>{it.reason}</Text>
            </>
          ) : (
            <>
              <Text style={[ep.fieldLabel, FONT_SANS]}>{it.label}</Text>
              {it.kind === 'text' ? <Text style={[ep.value, FONT_SANS]}>{it.value}</Text> : (
                <ChipRow>{it.values.map((v) => <View key={v} style={ep.summaryChip}><Text style={[ep.summaryChipText, FONT_SANS]}>{v}</Text></View>)}</ChipRow>
              )}
              {it.note ? <Text style={[ep.helper, FONT_SANS]}>{it.note}</Text> : null}
            </>
          )}
        </View>
      ))}
    </View>
  );
}
export type { SummaryItem };

function EditorButtons({ onCancel, onSave, saving, disabled }: { onCancel: () => void; onSave: () => void; saving: boolean; disabled?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 10, justifyContent: 'flex-end' }}>
      <Pressable onPress={onCancel} accessibilityRole="button" testID="edit-profile-cancel" style={[st.btnOutline, { flex: 1, maxWidth: 220 }]}>
        <Text style={[st.btnOutlineText, FONT_SANS]}>Cancel</Text>
      </Pressable>
      <Pressable onPress={saving || disabled ? undefined : onSave} disabled={saving || disabled} accessibilityRole="button" testID="edit-profile-section-save"
        style={[st.btnPrimary, { flex: 1, maxWidth: 260 }, disabled ? st.btnDisabled : null]}>
        <Text style={[st.btnPrimaryText, FONT_SANS, disabled ? st.btnDisabledText : null]}>{saving ? 'Saving…' : 'Save'}</Text>
      </Pressable>
    </View>
  );
}

export function EditProfileCard({ id, title, tag, action, empty, children, editing, editor, onEdit, onCancel, onSave, saving, saveDisabled, error, desktop }: {
  id: EditSectionId;
  title: string;
  tag?: string;
  action: 'Edit' | 'Add';
  empty: boolean;
  children?: React.ReactNode;
  editing: boolean;
  editor?: React.ReactNode;
  onEdit: () => void;
  onCancel: () => void;
  onSave: () => void;
  saving: boolean;
  saveDisabled?: boolean;
  error?: string | null;
  desktop: boolean;
}) {
  const { width } = useWindowDimensions();
  const compact = width <= 340;
  const inline = editing && desktop;
  return (
    <View style={[ep.card, { padding: compact ? 12 : desktop ? 28 : 16 }, desktop ? { paddingVertical: 20 } : null]} testID={'edit-profile-card-' + id}>
      <View style={st.rowBetween}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}>
          <Text accessibilityRole="header" style={[ep.cardTitle, FONT_DISPLAY]}>{inline ? 'Edit ' + title.toLowerCase() : title}</Text>
          {tag && !inline ? <View style={ep.tag}><Text style={[ep.tagText, FONT_SANS]}>{tag}</Text></View> : null}
        </View>
        {!inline ? (
          <Pressable onPress={onEdit} accessibilityRole="link" accessibilityLabel={action + ' ' + title} testID={'edit-profile-' + action.toLowerCase() + '-' + id}
            style={{ minHeight: 44, minWidth: 44, alignItems: 'flex-end', justifyContent: 'center' }}>
            <Text style={[ep.editLink, FONT_SANS]}>{action}</Text>
          </Pressable>
        ) : null}
      </View>
      {inline ? (
        <View style={{ gap: 16 }}>
          {editor}
          {error ? <Text accessibilityRole="alert" style={b2.error}>{error}</Text> : null}
          <EditorButtons onCancel={onCancel} onSave={onSave} saving={saving} disabled={saveDisabled} />
        </View>
      ) : empty ? (
        <Text style={[ep.empty, FONT_SANS]}>Nothing added yet</Text>
      ) : children}
    </View>
  );
}

export function EditProfileSheet({ visible, title, children, onCancel, onSave, saving, saveDisabled, error }: {
  visible: boolean; title: string; children: React.ReactNode; onCancel: () => void; onSave: () => void; saving: boolean; saveDisabled?: boolean; error?: string | null;
}) {
  useEffect(() => {
    if (!visible || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, onCancel]);
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onCancel}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={ep.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onCancel} accessibilityLabel="Close" />
        <View style={ep.sheet} accessibilityViewIsModal testID="edit-profile-sheet">
          <View style={ep.handle} />
          <View style={[st.rowBetween, ep.sheetHead]}>
            <Text accessibilityRole="header" style={[ep.sheetTitle, FONT_DISPLAY]}>{title}</Text>
            <Pressable onPress={onCancel} accessibilityRole="button" accessibilityLabel="Close" testID="edit-profile-sheet-close" style={ep.close}>
              <Text style={{ fontSize: 18, color: D3B2.ink }}>✕</Text>
            </Pressable>
          </View>
          <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
            {children}
            {error ? <Text accessibilityRole="alert" style={b2.error}>{error}</Text> : null}
          </ScrollView>
          <View style={ep.sheetFoot}>
            <EditorButtons onCancel={onCancel} onSave={onSave} saving={saving} disabled={saveDisabled} />
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function EditProfileHeader({ onBack, onPreview, onPi, desktop }: { onBack: () => void; onPreview: () => void; onPi: () => void; desktop: boolean }) {
  return (
    <View style={{ gap: 12 }}>
      {!desktop ? (
        <View style={[st.rowBetween, { paddingBottom: 4 }]}>
          <WebBrandLogo height={28} />
          <Pressable onPress={onPi} accessibilityRole="button" accessibilityLabel="Open Pi" testID="edit-profile-pi" style={ep.piPill}>
            <Text style={[ep.piText, FONT_DISPLAY]}>π Pi</Text>
          </Pressable>
        </View>
      ) : null}
      <View style={st.rowBetween}>
        <Pressable onPress={onBack} accessibilityRole="link" testID="edit-profile-back" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={[st.linkText, FONT_SANS]}>← Profile & settings</Text>
        </Pressable>
        <Pressable onPress={onPreview} accessibilityRole="link" testID="edit-profile-preview" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={[st.linkText, FONT_SANS]}>Preview card</Text>
        </Pressable>
      </View>
      <View style={{ gap: 6 }}>
        <Text accessibilityRole="header" style={[b2.title, FONT_DISPLAY]}>Edit profile</Text>
        <Text style={[b2.lead, FONT_SANS]}>Update one section at a time. Each section saves on its own.</Text>
      </View>
    </View>
  );
}

export { Batch2PhotoGrid, D3Chip };

export const ep = StyleSheet.create({
  page: { flex: 1, backgroundColor: D3B2.canvas },
  card: { backgroundColor: D3B2.surface, borderRadius: 16, borderWidth: 1, borderColor: D3B2.line, gap: 12 },
  cardTitle: { fontSize: 18, fontWeight: '800', color: D3B2.ink },
  editLink: { fontSize: 14, fontWeight: '700', color: D3B2.link },
  addLink: { fontSize: 14, fontWeight: '700', color: D3B2.link },
  fieldLabel: { fontSize: 14, fontWeight: '600', color: D3B2.ink2 },
  value: { fontSize: 15, lineHeight: 21, color: D3B2.ink },
  helper: { fontSize: 14, lineHeight: 20, color: '#4B5563' },
  empty: { fontSize: 15, color: D3B2.ink2 },
  summaryChip: { borderRadius: 999, borderWidth: 1, borderColor: D3B2.borderChoice, paddingHorizontal: 10, paddingVertical: 4, backgroundColor: D3B2.surface },
  summaryChipText: { fontSize: 14, color: D3B2.ink, fontWeight: '600' },
  tag: { borderRadius: 999, backgroundColor: D3B2.tint, paddingHorizontal: 8, paddingVertical: 2 },
  tagText: { fontSize: 14, fontWeight: '600', color: D3B2.ink },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: D3B2.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, maxHeight: '92%' },
  handle: { alignSelf: 'center', width: 40, height: 4, borderRadius: 2, backgroundColor: '#CBD0D6', marginTop: 8 },
  sheetHead: { paddingHorizontal: 16, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: D3B2.line },
  sheetTitle: { fontSize: 20, fontWeight: '800', color: D3B2.ink },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#F2F3F5' },
  sheetFoot: { padding: 16, borderTopWidth: 1, borderTopColor: D3B2.line, backgroundColor: D3B2.surface },
  piPill: { minHeight: 44, paddingHorizontal: 16, borderRadius: 999, backgroundColor: D3B2.coral, alignItems: 'center', justifyContent: 'center' },
  piText: { color: '#111111', fontWeight: '800', fontSize: 16 },
});
