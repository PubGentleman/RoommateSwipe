/** CTO-66: Activate boost confirm sheet (bottom sheet on mobile/native, centered 460px dialog on desktop). Spec 1.3. */
import React from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { BOOST_COPY } from '../../constants/boostDraftStrings';
import { BOOST_EXPLAINER_PROFILE, EXPLAINER_COLOR } from '../../constants/boostVsSuperCopy';
import { BBtn, T, BODY, DISPLAY, useBoostLayout } from './BoostKit';

export function BoostConfirmSheet({
  visible, earned, busy, onStart, onCancel,
}: { visible: boolean; earned: boolean; busy?: boolean; onStart: () => void; onCancel: () => void }) {
  const { desktop } = useBoostLayout();
  return (
    <Modal visible={visible} transparent animationType={desktop ? 'fade' : 'slide'} onRequestClose={onCancel}>
      <Pressable style={[s.scrim, desktop ? s.center : s.bottom]} onPress={onCancel} accessibilityLabel={BOOST_COPY.confirmCancel}>
        <Pressable
          testID="boost-confirm-sheet"
          onPress={() => {}}
          accessibilityViewIsModal
          style={[s.sheet, desktop ? s.dialog : s.bottomSheet]}
        >
          {!desktop ? <View style={s.handle} /> : null}
          <Text accessibilityRole="header" style={[DISPLAY, s.title]}>{BOOST_COPY.confirmTitle}</Text>
          <Text testID="boost-confirm-explainer" style={[BODY, { fontSize: 14, lineHeight: 20, color: EXPLAINER_COLOR, marginTop: 8 }]}>{BOOST_EXPLAINER_PROFILE}</Text>
          <Text style={[BODY, s.body]}>{BOOST_COPY.confirmBody}</Text>
          <Text style={[BODY, s.second]}>{earned ? BOOST_COPY.confirmEarned : BOOST_COPY.confirmFree}</Text>
          <View style={[s.btns, desktop && s.btnsRow]}>
            {desktop ? (
              <>
                <BBtn label={BOOST_COPY.confirmCancel} kind="outline" onPress={onCancel} style={{ flex: 1 }} />
                <BBtn label={BOOST_COPY.confirmStart} onPress={onStart} disabled={busy} style={{ flex: 1 }} testID="boost-confirm-start" />
              </>
            ) : (
              <>
                <BBtn label={BOOST_COPY.confirmStart} onPress={onStart} disabled={busy} testID="boost-confirm-start" />
                <BBtn label={BOOST_COPY.confirmCancel} kind="outline" onPress={onCancel} />
              </>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function BoostToast({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <View pointerEvents="none" style={s.toastWrap}>
      <View style={s.toast} accessibilityLiveRegion="polite" testID="boost-toast">
        <Text style={[BODY, { fontSize: 14, color: '#FFFFFF', fontWeight: '600' }]}>{message}</Text>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: T.scrim },
  bottom: { justifyContent: 'flex-end' },
  center: { justifyContent: 'center', alignItems: 'center', padding: 24 },
  sheet: { backgroundColor: T.card, padding: 24 },
  bottomSheet: { borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingBottom: 32 },
  dialog: { width: 460, maxWidth: '100%', borderRadius: 20 },
  handle: { width: 40, height: 5, borderRadius: 999, backgroundColor: T.handle, alignSelf: 'center', marginBottom: 16, marginTop: -8 },
  title: { fontSize: 24, lineHeight: 30, color: T.ink, letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 22, color: T.ink, marginTop: 12 },
  second: { fontSize: 14, lineHeight: 20, color: T.sub, marginTop: 8 },
  btns: { gap: 10, marginTop: 20 },
  btnsRow: { flexDirection: 'row' },
  toastWrap: { position: 'absolute', left: 16, right: 16, bottom: 96, alignItems: 'center', zIndex: 50 },
  toast: { backgroundColor: T.ink, borderRadius: 14, paddingVertical: 12, paddingHorizontal: 16, maxWidth: 520 },
});
