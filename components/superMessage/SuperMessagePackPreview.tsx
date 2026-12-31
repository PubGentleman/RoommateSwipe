import { SuperStarIcon } from './SuperStarIcon';
import { SUPER_EXPLAINER, SUPER_BORDER_COLOR, EXPLAINER_COLOR } from '../../constants/boostVsSuperCopy';
import React, { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { SUPER_MESSAGE_COPY, SUPER_MESSAGE_PACKS } from '../../constants/superMessageCopy';

export function SuperMessagePackPreview({ onClose, inModal = false }: { onClose: () => void; inModal?: boolean }) {
  return (
    <ScrollView
      contentContainerStyle={st.body}
      testID={inModal ? 'super-message-plan-pack-sheet' : 'super-message-pack-sheet'}
    >
      <View style={st.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flexShrink: 1 }}>
          <View aria-hidden style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: '#FFFFFF', borderWidth: 1.5, borderColor: SUPER_BORDER_COLOR, alignItems: 'center', justifyContent: 'center' }}>
            <SuperStarIcon size={22} />
          </View>
          <Text style={st.title}>Super message packs</Text>
        </View>
        <Pressable onPress={onClose} style={st.close} accessibilityRole="button" accessibilityLabel="Close" testID="super-pack-preview-close">
          <Feather name="x" size={20} color="#111111" />
        </Pressable>
      </View>
      <Text testID="super-pack-explainer" style={[st.text, { fontWeight: '400', color: EXPLAINER_COLOR, marginBottom: 8, fontFamily: Platform.OS === 'web' ? 'Inter, system-ui, sans-serif' : 'Inter-Regular' }]}>{SUPER_EXPLAINER}</Text>
      <Text style={st.text}>{SUPER_MESSAGE_COPY.betaLabel}</Text>
      <Text style={[st.text, { marginTop: 4 }]}>{SUPER_MESSAGE_COPY.betaAllowance}</Text>
      <View style={{ gap: 10, marginTop: 12 }}>
        {SUPER_MESSAGE_PACKS.map((pack) => (
          <View key={pack.id} style={st.card} testID={`super-pack-${pack.id}`}>
            <View style={st.headerRow}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1 }}><SuperStarIcon size={18} /><Text style={st.packTitle}>{pack.title}</Text></View>
              <Text style={st.packTitle}>{pack.priceLabel}</Text>
            </View>
            <Text style={st.text}>{pack.perCreditHint}</Text>
            <Text style={st.label}>{SUPER_MESSAGE_COPY.comingSoonLabel}</Text>
          </View>
        ))}
      </View>
      <Text style={[st.text, { marginTop: 14 }]}>{SUPER_MESSAGE_COPY.noGuaranteeLine}</Text>
      <Pressable onPress={onClose} style={st.back} accessibilityRole="button" testID="super-pack-preview-back">
        <Text style={st.backText}>Back</Text>
      </Pressable>
    </ScrollView>
  );
}

export function SuperMessagePackPreviewLink() {
  const [open, setOpen] = useState(false);
  const { width } = useWindowDimensions();
  const desktop = Platform.OS === 'web' && width >= 768;
  return (
    <>
      <Pressable onPress={() => setOpen(true)} accessibilityRole="button" style={st.link} testID="super-plan-view-packs">
        <Text style={st.linkText}>View Super message packs</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <View style={[st.backdrop, { justifyContent: desktop ? 'center' : 'flex-end', alignItems: desktop ? 'center' : 'stretch' }]}>
          <View style={[st.sheet, desktop && st.desktop]}>
            <SuperMessagePackPreview inModal onClose={() => setOpen(false)} />
          </View>
        </View>
      </Modal>
    </>
  );
}

const st = StyleSheet.create({
  body: { padding: 20 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  title: { fontSize: 18, fontWeight: '700', color: '#111111', flexShrink: 1 },
  close: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 14, lineHeight: 20, color: '#5F6368' },
  card: { padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', backgroundColor: '#FFFFFF', gap: 4 },
  packTitle: { fontSize: 16, fontWeight: '700', color: '#111111' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600', color: '#111111', marginTop: 4 },
  back: { minHeight: 44, marginTop: 16, borderRadius: 12, borderWidth: 1, borderColor: '#E5E7EB', alignItems: 'center', justifyContent: 'center' },
  backText: { fontSize: 14, fontWeight: '600', color: '#111111' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 14, fontWeight: '600', color: '#111111', textDecorationLine: 'underline' },
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.45)' },
  sheet: { backgroundColor: '#FFFFFF', maxHeight: '90%', width: '100%', borderTopLeftRadius: 20, borderTopRightRadius: 20 },
  desktop: { maxWidth: 520, borderRadius: 16 },
});
