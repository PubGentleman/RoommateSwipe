import React from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { BETA_MODE } from '../../constants/betaConfig';
import { SUPER_MESSAGE_PACKS, SUPER_MESSAGE_DAILY_LIMIT, SUPER_MESSAGE_NEW_ACCOUNT_DAILY_LIMIT } from '../../supabase/functions/_shared/superMessageCatalog.ts';
import { B8, B8Pill, B8Text, B8Button, B8Notice, BETA_LINE, BETA_PILL, BODY, DISPLAY } from './b8primitives';

export type UpgradeSummary = { title: string; price: string; lines: string[] };

/** S20 shared content. Packs are a preview only; this component never starts a purchase. */
export function UpgradeB8Content({
  onClose, role = 'renter', summary, onCompare, compareLabel, testID = 'upgrade-b8-sheet', closeTestID = 'upgrade-b8-close', hostPlans = false,
}: {
  onClose: () => void;
  role?: 'renter' | 'host';
  summary?: UpgradeSummary;
  onCompare?: () => void;
  compareLabel?: string;
  testID?: string;
  closeTestID?: string;
  hostPlans?: boolean;
}) {
  return (
    <ScrollView contentContainerStyle={st.body} testID={testID} style={{ flexGrow: 0 }}>
      <View style={st.header}>
        <B8Pill label={role === 'host' ? 'Host plans' : 'Unlock with Plus'} />
        <Pressable onPress={onClose} style={st.close} accessibilityRole="button" accessibilityLabel="Close" testID={closeTestID}>
          <Feather name="x" size={20} color={B8.ink} />
        </Pressable>
      </View>
      <Text style={[st.title, DISPLAY]} accessibilityRole="header">{summary ? summary.title : 'Send more Super messages'}</Text>
      {BETA_MODE ? (
        <B8Notice>{BETA_LINE + ' Daily cap: ' + SUPER_MESSAGE_DAILY_LIMIT + '/day (' + SUPER_MESSAGE_NEW_ACCOUNT_DAILY_LIMIT + '/day in first 24h).'}</B8Notice>
      ) : (
        <B8Text muted>{'Daily cap: ' + SUPER_MESSAGE_DAILY_LIMIT + '/day (' + SUPER_MESSAGE_NEW_ACCOUNT_DAILY_LIMIT + '/day in first 24h).'}</B8Text>
      )}
      {summary ? (
        <View style={st.card}>
          <Text style={[st.packTitle, BODY]}>{summary.price}</Text>
          {summary.lines.map((line) => <B8Text key={line} muted>{line}</B8Text>)}
          {BETA_MODE ? <B8Text style={{ fontWeight: '600' }}>{BETA_PILL}</B8Text> : null}
        </View>
      ) : null}
      {SUPER_MESSAGE_PACKS.map((pack) => (
        <View key={pack.id} style={st.card} testID={'super-pack-' + pack.id}>
          <View style={st.row}>
            <Text style={[st.packTitle, BODY]}>{pack.credits + ' Super pack'}</Text>
            <Text style={[st.packTitle, BODY]}>{'$' + (pack.priceCents / 100).toFixed(2)}</Text>
          </View>
          <B8Text muted>{BETA_MODE ? 'One-time pack after beta' : 'One-time pack · Coming soon'}</B8Text>
          {BETA_MODE ? <B8Text style={{ fontWeight: '600' }}>{BETA_PILL}</B8Text> : null}
        </View>
      ))}
      <B8Text muted>A Super message doesn&apos;t guarantee a reply.</B8Text>
      <B8Button label={BETA_MODE ? 'Continue free during beta' : 'Close'} variant="coral" onPress={onClose} testID="upgrade-b8-continue" />
      {onCompare ? (
        <B8Button label={compareLabel ?? (hostPlans || role === 'host' ? 'Compare host plans' : 'Compare Plus & Elite plans')} variant="outline" onPress={onCompare} testID="upgrade-b8-compare" />
      ) : null}
    </ScrollView>
  );
}

export function useUpgradeSheetStyles() {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024 && Platform.OS === 'web';
  return {
    backdrop: [st.backdrop, desktop ? { justifyContent: 'center' as const, alignItems: 'center' as const } : null],
    sheet: [st.sheet, desktop ? st.dialog : null],
  };
}

export default function UpgradeB8Sheet(props: React.ComponentProps<typeof UpgradeB8Content> & { visible: boolean }) {
  const s = useUpgradeSheetStyles();
  return (
    <Modal visible={props.visible} transparent animationType="fade" onRequestClose={props.onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={props.onClose} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={s.sheet}><UpgradeB8Content {...props} /></View>
      </View>
    </Modal>
  );
}

const st = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(17,17,17,0.48)', justifyContent: 'flex-end' },
  sheet: { backgroundColor: B8.card, maxHeight: '90%', width: '100%', borderTopLeftRadius: 20, borderTopRightRadius: 20, overflow: 'hidden' },
  dialog: { maxWidth: 520, borderRadius: 20 },
  body: { padding: 20, paddingBottom: 28, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', borderRadius: 22, backgroundColor: B8.canvas },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '800', color: B8.ink },
  card: { padding: 14, borderRadius: 16, borderWidth: 1, borderColor: B8.lineStrong, backgroundColor: B8.card, gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  packTitle: { fontSize: 16, fontWeight: '700', color: B8.ink },
  upgradeButtonText: { color: '#111111' },
});
