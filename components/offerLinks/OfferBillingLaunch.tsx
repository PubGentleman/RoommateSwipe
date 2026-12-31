import React, { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { adminGetOfferLinkSettings, adminSetBillingLaunchedAt, OfferLinkSettings } from '../../services/offerLinkService';
import { OFFER_COPY as T } from '../../constants/offerLinksCopy';
import { formatDate } from '../../utils/offerLinksFormat';
import { OfferText as Text, OFFER_HEAD, OfferFade, OfferSheetIn } from './OfferMotion';

type Writer = <R>(fn: () => Promise<R>) => Promise<R>;

function useConfirm(onLaunched: (at: string) => void, beforeWrite?: () => Promise<string | null>, write?: Writer) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const close = () => { if (!lock.current) { setOpen(false); setError(null); } };
  const start = async () => {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError(null);
    try {
      const action = async () => {
        // Don't overwrite a launch that another admin already made.
        const existing = beforeWrite ? await beforeWrite() : null;
        if (existing) return existing;
        const now = new Date().toISOString();
        const res = await adminSetBillingLaunchedAt(now);
        if (res?.status !== 'updated' || !res.billing_launched_at) throw new Error('launch failed');
        return res.billing_launched_at as string;
      };
      const at = write ? await write(action) : await action();
      setOpen(false);
      onLaunched(at);
    } catch {
      setError(T.launchError);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };
  return { open, busy, error, close, start, show: () => { setError(null); setOpen(true); } };
}

export function OfferLaunchAction({ onLaunched, write }: { onLaunched: (at: string) => void; write?: Writer }) {
  const { width } = useWindowDimensions();
  const desktop = width >= 1024;
  const c = useConfirm(onLaunched, async () => {
    const st = await adminGetOfferLinkSettings();
    if (st?.status !== 'ok') throw new Error('settings unavailable');
    return st.billing_launched_at || null;
  }, write);
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <Pressable accessibilityRole="button" testID="offer-launch" onPress={c.show} style={({ pressed }) => [s.btn, s.outline, pressed && { opacity: 0.85 }]}>
          <Text style={[s.btnText, { color: '#111111', flexShrink: 1, textAlign: 'center' }]}>{T.markLaunched}</Text>
        </Pressable>
      </View>
      <Modal visible={c.open} transparent animationType="none" onRequestClose={c.close}>
        <Pressable style={s.scrim} onPress={c.close} accessible={false}>
          <OfferFade ms={200} pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: 'rgba(17,17,17,.45)' }]} />
          <OfferSheetIn desktop style={{ width: '100%', maxWidth: 440 }}>
            <Pressable style={s.dialog} onPress={() => {}} accessible={false} accessibilityViewIsModal testID="offer-launch-dialog">
              <Text accessibilityRole="header" style={s.title}>{T.launchTitle}</Text>
              <Text style={s.body} testID="offer-launch-body">{T.launchBody(formatDate(new Date().toISOString()))}</Text>
              {c.error ? <Text accessibilityRole="alert" style={[s.body, { color: '#B3261E' }]}>{c.error}</Text> : null}
              <View style={{ flexDirection: desktop ? 'row' : 'column-reverse', gap: 10, justifyContent: 'flex-end' }}>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: c.busy }} disabled={c.busy} testID="offer-launch-cancel" onPress={c.close} style={[s.btn, s.outline]} {...({ autoFocus: true } as any)}>
                  <Text style={[s.btnText, { color: '#111111' }]}>{T.launchCancel}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityState={{ disabled: c.busy, busy: c.busy }} disabled={c.busy} testID="offer-launch-confirm" onPress={c.start} style={[s.btn, { backgroundColor: '#C62F28' }, c.busy && { opacity: 0.6 }]}>
                  <Text style={[s.btnText, { color: '#FFFFFF' }]}>{T.launchConfirm}</Text>
                </Pressable>
              </View>
            </Pressable>
          </OfferSheetIn>
        </Pressable>
      </Modal>
    </>
  );
}

/** Products & Pricing: only rendered for Master Admins. */
export function OfferBillingLaunchCard({ write }: { write?: Writer }) {
  const [settings, setSettings] = useState<OfferLinkSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setFailed(false);
    adminGetOfferLinkSettings().then((st) => {
      if (st?.status !== 'ok') throw new Error('settings unavailable');
      if (alive) setSettings(st);
    }).catch(() => { if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [attempt]);
  return (
    <View style={s.card} testID="offer-billing-launch">
      <Text accessibilityRole="header" style={s.title}>{T.launchCardTitle}</Text>
      {failed ? (
        <>
          <Text accessibilityRole="alert" style={s.body}>{T.launchLoadError}</Text>
          <Pressable accessibilityRole="button" onPress={() => setAttempt((a) => a + 1)} style={[s.btn, s.outline, { alignSelf: 'flex-start' }]}>
            <Text style={[s.btnText, { color: '#111111' }]}>{T.retry}</Text>
          </Pressable>
        </>
      ) : settings ? (
        <>
          <Text style={s.body}>{settings.billing_launched_at ? T.billingSet(formatDate(settings.billing_launched_at)) : T.billingNotYet}</Text>
          {!settings.billing_launched_at ? <OfferLaunchAction write={write} onLaunched={(at) => setSettings((prev) => prev ? { ...prev, billing_launched_at: at } : prev)} /> : null}
        </>
      ) : <Text style={s.body}>{T.launchLoading}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 16, borderWidth: 1, borderColor: 'rgba(17,17,17,.08)', padding: 16, gap: 10 },
  title: { fontFamily: OFFER_HEAD, fontSize: 17, color: '#111111' },
  body: { fontSize: 15, color: '#111111' },
  btn: { minHeight: 48, borderRadius: 12, paddingHorizontal: 16, paddingVertical: 8, alignItems: 'center', justifyContent: 'center', maxWidth: '100%' },
  outline: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: 'rgba(17,17,17,.22)' },
  btnText: { fontSize: 16, fontWeight: '700' },
  scrim: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  dialog: { width: '100%', maxWidth: 440, backgroundColor: '#FFFFFF', borderRadius: 16, padding: 20, gap: 12 },
});
